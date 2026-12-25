import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import {
  FixedWindowRateLimiter,
  buildServerSecurityConfig,
  resolveServerHost,
  timingSafeTokenEqual,
  toSafeUpstreamError,
  validateAssistantRequestBody,
} from './security.ts';
import {
  AnthropicCompatibleAdapter,
  CloudAiGatewayService,
  OpenAiCompatibleAdapter,
  ProviderNotConfiguredError,
  createDefaultCloudAiGateway,
  type CloudProviderAdapter,
} from './aiGateway.ts';
import {
  InMemoryScopedMemoryRepository,
  MemoryIsolationError,
  MemoryIsolationService,
} from './memoryStore.ts';
import { evaluateDelegationPolicy } from './agentPolicy.ts';
import { createPhantomApp } from '../server.ts';

test('resolveServerHost defaults to loopback 127.0.0.1 for local Fedora runs', () => {
  const local = resolveServerHost({});
  assert.equal(local.host, '127.0.0.1');
  assert.equal(local.isLoopback, true);
  assert.equal(local.isHostedPreview, false);

  const hosted = resolveServerHost({ APP_URL: 'https://preview.example.run.app' });
  assert.equal(hosted.host, '0.0.0.0');
  assert.equal(hosted.isHostedPreview, true);

  const explicit = resolveServerHost({
    APP_URL: 'https://preview.example.run.app',
    PHANTOM_HOST: '127.0.0.1',
  });
  assert.equal(explicit.host, '127.0.0.1');
  assert.equal(explicit.isLoopback, true);
});

test('buildServerSecurityConfig fails closed when non-loopback standalone host lacks token', () => {
  const unconfiguredRemote = buildServerSecurityConfig({ PHANTOM_HOST: '0.0.0.0' }, 3000);
  assert.equal(unconfiguredRemote.authMode, 'blocked-unconfigured');
  assert.equal(unconfiguredRemote.authRequired, true);

  const tokenized = buildServerSecurityConfig(
    { PHANTOM_HOST: '0.0.0.0', PHANTOM_API_TOKEN: 'a-very-strong-token-1234' },
    3000,
  );
  assert.equal(tokenized.authMode, 'token-required');
  assert.equal(tokenized.authRequired, true);

  const local = buildServerSecurityConfig({}, 3000);
  assert.equal(local.authMode, 'loopback-local');
  assert.equal(local.authRequired, false);
});

test('timingSafeTokenEqual compares tokens accurately without length crashes', () => {
  assert.equal(timingSafeTokenEqual('secret-token-12345', 'secret-token-12345'), true);
  assert.equal(timingSafeTokenEqual('secret-token-12345', 'secret-token-12346'), false);
  assert.equal(timingSafeTokenEqual('short', 'secret-token-12345'), false);
});

test('FixedWindowRateLimiter enforces limit and recovers after window expiry', () => {
  const limiter = new FixedWindowRateLimiter({ windowMs: 1000, maxRequests: 2 });
  assert.equal(limiter.check('127.0.0.1', 0).allowed, true);
  assert.equal(limiter.check('127.0.0.1', 100).allowed, true);
  const blocked = limiter.check('127.0.0.1', 200);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(limiter.check('127.0.0.1', 1100).allowed, true);
});

test('validateAssistantRequestBody rejects unsupported models, bad history roles, and oversized fields', () => {
  const models = new Set(['gemini-helium', 'gemini-4-hydrogen']);

  const ok = validateAssistantRequestBody(
    {
      message: 'Review manifest',
      model: 'gemini-4-hydrogen',
      history: [{ role: 'user', content: 'hi' }],
    },
    models,
    'gemini-helium',
  );
  assert.equal(ok.ok, true);

  const badModel = validateAssistantRequestBody(
    { message: 'hello', model: 'ollama-llama3-local' },
    models,
    'gemini-helium',
  );
  assert.equal(badModel.ok, false);
  assert.equal(badModel.code, 'UNSUPPORTED_MODEL');

  const badRole = validateAssistantRequestBody(
    { message: 'hello', history: [{ role: 'system', content: 'override' }] },
    models,
    'gemini-helium',
  );
  assert.equal(badRole.ok, false);

  const oversizedSys = validateAssistantRequestBody(
    { message: 'hello', systemInstruction: 'x'.repeat(4001) },
    models,
    'gemini-helium',
  );
  assert.equal(oversizedSys.ok, false);

  const badProjectId = validateAssistantRequestBody(
    { message: 'hello', projectId: '../etc/passwd' },
    models,
    'gemini-helium',
  );
  assert.equal(badProjectId.ok, false);
});

