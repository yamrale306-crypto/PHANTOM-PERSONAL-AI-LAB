/**
 * Phantom NVIDIA Intelligence Gateway
 *
 * Server-side adapter for the NVIDIA Build API (OpenAI-compatible chat
 * completions endpoint). NVIDIA is the exclusive model provider for Phantom.
 * No Gemini, OpenAI, Anthropic, or local LLM inference is used.
 *
 * Endpoint: https://integrate.api.nvidia.com/v1/chat/completions
 * Auth: Bearer <NVIDIA_API_KEY>
 * Primary model: nvidia/nemotron-3.5-super-vl-120b-a12b
 */

import {
  FixedWindowRateLimiter,
  buildServerSecurityConfig,
  createApiAuthGuard,
  createOriginGuard,
  createRateLimitMiddleware,
  isValidIdentifier,
  securityHeadersMiddleware,
  toSafeUpstreamError,
  validateAssistantRequestBody,
  type ServerSecurityConfig,
} from './security.ts';
import {
  InMemoryScopedMemoryRepository,
  MemoryIsolationError,
  MemoryIsolationService,
} from './memoryStore.ts';
import { evaluateDelegationPolicy, type ExecutionMode } from './agentPolicy.ts';
import { TOOL_REGISTRY, toNvidiaTools } from './toolRegistry.ts';
import express from 'express';
import type { Request, Response as ExpressResponse, NextFunction, RequestHandler } from 'express';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

/* ------------------------------------------------------------------ */
/* NVIDIA model registry                                              */
/* ------------------------------------------------------------------ */

export type NvidiaProviderId = 'nvidia';

export interface NvidiaModelCapability {
  chat: boolean;
  code: boolean;
  reasoning: boolean;
  json: boolean;
  tool_calling: boolean;
  vision: boolean;
}

export interface NvidiaModelDescriptor {
  id: string;
  displayName: string;
  provider: NvidiaProviderId;
  inputModalities: string[];
  outputModalities: string[];
  contextWindow?: number;
  capabilities: NvidiaModelCapability;
  availability: 'available' | 'planned' | 'deprecated';
  configured: boolean;
}

export interface NvidiaCompletionInput {
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
  tool_choice?: 'none' | 'required' | 'auto';
  tools?: Array<{
    type: 'function';
    function: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    };
  }>;
}

export interface NvidiaCompletionResult {
  reply: string;
  model: string;
  providerId: NvidiaProviderId;
  latencyMs: number;
  timestamp: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  finish_reason?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: {
      name: string;
      arguments: string;
    };
  }>;
}

/**
 * Versioned catalogue of verified NVIDIA model identifiers.
 *
 * The NVIDIA Build API does not expose a reliable live model list endpoint,
 * so we maintain a curated catalogue. Models are added only after their
 * API capabilities have been verified against
 * https://integrate.api.nvidia.com/v1/chat/completions
 *
 * Source: https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b
 */
export const NVIDIA_MODEL_REGISTRY: readonly NvidiaModelDescriptor[] = [
  {
    id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    displayName: 'Nemotron 3.5 Super VL 120B-A12B',
    provider: 'nvidia',
    inputModalities: ['text', 'image'],
    outputModalities: ['text'],
    contextWindow: 128000,
    capabilities: {
      chat: true,
      code: true,
      reasoning: true,
      json: true,
      tool_calling: true,
      vision: true,
    },
    availability: 'available',
    configured: false, // set to true when NVIDIA_API_KEY is present
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl-120b-a12b-v1',
    displayName: 'Nemotron 3.5 Super VL 120B-A12B (v1)',
    provider: 'nvidia',
    inputModalities: ['text', 'image'],
    outputModalities: ['text'],
    contextWindow: 128000,
    capabilities: {
      chat: true,
      code: true,
      reasoning: true,
      json: true,
      tool_calling: true,
      vision: true,
    },
    availability: 'planned',
    configured: false,
  },
];

export const NVIDIA_PRIMARY_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

export const NVIDIA_API_BASE = 'https://integrate.api.nvidia.com/v1';

