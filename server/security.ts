import crypto from 'node:crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';

export type HostAuthMode = 'token-required' | 'loopback-local' | 'hosted-preview-open' | 'blocked-unconfigured';

export interface ServerSecurityConfig {
  host: string;
  isLoopback: boolean;
  isHostedPreview: boolean;
  apiTokenConfigured: boolean;
  authMode: HostAuthMode;
  authRequired: boolean;
  allowedOrigins: Set<string>;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const SAFE_HOST_PATTERN = /^[a-zA-Z0-9.:[\]-]{1,120}$/;

function isSafeHost(candidate: string): boolean {
  return SAFE_HOST_PATTERN.test(candidate);
}

/**
 * Resolves server host binding:
 * - Explicit PHANTOM_HOST or HOST wins (if valid).
 * - Managed hosted preview environments (K_SERVICE or APP_URL set) bind to 0.0.0.0.
 * - Local Fedora execution defaults strictly to loopback (127.0.0.1).
 */
export function resolveServerHost(env: NodeJS.ProcessEnv = process.env): {
  host: string;
  isLoopback: boolean;
  isHostedPreview: boolean;
} {
  const isHostedPreview = Boolean(
    (env.K_SERVICE && env.K_SERVICE.trim()) || (env.APP_URL && env.APP_URL.trim()),
  );
  const explicit = (env.PHANTOM_HOST || env.HOST || '').trim();
  if (explicit && isSafeHost(explicit)) {
    return {
      host: explicit,
      isLoopback: LOOPBACK_HOSTS.has(explicit.toLowerCase()),
      isHostedPreview,
    };
  }
  if (isHostedPreview) {
    return { host: '0.0.0.0', isLoopback: false, isHostedPreview: true };
  }
  return { host: '127.0.0.1', isLoopback: true, isHostedPreview: false };
}

function tryParseOrigin(value: string): string | null {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function resolveAllowedOrigins(
  env: NodeJS.ProcessEnv = process.env,
  port = Number(env.PORT) || 3000,
): Set<string> {
  const origins = new Set<string>([
    `http://127.0.0.1:${port}`,
    `http://localhost:${port}`,
    `https://127.0.0.1:${port}`,
    `https://localhost:${port}`,
  ]);

  if (env.APP_URL) {
    const appOrigin = tryParseOrigin(env.APP_URL);
    if (appOrigin) origins.add(appOrigin);
  }

  if (env.PHANTOM_ALLOWED_ORIGINS) {
    for (const part of env.PHANTOM_ALLOWED_ORIGINS.split(',')) {
      const origin = tryParseOrigin(part);
      if (origin) origins.add(origin);
    }
  }

  return origins;
}

export function buildServerSecurityConfig(
  env: NodeJS.ProcessEnv = process.env,
  port = Number(env.PORT) || 3000,
): ServerSecurityConfig {
  const { host, isLoopback, isHostedPreview } = resolveServerHost(env);
  const rawToken = (env.PHANTOM_API_TOKEN || '').trim();
  const apiTokenConfigured = rawToken.length >= 16;

  let authMode: HostAuthMode;
  let authRequired: boolean;
  if (apiTokenConfigured) {
    authMode = 'token-required';
    authRequired = true;
  } else if (isLoopback) {
    authMode = 'loopback-local';
    authRequired = false;
  } else if (isHostedPreview) {
    authMode = 'hosted-preview-open';
    authRequired = false;
  } else {
    // Non-loopback standalone binding without an explicit API token fails closed.
    authMode = 'blocked-unconfigured';
    authRequired = true;
  }

  return {
    host,
    isLoopback,
    isHostedPreview,
    apiTokenConfigured,
    authMode,
    authRequired,
    allowedOrigins: resolveAllowedOrigins(env, port),
  };
}

export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    // Compare against dummy buffer to avoid fast-return length leak
    const pad = Buffer.alloc(b.length);
    crypto.timingSafeEqual(pad, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function extractRequestToken(req: Request): string {
  const authHeader = req.get('authorization');
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  const altHeader = req.get('x-phantom-token');
  return altHeader ? altHeader.trim() : '';
}

/**
 * Security headers compatible with AI Studio iframe preview (no X-Frame-Options).
 */
export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
}

/**
 * Validates Origin header on mutating API calls against same-host or configured allowlist.
 * Never sets wildcard Access-Control-Allow-Origin.
 */
export function createOriginGuard(allowedOrigins: Set<string>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    const originHeader = req.get('origin');
    if (!originHeader) {
      // Non-browser local CLI callers omit Origin; auth guard still applies.
      next();
      return;
    }

    const parsedOrigin = tryParseOrigin(originHeader);
    if (!parsedOrigin) {
      res.status(403).json({
        error: 'Malformed Origin header rejected.',
        code: 'ORIGIN_DENIED',
      });
      return;
    }

    if (allowedOrigins.has(parsedOrigin)) {
      next();
      return;
    }

    const forwardedHost = (req.get('x-forwarded-host') || req.get('host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    try {
      const originHost = new URL(parsedOrigin).host.toLowerCase();
      if (forwardedHost && originHost === forwardedHost) {
        next();
        return;
      }
    } catch {
      // Fall through to reject
    }

    res.status(403).json({
      error: 'Cross-origin request rejected by server origin policy.',
      code: 'ORIGIN_DENIED',
    });
  };
}

/**
 * Enforces API token authentication on sensitive endpoints based on ServerSecurityConfig.
 */
export function createApiAuthGuard(
  config: ServerSecurityConfig,
  env: NodeJS.ProcessEnv = process.env,
): RequestHandler {
  const configuredToken = (env.PHANTOM_API_TOKEN || '').trim();

  return (req: Request, res: Response, next: NextFunction): void => {
    if (config.authMode === 'blocked-unconfigured') {
      res.status(503).json({
        error:
          'Server is bound outside loopback without PHANTOM_API_TOKEN configured. Set PHANTOM_API_TOKEN (min 16 characters) or bind PHANTOM_HOST=127.0.0.1.',
        code: 'AUTH_NOT_CONFIGURED',
      });
      return;
    }

    if (!config.authRequired) {
      next();
      return;
    }

    const provided = extractRequestToken(req);
    if (!provided || !timingSafeTokenEqual(provided, configuredToken)) {
      res.status(401).json({
        error: 'Valid API access token required for this endpoint.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    next();
  };
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxKeys?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class FixedWindowRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(options: RateLimiterOptions) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.maxKeys = options.maxKeys ?? 512;
  }

  check(key: string, now = Date.now()): RateLimitResult {
    const existing = this.buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      if (this.buckets.size >= this.maxKeys) {
        this.prune(now);
      }
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: Math.ceil(this.windowMs / 1000),
      };
    }

    if (existing.count >= this.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  private prune(now: number): void {
    for (const [key, bucket] of this.buckets.entries()) {
      if (now >= bucket.resetAt) {
        this.buckets.delete(key);
      }
    }
    if (this.buckets.size >= this.maxKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) {
        this.buckets.delete(oldestKey);
      }
    }
  }
}

export function createRateLimitMiddleware(limiter: FixedWindowRateLimiter): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const result = limiter.check(clientKey);
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait before retrying.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    next();
  };
}

export interface ValidatedAssistantRequest {
  message: string;
  model: string;
  agentName: string;
  projectContext?: string;
  systemInstruction?: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  projectId?: string;
  agentId?: string;
}

const SAFE_ID_PATTERN = /^[a-zA-Z0-9._-]{1,80}$/;

export function isValidIdentifier(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_PATTERN.test(value.trim());
}

export function validateAssistantRequestBody(
  body: unknown,
  allowedModels: ReadonlySet<string>,
  defaultModel: string,
): { ok: true; value: ValidatedAssistantRequest } | { ok: false; status: number; code: string; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const message = typeof record.message === 'string' ? record.message.trim() : '';
  if (!message) {
    return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'Message cannot be empty.' };
  }
  if (message.length > 16000) {
    return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'Message exceeds 16,000 character limit.' };
  }

  const requestedModel =
    record.model === undefined || record.model === null || record.model === ''
      ? defaultModel
      : typeof record.model === 'string'
        ? record.model.trim()
        : '';
  if (!requestedModel || !allowedModels.has(requestedModel)) {
    return {
      ok: false,
      status: 400,
      code: 'UNSUPPORTED_MODEL',
      error: 'Requested model is not recognized or not supported by this gateway.',
    };
  }

  let agentName = 'Phantom Orchestrator';
  if (record.agentName !== undefined) {
    if (typeof record.agentName !== 'string' || record.agentName.trim().length > 120) {
      return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'agentName must be a string up to 120 characters.' };
    }
    if (record.agentName.trim()) {
      agentName = record.agentName.trim();
    }
  }

  let projectContext: string | undefined;
  if (record.projectContext !== undefined && record.projectContext !== null && record.projectContext !== '') {
    if (typeof record.projectContext !== 'string' || record.projectContext.length > 2000) {
      return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'projectContext must be a string up to 2,000 characters.' };
    }
    projectContext = record.projectContext.trim() || undefined;
  }

  let systemInstruction: string | undefined;
  if (record.systemInstruction !== undefined && record.systemInstruction !== null && record.systemInstruction !== '') {
    if (typeof record.systemInstruction !== 'string' || record.systemInstruction.length > 4000) {
      return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'systemInstruction must be a string up to 4,000 characters.' };
    }
    systemInstruction = record.systemInstruction.trim() || undefined;
  }

  let projectId: string | undefined;
  if (record.projectId !== undefined && record.projectId !== null && record.projectId !== '') {
    if (!isValidIdentifier(record.projectId)) {
      return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'Invalid projectId format.' };
    }
    projectId = record.projectId.trim();
  }

  let agentId: string | undefined;
  if (record.agentId !== undefined && record.agentId !== null && record.agentId !== '') {
    if (!isValidIdentifier(record.agentId)) {
      return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'Invalid agentId format.' };
    }
    agentId = record.agentId.trim();
  }

  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  if (record.history !== undefined) {
    if (!Array.isArray(record.history)) {
      return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'history must be an array.' };
    }
    const trimmedHistory = record.history.slice(-10);
    let totalChars = 0;
    for (const item of trimmedHistory) {
      if (!item || typeof item !== 'object') {
        return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'Each history entry must be an object.' };
      }
      const entry = item as Record<string, unknown>;
      if (entry.role !== 'user' && entry.role !== 'assistant') {
        return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'History role must be "user" or "assistant".' };
      }
      if (typeof entry.content !== 'string') {
        return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'History content must be a string.' };
      }
      const content = entry.content.slice(0, 3000);
      totalChars += content.length;
      if (totalChars > 24000) {
        return { ok: false, status: 400, code: 'INVALID_REQUEST', error: 'Conversation history exceeds size limit.' };
      }
      history.push({ role: entry.role, content });
    }
  }

  return {
    ok: true,
    value: {
      message,
      model: requestedModel,
      agentName,
      projectContext,
      systemInstruction,
      history,
      projectId,
      agentId,
    },
  };
}

/**
 * Produces safe client-facing error details without leaking SDK internals,
 * stack traces, or credentials.
 */
export function toSafeUpstreamError(err: unknown): {
  status: number;
  code: string;
  error: string;
} {
  const errObj = err as { status?: unknown; code?: unknown };
  const rawStatus = typeof errObj?.status === 'number' ? errObj.status : 502;
  if (rawStatus === 400 || rawStatus === 401 || rawStatus === 403) {
    return {
      status: rawStatus === 401 ? 502 : rawStatus,
      code: 'PROVIDER_REQUEST_REJECTED',
      error: 'The cloud AI request was rejected. Verify your API key configuration on the server.',
    };
  }
  if (rawStatus === 404) {
    return {
      status: 400,
      code: 'UNSUPPORTED_MODEL',
      error: 'The requested model identifier was not found on the cloud provider.',
    };
  }
  if (rawStatus === 429) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      error: 'Cloud AI rate limit or quota reached for this model. Select another model or retry later.',
    };
  }
  return {
    status: rawStatus >= 500 && rawStatus < 600 ? rawStatus : 502,
    code: 'UPSTREAM_ERROR',
    error: 'Unable to complete the request with the configured cloud AI provider.',
  };
}