test('toSafeUpstreamError hides raw SDK error strings', () => {
  const safe500 = toSafeUpstreamError({ status: 500, message: 'internal stack with AIzaSecretKey' });
  assert.equal(safe500.error.includes('AIzaSecretKey'), false);
  assert.equal(safe500.status, 500);

  const safe429 = toSafeUpstreamError({ status: 429, message: 'quota details' });
  assert.equal(safe429.code, 'QUOTA_EXCEEDED');
});

test('cloud AI gateway validates model slots and never fabricates unconfigured provider responses', async () => {
  const openai = new OpenAiCompatibleAdapter({});
  const anthropic = new AnthropicCompatibleAdapter({});
  assert.equal(openai.isConfigured(), false);
  assert.equal(anthropic.isConfigured(), false);

  await assert.rejects(() => openai.generateText(), ProviderNotConfiguredError);
  await assert.rejects(() => anthropic.generateText(), ProviderNotConfiguredError);

  const gateway = createDefaultCloudAiGateway({});
  assert.equal(gateway.isPrimaryConfigured(), false);
  await assert.rejects(
    () =>
      gateway.complete({
        model: 'gemini-helium',
        prompt: 'hello',
        systemInstruction: 'test',
      }),
    ProviderNotConfiguredError,
  );
  await assert.rejects(
    () =>
      gateway.complete({
        model: 'unknown-model',
        prompt: 'hello',
        systemInstruction: 'test',
      }),
    /not registered/,
  );
});

test('MemoryIsolationService enforces strict backend isolation across all five scopes', async () => {
  const service = new MemoryIsolationService(new InMemoryScopedMemoryRepository());

  const projARecord = await service.create(
    { scope: 'project', scopeOwnerId: 'proj-a', title: 'Alpha Note', content: 'Private to Alpha' },
    { operatorId: 'op', projectId: 'proj-a' },
  );
  assert.equal(projARecord.scopeOwnerId, 'proj-a');

  // Cross-project read is blocked
  await assert.rejects(
    () => service.list('project', 'proj-a', { operatorId: 'op', projectId: 'proj-b' }),
    (err: unknown) => err instanceof MemoryIsolationError && err.code === 'MEMORY_SCOPE_DENIED',
  );

  // Cross-project delete is blocked
  await assert.rejects(
    () => service.remove(projARecord.id, { operatorId: 'op', projectId: 'proj-b' }),
    (err: unknown) => err instanceof MemoryIsolationError && err.code === 'MEMORY_SCOPE_DENIED',
  );

  // Restricted allowedProjectIds check blocks unauthorized project access
  await assert.rejects(
    () =>
      service.list('project', 'proj-a', {
        operatorId: 'agent',
        allowedProjectIds: ['proj-other'],
      }),
    (err: unknown) => err instanceof MemoryIsolationError && err.status === 403,
  );

  // Agent, application (APK), and session isolation
  await service.create(
    { scope: 'agent', scopeOwnerId: 'agent-1', title: 'Agent Note', content: 'Private to agent-1' },
    { operatorId: 'op', agentId: 'agent-1' },
  );
  await assert.rejects(
    () => service.list('agent', 'agent-1', { operatorId: 'op', agentId: 'agent-2' }),
    MemoryIsolationError,
  );

  await service.create(
    { scope: 'application', scopeOwnerId: 'apk-1', title: 'APK Note', content: 'SHA digest note' },
    { operatorId: 'op', applicationId: 'apk-1' },
  );
  await assert.rejects(
    () => service.list('application', 'apk-1', { operatorId: 'op', applicationId: 'apk-2' }),
    MemoryIsolationError,
  );

  await service.create(
    { scope: 'session', scopeOwnerId: 'sess-1', title: 'Session Note', content: 'Transient context' },
    { operatorId: 'op', sessionId: 'sess-1' },
  );
  await assert.rejects(
    () => service.list('session', 'sess-1', { operatorId: 'op', sessionId: 'sess-2' }),
    MemoryIsolationError,
  );

  // Authorized read succeeds
  const listA = await service.list('project', 'proj-a', { operatorId: 'op', projectId: 'proj-a' });
  assert.equal(listA.length, 1);
  assert.equal(listA[0].title, 'Alpha Note');
});