export class NvidiaApiKeyMissingError extends Error {
  readonly status = 503;
  readonly code = 'NVIDIA_API_KEY_MISSING';

  constructor() {
    super('NVIDIA_API_KEY is not configured on the server. Set it in Settings > Secrets.');
    this.name = 'NvidiaApiKeyMissingError';
  }
}

export class NvidiaApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'NvidiaApiError';
    this.status = status;
    this.code = code;
  }
}

export class NvidiaModelNotFoundError extends Error {
  readonly status = 400;
  readonly code = 'NVIDIA_MODEL_NOT_FOUND';

  constructor(model: string) {
    super(`NVIDIA model "${model}" is not registered in the Phantom model catalogue.`);
    this.name = 'NvidiaModelNotFoundError';
  }
}

export class NvidiaUnsupportedCapabilityError extends Error {
  readonly status = 400;
  readonly code = 'NVIDIA_UNSUPPORTED_CAPABILITY';

  constructor(model: string, capability: string) {
    super(
      `NVIDIA model "${model}" does not support capability "${capability}".`,
    );
    this.name = 'NvidiaUnsupportedCapabilityError';
  }
}

/**
 * Read and validate the NVIDIA API key from the server environment.
 * Never returns the key value to the frontend.
 */
function readValidNvidiaApiKey(
  value: string | undefined,
  placeholder: string,
): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed === placeholder || trimmed.length < 10) return null;
  return trimmed;
}

/**
 * Server-side NVIDIA chat completions adapter using raw fetch (no OpenAI SDK).
 * Never introduces OpenAI as a model provider.
 */
export class NvidiaChatAdapter {
  readonly id: NvidiaProviderId = 'nvidia';
  readonly label = 'NVIDIA Build API (server-side)';

  constructor(private readonly env: NodeJS.ProcessEnv = process.env) {}

  isConfigured(): boolean {
    return readValidNvidiaApiKey(this.env.NVIDIA_API_KEY, 'MY_NVIDIA_API_KEY') !== null;
  }

  private getApiKey(): string | null {
    return readValidNvidiaApiKey(this.env.NVIDIA_API_KEY, 'MY_NVIDIA_API_KEY');
  }

  private getModelDescriptor(modelId: string): NvidiaModelDescriptor | undefined {
    return NVIDIA_MODEL_REGISTRY.find((m) => m.id === modelId);
  }

