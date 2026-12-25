import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CLOUD_MODEL,
  EmptyProviderResponseError,
  ProviderNotConfiguredError,
  createDefaultCloudAiGateway,
  type CloudAiGatewayService,
} from './server/aiGateway.ts';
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
  aiGateway?: CloudAiGatewayService;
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

export function createPhantomApp(options: PhantomAppOptions = {}): {
  app: express.Express;
  securityConfig: ServerSecurityConfig;
  aiGateway: CloudAiGatewayService;
  memoryService: MemoryIsolationService;
} {
  const env = options.env ?? process.env;
  const port = options.port ?? (Number(env.PORT) || 3000);
  const securityConfig = buildServerSecurityConfig(env, port);
  const aiGateway = options.aiGateway ?? createDefaultCloudAiGateway(env);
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
    res.json({
      cloudAiConfigured: aiGateway.isPrimaryConfigured(),
      provider: 'Google Gemini (server-side)',
      defaultModel: DEFAULT_CLOUD_MODEL,
      runtimeMode: env.NODE_ENV === 'production' ? 'production' : 'development',
      hostBridge: 'browser-sandbox',
      hostBinding: securityConfig.isLoopback ? 'loopback-only' : 'configured-host',
      authMode: securityConfig.authMode,
      authRequired: securityConfig.authRequired,
      supportedProviders: aiGateway.getProviderSummary(),
      availableModels: aiGateway.getAvailableModels(),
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

  // Real server-side Cloud AI endpoint routed through the provider-independent gateway.
  app.post('/api/assistant', authGuard, assistantRateLimiter, async (req, res) => {
    const validated = validateAssistantRequestBody(
      req.body,
      aiGateway.getAllowedModelIds(),
      DEFAULT_CLOUD_MODEL,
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

    const systemInstruction = [
      `You are ${agentName}, operating inside PHANTOM (Think. Plan. Execute. Verify.), a private AI Engineering, Reverse Engineering, Automation, and Cybersecurity Lab.`,
      'Respond concisely, technically, and accurately. Never claim to have executed native Fedora tools (ADB, scrcpy, JADX, Apktool, MobSF, Frida) unless real output was provided in the prompt.',
      projectContext ? `\nActive project context: ${projectContext}` : '',
      customRole ? `\nAgent role instructions: ${customRole}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const contextLines = history.map((item) =>
      `${item.role === 'assistant' ? 'Assistant' : 'User'}: ${item.content}`,
    );
    const inputPrompt =
      contextLines.length > 0
        ? `Previous conversation:\n${contextLines.join('\n\n')}\n\nUser: ${message}`
        : message;

    try {
      const result = await aiGateway.complete({
        model,
        prompt: inputPrompt,
        systemInstruction,
      });

      res.json({
        reply: result.reply,
        model: result.model,
        providerId: result.providerId,
        latencyMs: result.latencyMs,
        timestamp: result.timestamp,
      });
    } catch (err: unknown) {
      if (err instanceof ProviderNotConfiguredError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      if (err instanceof EmptyProviderResponseError) {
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

  // Orchestrator capability and policy verification endpoint (never fakes autonomous execution).
  app.get('/api/orchestrator/capabilities', authGuard, (_req, res) => {
    res.json({
      executionMode: 'browser-sandbox',
      isLiveAutonomousExecution: false,
      cloudAiConfigured: aiGateway.isPrimaryConfigured(),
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

  return { app, securityConfig, aiGateway, memoryService };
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
      `PHANTOM server running at http://${securityConfig.host}:${port} (auth: ${securityConfig.authMode})`,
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