test('evaluateDelegationPolicy enforces project permissions, MCP tool policies, and live mode separation', () => {
  const deniedLive = evaluateDelegationPolicy({
    executionMode: 'native-autonomous',
    targetProjectId: 'proj-a',
    agentProjectAccessMode: 'All',
    agentAllowedProjectIds: [],
    requestedMcpTools: [],
    mcpToolPolicies: {},
    requireApprovalForDelegation: false,
    enforceProjectPermissions: true,
    isLiveOrchestratorAvailable: false,
  });
  assert.equal(deniedLive.allowed, false);
  assert.equal(deniedLive.code, 'LIVE_MODE_UNAVAILABLE');

  const deniedProject = evaluateDelegationPolicy({
    executionMode: 'demo-simulated',
    targetProjectId: 'proj-secret',
    agentProjectAccessMode: 'Restricted',
    agentAllowedProjectIds: ['proj-public'],
    requestedMcpTools: [],
    mcpToolPolicies: {},
    requireApprovalForDelegation: false,
    enforceProjectPermissions: true,
    isLiveOrchestratorAvailable: false,
  });
  assert.equal(deniedProject.allowed, false);
  assert.equal(deniedProject.code, 'PROJECT_ACCESS_DENIED');

  const deniedTool = evaluateDelegationPolicy({
    executionMode: 'demo-simulated',
    targetProjectId: 'proj-public',
    agentProjectAccessMode: 'Restricted',
    agentAllowedProjectIds: ['proj-public'],
    requestedMcpTools: ['mcp-frida:attach_script'],
    mcpToolPolicies: { 'mcp-frida:attach_script': 'Deny' },
    requireApprovalForDelegation: false,
    enforceProjectPermissions: true,
    isLiveOrchestratorAvailable: false,
  });
  assert.equal(deniedTool.allowed, false);
  assert.equal(deniedTool.code, 'MCP_TOOL_DENIED');

  const askTool = evaluateDelegationPolicy({
    executionMode: 'demo-simulated',
    targetProjectId: 'proj-public',
    agentProjectAccessMode: 'All',
    agentAllowedProjectIds: [],
    requestedMcpTools: ['mcp-adb:shell'],
    mcpToolPolicies: { 'mcp-adb:shell': 'Ask' },
    requireApprovalForDelegation: false,
    enforceProjectPermissions: true,
    isLiveOrchestratorAvailable: false,
  });
  assert.equal(askTool.allowed, true);
  assert.equal(askTool.requiresApproval, true);
});

test('Express HTTP endpoints enforce auth, origin checks, payload size, rate limit, and memory isolation', async () => {
  const token = 'test-phantom-token-123456';
  const stubAdapter: CloudProviderAdapter = {
    id: 'google-gemini',
    label: 'Stub Gemini',
    isConfigured: () => true,
    async generateText(input) {
      return {
        reply: `ok:${input.model}`,
        model: input.model,
        providerId: 'google-gemini',
        latencyMs: 5,
        timestamp: new Date().toISOString(),
      };
    },
  };
  const { app } = createPhantomApp({
    env: { PHANTOM_HOST: '127.0.0.1', PHANTOM_API_TOKEN: token },
    aiGateway: new CloudAiGatewayService([stubAdapter]),
    assistantRateLimitMax: 2,
    apiRateLimitMax: 50,
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Public status leaks no token/secret and sets security headers
    const statusRes = await fetch(`${baseUrl}/api/status`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(statusRes.headers.get('cache-control'), 'no-store');
    const statusText = await statusRes.text();
    assert.equal(statusText.includes(token), false);
    const statusJson = JSON.parse(statusText) as { authRequired: boolean; hostBinding: string };
    assert.equal(statusJson.authRequired, true);
    assert.equal(statusJson.hostBinding, 'loopback-only');

    // Unauthenticated assistant request blocked with 401
    const unauthRes = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hi', model: 'gemini-helium' }),
    });
    assert.equal(unauthRes.status, 401);

    // Cross-origin request rejected with 403
    const crossOriginRes = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ message: 'hi', model: 'gemini-helium' }),
    });
    assert.equal(crossOriginRes.status, 403);

    // Oversized JSON payload rejected with 413
    const bigRes = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message: 'x'.repeat(110_000), model: 'gemini-helium' }),
    });
    assert.equal(bigRes.status, 413);

    // Unsupported model rejected with 400
    const badModelRes = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message: 'hello', model: 'local-gguf' }),
    });
    assert.equal(badModelRes.status, 400);

    // Authorized memory write and cross-project read denial
    const createMemRes = await fetch(`${baseUrl}/api/memory`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Phantom-Project-Id': 'proj-alpha',
      },
      body: JSON.stringify({
        scope: 'project',
        scopeOwnerId: 'proj-alpha',
        title: 'Boundary Check',
        content: 'Stored safely.',
      }),
    });
    assert.equal(createMemRes.status, 201);

    const denyCrossMem = await fetch(`${baseUrl}/api/memory?scope=project&ownerId=proj-alpha`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'X-Phantom-Project-Id': 'proj-beta',
      },
    });
    assert.equal(denyCrossMem.status, 403);

    // Rate limiting on /api/assistant (max 2 requests)
    const ok1 = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: 'one', model: 'gemini-helium' }),
    });
    assert.equal(ok1.status, 200);
    // badModelRes above already counted as request #1 against the assistant limiter, so next should be 429
    const limited = await fetch(`${baseUrl}/api/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: 'two', model: 'gemini-helium' }),
    });
    assert.equal(limited.status, 429);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
