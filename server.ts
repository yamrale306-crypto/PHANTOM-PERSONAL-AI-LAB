import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  NVIDIA_PRIMARY_MODEL,
  NvidiaApiKeyMissingError,
  NvidiaApiError,
  NvidiaModelNotFoundError,
  NvidiaUnsupportedCapabilityError,
  NvidiaChatAdapter,
  type NvidiaPhantomAppOptions,
} from './server/nvidiaGateway.ts';
import {
  TOOL_REGISTRY,
  findTool,
  listToolNames,
  toNvidiaTools,
} from './server/toolRegistry.ts';
import {
  invokeTool,
  type ToolInvokeOutcome,
} from './server/toolExecutor.ts';
import type {
  ToolExecutionRequest,
  ToolApprovalRequest,
  ToolExecutionResult,
} from './server/toolTypes.ts';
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
} from './server/security.ts';
import {
  InMemoryScopedMemoryRepository,
  MemoryIsolationError,
  MemoryIsolationService,
  SQLITE_MIGRATION_BLUEPRINT,
  isValidMemoryScope,
  type MemoryCallerContext,
} from './server/memoryStore.ts';
import { evaluateDelegationPolicy, type ExecutionMode } from './server/agentPolicy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface PhantomAppOptions {
  env?: NodeJS.ProcessEnv;
  port?: number;
  nvidiaGateway?: NvidiaChatAdapter;
  memoryService?: MemoryIsolationService;
  assistantRateLimitMax?: number;
  apiRateLimitMax?: number;
  includeStaticFallback?: boolean;
}