  async complete(input: NvidiaCompletionInput): Promise<NvidiaCompletionResult> {
    const apiKey = this.getApiKey();
    if (!apiKey) {
      throw new NvidiaApiKeyMissingError();
    }

    const descriptor = this.getModelDescriptor(input.model);
    if (!descriptor) {
      throw new NvidiaModelNotFoundError(input.model);
    }

    // Validate requested capabilities against model capabilities
    if (input.tool_choice === 'required' && !descriptor.capabilities.tool_calling) {
      throw new NvidiaUnsupportedCapabilityError(input.model, 'tool_calling');
    }

    // If tools are requested but model doesn't support tool_calling, reject
    if (input.tools && input.tools.length > 0 && !descriptor.capabilities.tool_calling) {
      throw new NvidiaUnsupportedCapabilityError(input.model, 'tool_calling');
    }

    const startedAt = Date.now();

    // Build messages array in OpenAI-compatible format
    const messages = input.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const requestBody: Record<string, unknown> = {
      model: input.model,
      messages,
      stream: input.stream ?? false,
    };

    if (input.temperature !== undefined) {
      requestBody.temperature = input.temperature;
    }
    if (input.max_tokens !== undefined) {
      requestBody.max_tokens = input.max_tokens;
    }
    if (input.tools && input.tools.length > 0) {
      requestBody.tools = input.tools;
    }
    if (input.tool_choice !== undefined) {
      requestBody.tool_choice = input.tool_choice;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let response: any;
    try {
      response = await fetch(`${NVIDIA_API_BASE}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'Accept': 'application/json',
          'User-Agent': 'phantom-lab/1.0',
        },
        body: JSON.stringify(requestBody),
        signal: input.stream ? undefined : AbortSignal.timeout(120000),
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'TimeoutError') {
        throw new NvidiaApiError(
          'NVIDIA API request timed out after 120 seconds.',
          504,
          'NVIDIA_REQUEST_TIMEOUT',
        );
      }
      throw new NvidiaApiError(
        `NVIDIA API network error: ${err instanceof Error ? err.message : String(err)}`,
        502,
        'NVIDIA_NETWORK_ERROR',
      );
    }

    if (!response.ok) {
      let errorBody = '';
      try {
        errorBody = await response.text();
      } catch {
        // ignore
      }
      const status = response.status;
      if (status === 401) {
        throw new NvidiaApiError(
          'NVIDIA API key is invalid or lacks access to the requested model.',
          401,
          'NVIDIA_AUTH_ERROR',
        );
      }
      if (status === 404) {
        throw new NvidiaApiError(
          `NVIDIA model "${input.model}" not found on the API endpoint.`,
          404,
          'NVIDIA_MODEL_NOT_FOUND_API',
        );
      }
      if (status === 429) {
        throw new NvidiaApiError(
          'NVIDIA API rate limit or quota exceeded.',
          429,
          'NVIDIA_QUOTA_EXCEEDED',
        );
      }
      if (status >= 500) {
        throw new NvidiaApiError(
          `NVIDIA API server error (HTTP ${status}).`,
          502,
          'NVIDIA_UPSTREAM_ERROR',
        );
      }
      throw new NvidiaApiError(
        `NVIDIA API request failed (HTTP ${status}): ${errorBody.slice(0, 200)}`,
        status,
        'NVIDIA_REQUEST_ERROR',
      );
    }

    let data: {
      id?: string;
      object?: string;
      created?: number;
      model?: string;
      choices?: Array<{
        index?: number;
        message?: {
          role?: string;
          content?: string;
          tool_calls?: Array<{
            id?: string;
            type?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
        finish_reason?: string;
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };
    try {
      data = (await response.json()) as any;
    } catch {
      throw new NvidiaApiError(
        'NVIDIA API returned an unparseable response.',
        502,
        'NVIDIA_PARSE_ERROR',
      );
    }

    const choice = data.choices?.[0];
    const reply = choice?.message?.content?.trim();
    const toolCalls = choice?.message?.tool_calls
      ? choice.message.tool_calls.map((tc: unknown) => {
          const t = tc as { id?: string; type?: string; function?: { name?: string; arguments?: string } };
          return {
            id: t.id ?? '',
            type: 'function' as const,
            function: {
              name: t.function?.name ?? '',
              arguments: t.function?.arguments ?? '',
            },
          };
        })
      : undefined;

    if (!reply && !toolCalls) {
      throw new NvidiaApiError(
        'NVIDIA API returned an empty response.',
        502,
        'NVIDIA_EMPTY_RESPONSE',
      );
    }

    return {
      reply: reply ?? '',
      model: data.model ?? input.model,
      providerId: this.id,
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
      usage: data.usage,
      finish_reason: choice?.finish_reason,
      tool_calls: toolCalls,
    };
  }
}

/**
 * Agent-role to model mapping. Initially all roles use the primary Nemotron
 * 120B model. Future NVIDIA models can be assigned per-role after capability
 * validation. No fake model specialisation is claimed.
 */
export const AGENT_ROLE_MODEL_ROUTING: Record<string, string> = {
  'Chief Agent': NVIDIA_PRIMARY_MODEL,
  Architect: NVIDIA_PRIMARY_MODEL,
  Developer: NVIDIA_PRIMARY_MODEL,
  Researcher: NVIDIA_PRIMARY_MODEL,
  'APK Analyst': NVIDIA_PRIMARY_MODEL,
  'Vision Agent': NVIDIA_PRIMARY_MODEL,
  'Security Agent': NVIDIA_PRIMARY_MODEL,
  'QA Agent': NVIDIA_PRIMARY_MODEL,
  'Documentation Agent': NVIDIA_PRIMARY_MODEL,
};

export const AGENT_ROLES = [
  'Chief Agent',
  'Architect',
  'Developer',
  'Researcher',
  'APK Analyst',
  'Vision Agent',
  'Security Agent',
  'QA Agent',
  'Documentation Agent',
];

/**
 * Get the model assigned to an agent role. Falls back to the primary model.
 */
export function getModelForAgentRole(role: string): string {
  return AGENT_ROLE_MODEL_ROUTING[role] ?? NVIDIA_PRIMARY_MODEL;
}

/**
 * Set the model for an agent role. Only NVIDIA registry models are accepted.
 */
export function setModelForAgentRole(role: string, modelId: string): boolean {
  const descriptor = NVIDIA_MODEL_REGISTRY.find((m) => m.id === modelId);
  if (!descriptor) return false;
  AGENT_ROLE_MODEL_ROUTING[role] = modelId;
  return true;
}

/**
 * Phantom app factory using the NVIDIA gateway. Mirrors createPhantomApp
 * from server.ts but routes cloud AI through NVIDIA exclusively.
 */

export interface NvidiaPhantomAppOptions {
  env?: NodeJS.ProcessEnv;
  port?: number;
  nvidiaGateway?: NvidiaChatAdapter;
  memoryService?: MemoryIsolationService;
  assistantRateLimitMax?: number;
  apiRateLimitMax?: number;
  includeStaticFallback?: boolean;
}

function parseCallerContextNvidia(req: Request): {
  operatorId: string;
  projectId?: string;
  agentId?: string;
  applicationId?: string;
  sessionId?: string;
  allowedProjectIds?: readonly string[];
} {
  const headerProject = req.get('x-phantom-project-id');
  const headerAgent = req.get('x-phantom-agent-id');
  const headerApp = req.get('x-phantom-application-id');
  const headerSession = req.get('x-phantom-session-id');
  const headerAllowedProjects = req.get('x-phantom-allowed-projects');

  const allowedProjectIds =
    headerAllowedProjects !== undefined
      ? headerAllowedProjects
          .split(',')
          .map((id) => id.trim())
          .filter((id) => isValidIdentifier(id))
      : undefined;

  return {
    operatorId: 'local-operator',
    projectId: headerProject && isValidIdentifier(headerProject) ? headerProject.trim() : undefined,
    agentId: headerAgent && isValidIdentifier(headerAgent) ? headerAgent.trim() : undefined,
    applicationId: headerApp && isValidIdentifier(headerApp) ? headerApp.trim() : undefined,
    sessionId: headerSession && isValidIdentifier(headerSession) ? headerSession.trim() : undefined,
    allowedProjectIds,
  };
}

export function createNvidiaPhantomApp(options: NvidiaPhantomAppOptions = {}): {
  app: express.Express;
  securityConfig: ServerSecurityConfig;
  nvidiaGateway: NvidiaChatAdapter;
  memoryService: MemoryIsolationService;
} {
  const env = options.env ?? process.env;
  const port = options.port ?? (Number(env.PORT) || 3000);
  const securityConfig = buildServerSecurityConfig(env, port);
  const nvidiaGateway = options.nvidiaGateway ?? new NvidiaChatAdapter(env);
  const memoryService =
    options.memoryService ?? new MemoryIsolationService(new InMemoryScopedMemoryRepository());

  const app = express();
  app.disable('x-powered-by');
  if (securityConfig.isHostedPreview) {
    app.set('trust proxy', 1);
  }

  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '100kb', strict: true }));

  app.use((err: unknown, _req: Request, res: ExpressResponse, next: NextFunction) => {
    const parseErr = err as { type?: string; status?: number };
    if (parseErr?.type === 'entity.too.large') {
      res.status(413).json({
        error: 'Request payload exceeds the 100 KB limit.',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }
    if (parseErr?.type === 'entity.parse.failed') {
      res.status(400).json({
        error: 'Request body must be valid JSON.',
        code: 'INVALID_JSON',
      });
      return;
    }
    next(err);
  });

  const apiRateLimiter = createRateLimitMiddleware(
    new FixedWindowRateLimiter({
      windowMs: 60_000,
      maxRequests: options.apiRateLimitMax ?? 120,
    }),
  );
  const assistantRateLimiter = createRateLimitMiddleware(
    new FixedWindowRateLimiter({
      windowMs: 60_000,
      maxRequests: options.assistantRateLimitMax ?? 20,
    }),
  );
  const originGuard = createOriginGuard(securityConfig.allowedOrigins);
  const authGuard = createApiAuthGuard(securityConfig, env);

  app.use('/api', apiRateLimiter, originGuard);

  // Public runtime status endpoint — never exposes credentials.
  app.get('/api/status', (_req, res) => {
    const modelsWithConfig = NVIDIA_MODEL_REGISTRY.map((m) => ({
      ...m,
      configured: nvidiaGateway.isConfigured(),
    }));
    res.json({
      cloudAiConfigured: nvidiaGateway.isConfigured(),
      provider: 'NVIDIA Build API (server-side)',
      defaultModel: NVIDIA_PRIMARY_MODEL,
      runtimeMode: env.NODE_ENV === 'production' ? 'production' : 'development',
      hostBridge: 'browser-sandbox',
      hostBinding: securityConfig.isLoopback ? 'loopback-only' : 'configured-host',
      authMode: securityConfig.authMode,
      authRequired: securityConfig.authRequired,
      supportedProviders: [
        {
          id: 'nvidia',
          label: 'NVIDIA Build API',
          configured: nvidiaGateway.isConfigured(),
          liveImplemented: true,
        },
      ],
      availableModels: modelsWithConfig,
      memoryIsolation: {
        scopes: ['global', 'project', 'agent', 'application', 'session'],
        engine: 'in-memory-preview',
        backendEnforced: true,
        targetEngine: 'SQLite (WAL mode, per-project foreign keys, parameterized queries only)',
      },
      nativeBridges: {
        adb: 'disconnected',
        scrcpy: 'disconnected',
        appium: 'disconnected',
        jadx: 'disconnected',
        apktool: 'disconnected',
        mobsf: 'disconnected',
        frida: 'disconnected',
        mcp: 'disconnected',
      },
      checkedAt: new Date().toISOString(),
    });
  });

  // NVIDIA assistant endpoint — routes through NVIDIA Build API only.
  app.post('/api/assistant', authGuard, assistantRateLimiter, async (req, res) => {
    const validated = validateAssistantRequestBody(
      req.body,
      new Set(NVIDIA_MODEL_REGISTRY.map((m) => m.id)),
      NVIDIA_PRIMARY_MODEL,
    );
    if (!validated.ok) {
      res.status(validated.status).json({
        error: validated.error,
        code: validated.code,
      });
      return;
    }

    const { message, model, agentName, projectContext, systemInstruction: customRole, history } =
      validated.value;

    const systemInstructionParts = [
      `You are ${agentName}, operating inside PHANTOM (Think. Plan. Execute. Verify.), a private AI Engineering, Reverse Engineering, Automation, and Cybersecurity Lab.`,
      'Respond concisely, technically, and accurately. Never claim to have executed native Fedora tools (ADB, scrcpy, JADX, Apktool, MobSF, Frida) unless real output was provided in the prompt.',
      projectContext ? `\nActive project context: ${projectContext}` : '',
      customRole ? `\nAgent role instructions: ${customRole}` : '',
    ].filter(Boolean);

    const systemInstruction = systemInstructionParts.join('\n');

    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [];
    if (systemInstruction) {
      messages.push({ role: 'system', content: systemInstruction });
    }
    const contextLines = history.map((item) =>
      `${item.role === 'assistant' ? 'Assistant' : 'User'}: ${item.content}`,
    );
    if (contextLines.length > 0) {
      messages.push({ role: 'user', content: `Previous conversation:\n${contextLines.join('\n\n')}\n\nUser: ${message}` });
    } else {
      messages.push({ role: 'user', content: message });
    }

    try {
      const result = await nvidiaGateway.complete({
        model,
        messages,
        temperature: 0.7,
        max_tokens: 4000,
        stream: false,
      });

      res.json({
        reply: result.reply,
        model: result.model,
        providerId: result.providerId,
        latencyMs: result.latencyMs,
        timestamp: result.timestamp,
        usage: result.usage,
      });
    } catch (err: unknown) {
      if (err instanceof NvidiaApiKeyMissingError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      if (err instanceof NvidiaModelNotFoundError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      if (err instanceof NvidiaUnsupportedCapabilityError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      if (err instanceof NvidiaApiError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      const safe = toSafeUpstreamError(err);
      res.status(safe.status).json({
        error: safe.error,
        code: safe.code,
      });
    }
  });

  // NVIDIA connection test endpoint — actually calls the NVIDIA API.
  app.post('/api/nvidia/test-connection', authGuard, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const model = typeof body.model === 'string' && body.model.trim()
      ? body.model.trim()
      : NVIDIA_PRIMARY_MODEL;

    try {
      const result = await nvidiaGateway.complete({
        model,
        messages: [
          { role: 'system', content: 'You are a connection test for the Phantom NVIDIA gateway. Reply with exactly "OK" and nothing else.' },
          { role: 'user', content: 'Ping' },
        ],
        temperature: 0,
        max_tokens: 10,
        stream: false,
      });

      res.json({
        success: true,
        model: result.model,
        providerId: result.providerId,
        latencyMs: result.latencyMs,
        timestamp: result.timestamp,
        usage: result.usage,
        reply: result.reply,
      });
    } catch (err: unknown) {
      if (err instanceof NvidiaApiError) {
        res.status(err.status).json({ success: false, error: err.message, code: err.code });
        return;
      }
      const safe = toSafeUpstreamError(err);
      res.status(safe.status).json({ success: false, error: safe.error, code: safe.code });
    }
  });

  // NVIDIA model catalogue endpoint.
  app.get('/api/nvidia/models', authGuard, (_req, res) => {
    const models = NVIDIA_MODEL_REGISTRY.map((m) => ({
      ...m,
      configured: nvidiaGateway.isConfigured(),
    }));
    res.json({
      provider: 'nvidia',
      primaryModel: NVIDIA_PRIMARY_MODEL,
      models,
    });
  });

  // NVIDIA agent role routing endpoint.
  app.get('/api/nvidia/agent-routing', authGuard, (_req, res) => {
    const routing = AGENT_ROLES.map((role) => ({
      role,
      model: getModelForAgentRole(role),
    }));
    res.json({ routing });
  });

  app.post('/api/nvidia/agent-routing', authGuard, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const role = typeof body.role === 'string' ? body.role.trim() : '';
    const modelId = typeof body.modelId === 'string' ? body.modelId.trim() : '';
    if (!role || !modelId) {
      res.status(400).json({ error: 'role and modelId are required.', code: 'INVALID_REQUEST' });
      return;
    }
    const ok = setModelForAgentRole(role, modelId);
    if (!ok) {
      res.status(400).json({ error: 'Model not found in NVIDIA registry.', code: 'MODEL_NOT_REGISTERED' });
      return;
    }
    res.json({ role, model: getModelForAgentRole(role), ok: true });
  });

  // Orchestrator capability and policy verification endpoint.
  app.get('/api/orchestrator/capabilities', authGuard, (_req, res) => {
    res.json({
      executionMode: 'browser-sandbox',
      isLiveAutonomousExecution: false,
      cloudAiConfigured: nvidiaGateway.isConfigured(),
      supportedModes: ['demo-simulated', 'cloud-assisted'],
      unavailableModes: ['native-autonomous'],
      note: 'Deterministic keyword routing is strictly separated from live multi-agent execution.',
    });
  });

  app.post('/api/orchestrator/evaluate-policy', authGuard, (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const executionMode =
      body.executionMode === 'demo-simulated' ||
      body.executionMode === 'cloud-assisted' ||
      body.executionMode === 'native-autonomous'
        ? (body.executionMode as ExecutionMode)
        : null;
    if (!executionMode || !isValidIdentifier(body.targetProjectId)) {
      res.status(400).json({
        error: 'Valid executionMode and targetProjectId are required.',
        code: 'INVALID_REQUEST',
      });
      return;
    }

    const decision = evaluateDelegationPolicy({
      executionMode,
      targetProjectId: body.targetProjectId.trim(),
      agentProjectAccessMode: body.agentProjectAccessMode === 'All' ? 'All' : 'Restricted',
      agentAllowedProjectIds: Array.isArray(body.agentAllowedProjectIds)
        ? body.agentAllowedProjectIds.filter((v): v is string => typeof v === 'string')
        : [],
      requestedMcpTools: Array.isArray(body.requestedMcpTools)
        ? body.requestedMcpTools.filter((v): v is string => typeof v === 'string')
        : [],
      mcpToolPolicies:
        body.mcpToolPolicies && typeof body.mcpToolPolicies === 'object' && !Array.isArray(body.mcpToolPolicies)
          ? (body.mcpToolPolicies as Record<string, 'Allow' | 'Ask' | 'Deny'>)
          : {},
      requireApprovalForDelegation: Boolean(body.requireApprovalForDelegation),
      enforceProjectPermissions: body.enforceProjectPermissions !== false,
      isLiveOrchestratorAvailable: false,
    });

    res.status(decision.allowed ? 200 : 403).json(decision);
  });

  // Memory endpoints
  app.get('/api/memory/migration-plan', authGuard, (_req, res) => {
    // Return the blueprint from memoryStore
    import('./memoryStore.ts').then(({ SQLITE_MIGRATION_BLUEPRINT }) => {
      res.json(SQLITE_MIGRATION_BLUEPRINT);
    });
  });

  app.get('/api/memory', authGuard, async (req, res) => {
    const scope = req.query.scope;
    const ownerId = typeof req.query.ownerId === 'string' ? req.query.ownerId : undefined;
    if (!isValidIdentifier(scope) || !['global', 'project', 'agent', 'application', 'session'].includes(scope)) {
      res.status(400).json({ error: 'Invalid scope.', code: 'INVALID_SCOPE' });
      return;
    }
    try {
      const records = await memoryService.list(scope as any, ownerId, parseCallerContextNvidia(req));
      res.json({ scope, records });
    } catch (err: unknown) {
      if (err instanceof MemoryIsolationError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to read memory store.', code: 'MEMORY_ERROR' });
    }
  });

  app.post('/api/memory', authGuard, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const scope = body.scope;
    if (typeof scope !== 'string' || !['global', 'project', 'agent', 'application', 'session'].includes(scope)) {
      res.status(400).json({ error: 'Invalid scope.', code: 'INVALID_SCOPE' });
      return;
    }
    try {
      const record = await memoryService.create(
        {
          scope: scope as any,
          scopeOwnerId: typeof body.scopeOwnerId === 'string' ? body.scopeOwnerId : undefined,
          title: typeof body.title === 'string' ? body.title : '',
          content: typeof body.content === 'string' ? body.content : '',
          tags: Array.isArray(body.tags) ? body.tags : undefined,
        },
        parseCallerContextNvidia(req),
      );
      res.status(201).json({ record });
    } catch (err: unknown) {
      if (err instanceof MemoryIsolationError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to store memory entry.', code: 'MEMORY_ERROR' });
    }
  });

  if (options.includeStaticFallback) {
    const distDir = path.resolve(__dirname, '..', 'dist');
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  return { app, securityConfig, nvidiaGateway, memoryService };
}

async function startNvidiaServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';
  const { app, securityConfig } = createNvidiaPhantomApp({
    port,
    includeStaticFallback: isProduction,
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, securityConfig.host, () => {
    console.log(
      `PHANTOM NVIDIA server running at http://${securityConfig.host}:${port} (auth: ${securityConfig.authMode})`,
    );
  });
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  startNvidiaServer().catch((err) => {
    console.error('Failed to start PHANTOM NVIDIA server:', err);
    process.exit(1);
  });
}