function parseCallerContext(req: Request): MemoryCallerContext {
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

/* ------------------------------------------------------------------ */
/* Tool approval store (in-memory)                                    */
/* ------------------------------------------------------------------ */

const toolApprovals = new Map<string, ToolApprovalRequest>();

function createToolApproval(
  toolName: string,
  args: Record<string, unknown>,
  projectId: string,
  deviceSerial: string | undefined,
  operatorId: string,
  riskLevel: 'Low' | 'Medium' | 'High',
  reason: string,
): ToolApprovalRequest {
  const id = `appr-tool-${crypto.randomUUID()}`;
  const approval: ToolApprovalRequest = {
    id,
    toolName,
    arguments: args,
    projectId,
    deviceSerial,
    operatorId,
    riskLevel,
    reason,
    status: 'Pending',
    requestedAt: new Date().toISOString(),
  };
  toolApprovals.set(id, approval);
  return approval;
}

function getToolApproval(id: string): ToolApprovalRequest | undefined {
  return toolApprovals.get(id);
}

function decideToolApproval(
  id: string,
  decision: 'Approved' | 'Rejected',
  decidedBy: string,
): ToolApprovalRequest | undefined {
  const existing = toolApprovals.get(id);
  if (!existing || existing.status !== 'Pending') return undefined;
  const next: ToolApprovalRequest = {
    ...existing,
    status: decision,
    decidedAt: new Date().toISOString(),
    decidedBy,
  };
  toolApprovals.set(id, next);
  return next;
}

function listToolApprovals(): ToolApprovalRequest[] {
  return [...toolApprovals.values()];
}

/* ------------------------------------------------------------------ */
/* NVIDIA assistant endpoint with tool-calling support                */
/* ------------------------------------------------------------------ */
export function createPhantomApp(options: PhantomAppOptions = {}): {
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
  // Tight request-size limit to protect against oversized payload abuse
  app.use(express.json({ limit: '100kb', strict: true }));

  // Return safe JSON error for malformed or oversized JSON request bodies
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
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

  // Public runtime status endpoint — never exposes credentials, keys, or tokens.
  app.get('/api/status', (_req, res) => {
    const models = [
      {
        id: NVIDIA_PRIMARY_MODEL,
        displayName: 'Nemotron 3.5 Super VL 120B-A12B',
        provider: 'nvidia',
        configured: nvidiaGateway.isConfigured(),
        capabilities: ['chat', 'code', 'reasoning', 'json', 'tool_calling', 'vision'],
        contextWindow: 128000,
        availability: 'available',
      },
    ];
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
      availableModels: models,
      memoryIsolation: {
        scopes: ['global', 'project', 'agent', 'application', 'session'],
        engine: 'in-memory-preview',
        backendEnforced: true,
        targetEngine: SQLITE_MIGRATION_BLUEPRINT.recommendedEngine,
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

  // Real server-side NVIDIA AI endpoint routed through the NVIDIA Build API.
  app.post('/api/assistant', authGuard, assistantRateLimiter, async (req, res) => {
    const validated = validateAssistantRequestBody(
      req.body,
      new Set([NVIDIA_PRIMARY_MODEL]),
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

    // Extract tool definitions from request body (validated separately)
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const requestedTools = Array.isArray(body.tools) ? body.tools : [];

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
      messages.push({
        role: 'user',
        content: `Previous conversation:\n${contextLines.join('\n\n')}\n\nUser: ${message}`,
      });
    } else {
      messages.push({ role: 'user', content: message });
    }

    // Build NVIDIA-compatible tools from the Phantom tool registry
    const nvidiaTools = toNvidiaTools();
    const toolResults: Array<{ toolCallId: string; content: string }> = [];
    let toolExecutionRequired = false;
    let toolApprovalRequired = false;
    let pendingApprovalId: string | undefined;

    try {
      // First call: ask NVIDIA if it wants to use any tools
      const result = await nvidiaGateway.complete({
        model,
        messages,
        temperature: 0.7,
        max_tokens: 4000,
        stream: false,
        tools: requestedTools.length > 0 ? requestedTools : nvidiaTools,
        tool_choice: requestedTools.length > 0 ? 'auto' : undefined,
      });

      // If NVIDIA requested tool calls, execute them through the pipeline
      if (result.tool_calls && result.tool_calls.length > 0) {
        toolExecutionRequired = true;

        for (const toolCall of result.tool_calls) {
          const tool = findTool(toolCall.function.name);
          if (!tool) {
            toolResults.push({
              toolCallId: toolCall.id,
              content: JSON.stringify({ error: `Unknown tool: ${toolCall.function.name}` }),
            });
            continue;
          }

          let args: Record<string, unknown>;
          try {
            args = JSON.parse(toolCall.function.arguments);
          } catch {
            toolResults.push({
              toolCallId: toolCall.id,
              content: JSON.stringify({ error: 'Invalid tool arguments JSON' }),
            });
            continue;
          }

          const request: ToolExecutionRequest = {
            toolName: toolCall.function.name,
            arguments: args as Record<string, unknown>,
            projectId: (body.projectId as string) ?? 'default',
            deviceSerial: (body.deviceSerial as string | undefined),
            operatorId: 'local-operator',
            correlationId: toolCall.id,
          };

          const authorizedDevices: string[] = [];
          const authorizedProjects: string[] = [request.projectId];

          const outcome: ToolInvokeOutcome = invokeTool(request, authorizedDevices, authorizedProjects);

          if (!outcome.decision.allowed) {
            toolResults.push({
              toolCallId: toolCall.id,
              content: JSON.stringify({ error: outcome.decision.reason, code: outcome.decision.code }),
            });
            continue;
          }

          if (outcome.approvalRequired || outcome.decision.requiresApproval) {
            toolApprovalRequired = true;
            const toolDef = findTool(toolCall.function.name)!;
            const approval = createToolApproval(
              toolCall.function.name,
              args,
              request.projectId,
              request.deviceSerial,
              request.operatorId,
              toolDef.riskLevel,
              outcome.decision.reason,
            );
            pendingApprovalId = approval.id;
            toolResults.push({
              toolCallId: toolCall.id,
              content: JSON.stringify({
                error: 'Approval required',
                code: 'APPROVAL_REQUIRED',
                approvalId: approval.id,
                reason: outcome.decision.reason,
              }),
            });
            continue;
          }

          if (outcome.result) {
            toolResults.push({
              toolCallId: toolCall.id,
              content: JSON.stringify(outcome.result.output),
            });
          }
        }

        // If we have tool results, send them back to NVIDIA for a final response
        if (toolResults.length > 0 && !toolApprovalRequired) {
          const toolMessages: Array<{ role: 'tool'; tool_call_id: string; content: string }> = toolResults.map((tr) => ({
            role: 'tool',
            tool_call_id: tr.toolCallId,
            content: tr.content,
          }));

          // Append assistant message with tool_calls, then tool results
          messages.push({
            role: 'assistant',
            content: '',
          } as any);

          // Actually, we need to reconstruct: add assistant message with tool_calls, then tool messages
          // Let me redo this more carefully
          const finalMessages: Array<{ role: string; content: string; tool_calls?: any[] }> = [
            { role: 'system', content: systemInstruction },
            ...messages.slice(1).map((m) => ({ role: m.role, content: m.content })),
            {
              role: 'assistant',
              content: result.reply,
              tool_calls: result.tool_calls.map((tc) => ({
                id: tc.id,
                type: 'function',
                function: { name: tc.function.name, arguments: tc.function.arguments },
              })),
            },
            ...toolResults.map((tr) => ({
              role: 'tool',
              tool_call_id: tr.toolCallId,
              content: tr.content,
            })),
          ];

          const finalResult = await nvidiaGateway.complete({
            model,
            messages: finalMessages as any,
            temperature: 0.7,
            max_tokens: 4000,
            stream: false,
          });

          res.json({
            reply: finalResult.reply,
            model: finalResult.model,
            providerId: finalResult.providerId,
            latencyMs: result.latencyMs + finalResult.latencyMs,
            timestamp: finalResult.timestamp,
            usage: finalResult.usage,
            tool_calls_executed: toolResults.length,
            tool_results: toolResults,
          });
          return;
        }

        // Approval required - return pending approval
        res.status(202).json({
          reply: result.reply,
          model: result.model,
          providerId: result.providerId,
          latencyMs: result.latencyMs,
          timestamp: result.timestamp,
          tool_calls: result.tool_calls,
          approval_required: true,
          approval_id: pendingApprovalId,
          message: 'Tool execution requires operator approval. Use POST /api/nvidia/approve-tool/:id to approve.',
        });
        return;
      }

      // No tool calls - return normal response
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

  // NVIDIA connection test endpoint — actually calls the NVIDIA service.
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
    const models = [
      {
        id: NVIDIA_PRIMARY_MODEL,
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
        configured: nvidiaGateway.isConfigured(),
      },
    ];
    res.json({
      provider: 'nvidia',
      primaryModel: NVIDIA_PRIMARY_MODEL,
      models,
    });
  });

  // NVIDIA agent role routing endpoint.
  app.get('/api/nvidia/agent-routing', authGuard, (_req, res) => {
    const roles = [
      'Chief Agent', 'Architect', 'Developer', 'Researcher', 'APK Analyst',
      'Vision Agent', 'Security Agent', 'QA Agent', 'Documentation Agent',
    ];
    const routing = roles.map((role) => ({
      role,
      model: NVIDIA_PRIMARY_MODEL,
    }));
    res.json({ routing });
  });

  // NVIDIA tool catalogue endpoint.
  app.get('/api/nvidia/tools', authGuard, (_req, res) => {
    const tools = TOOL_REGISTRY.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      requiredPermission: t.requiredPermission,
      riskLevel: t.riskLevel,
      requiresApproval: t.requiresApproval,
      handler: t.handler,
    }));
    res.json({ tools });
  });

  // Execute a tool through the validation + permission + execution pipeline.
  // Returns either an execution result or an approval requirement.
  app.post('/api/nvidia/execute-tool', authGuard, async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const toolName = typeof body.toolName === 'string' ? body.toolName : '';
    const args = (typeof body.arguments === 'object' && body.arguments !== null
      ? body.arguments
      : {}) as Record<string, unknown>;
    const projectId = typeof body.projectId === 'string' ? body.projectId : '';
    const deviceSerial = typeof body.deviceSerial === 'string' ? body.deviceSerial : undefined;
    const operatorId = typeof body.operatorId === 'string' ? body.operatorId : 'local-operator';

    if (!toolName) {
      res.status(400).json({ error: 'toolName is required.', code: 'INVALID_REQUEST' });
      return;
    }
    if (!projectId) {
      res.status(400).json({ error: 'projectId is required.', code: 'INVALID_REQUEST' });
      return;
    }

    const tool = findTool(toolName);
    if (!tool) {
      res.status(400).json({ error: `Unknown tool: ${toolName}.`, code: 'TOOL_UNKNOWN' });
      return;
    }

    const request: ToolExecutionRequest = {
      toolName,
      arguments: args,
      projectId,
      deviceSerial,
      operatorId,
      correlationId: `tool-${crypto.randomUUID()}`,
    };

    // Authorized devices come from ADB discovery; for now, all discovered devices are authorized.
    // Authorized projects come from workspace state; for now, any valid projectId is accepted.
    const authorizedDevices: string[] = [];
    const authorizedProjects: string[] = [projectId];

    const outcome: ToolInvokeOutcome = invokeTool(request, authorizedDevices, authorizedProjects);

    if (!outcome.decision.allowed) {
      res.status(403).json({
        decision: outcome.decision,
        validation: outcome.validation,
        approvalRequired: false,
      });
      return;
    }

    if (outcome.approvalRequired || outcome.decision.requiresApproval) {
      const toolDef = findTool(toolName)!;
      const approval = createToolApproval(
        toolName,
        args,
        projectId,
        deviceSerial,
        operatorId,
        toolDef.riskLevel,
        outcome.decision.reason,
      );
      res.status(202).json({
        decision: outcome.decision,
        validation: outcome.validation,
        approvalRequired: true,
        approvalId: approval.id,
        approval: {
          id: approval.id,
          toolName: approval.toolName,
          riskLevel: approval.riskLevel,
          reason: approval.reason,
          status: approval.status,
          requestedAt: approval.requestedAt,
        },
      });
      return;
    }

    res.json({
      decision: outcome.decision,
      validation: outcome.validation,
      result: outcome.result,
      approvalRequired: false,
    });
  });

  // Approve or reject a pending tool execution.
  app.post('/api/nvidia/approve-tool/:id', authGuard, (req, res) => {
    const id = req.params.id;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const decision = body.decision === 'Approved' || body.decision === 'Rejected'
      ? (body.decision as 'Approved' | 'Rejected')
      : null;
    const decidedBy = typeof body.decidedBy === 'string' ? body.decidedBy : 'local-operator';

    if (!decision) {
      res.status(400).json({ error: 'decision must be "Approved" or "Rejected".', code: 'INVALID_REQUEST' });
      return;
    }

    const updated = decideToolApproval(id, decision, decidedBy);
    if (!updated) {
      res.status(404).json({ error: 'Tool approval not found or already decided.', code: 'NOT_FOUND' });
      return;
    }

    res.json({ approval: updated });
  });

  // List all tool approval requests.
  app.get('/api/nvidia/approvals', authGuard, (_req, res) => {
    res.json({ approvals: listToolApprovals() });
  });

  // Orchestrator capability and policy verification endpoint (never fakes autonomous execution).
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

  // Backend-enforced isolated memory API (preview in-memory store; SQLite-ready contract).
  app.get('/api/memory/migration-plan', authGuard, (_req, res) => {
    res.json(SQLITE_MIGRATION_BLUEPRINT);
  });

  app.get('/api/memory', authGuard, async (req, res) => {
    const scope = req.query.scope;
    const ownerId = typeof req.query.ownerId === 'string' ? req.query.ownerId : undefined;
    if (!isValidMemoryScope(scope)) {
      res.status(400).json({
        error: 'Query parameter "scope" must be one of: global, project, agent, application, session.',
        code: 'INVALID_SCOPE',
      });
      return;
    }

    try {
      const records = await memoryService.list(scope, ownerId, parseCallerContext(req));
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
    if (!isValidMemoryScope(body.scope)) {
      res.status(400).json({
        error: 'Field "scope" must be one of: global, project, agent, application, session.',
        code: 'INVALID_SCOPE',
      });
      return;
    }
    try {
      const record = await memoryService.create(
        {
          scope: body.scope,
          scopeOwnerId: typeof body.scopeOwnerId === 'string' ? body.scopeOwnerId : undefined,
          title: typeof body.title === 'string' ? body.title : '',
          content: typeof body.content === 'string' ? body.content : '',
          tags: Array.isArray(body.tags) ? (body.tags as string[]) : undefined,
        },
        parseCallerContext(req),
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

  app.delete('/api/memory/:id', authGuard, async (req, res) => {
    try {
      await memoryService.remove(String(req.params.id ?? ''), parseCallerContext(req));
      res.json({ deleted: true });
    } catch (err: unknown) {
      if (err instanceof MemoryIsolationError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(500).json({ error: 'Unable to delete memory entry.', code: 'MEMORY_ERROR' });
    }
  });

  if (options.includeStaticFallback) {
    const distDir = path.resolve(__dirname, 'dist');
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

async function startServer() {
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';
  const { app, securityConfig } = createPhantomApp({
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
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule) {
  startServer().catch((err) => {
    console.error('Failed to start PHANTOM server:', err);
    process.exit(1);
  });
}
