import type {
  AgentRoleRouting,
  AssistantRequestPayload,
  AssistantResponsePayload,
  BridgeHealth,
  CloudAiStatusResponse,
  NvidiaModelDescriptor,
  NvidiaTestConnectionResult,
  PhantomRuntime,
} from './contracts';
import { demoAgentOrchestratorAdapter } from './agentOrchestrator';

// Kept strictly in JS memory (never written to localStorage or sessionStorage).
let inMemoryApiToken: string | null = null;

export function setRuntimeApiToken(token: string | null): void {
  const trimmed = token?.trim() ?? '';
  inMemoryApiToken = trimmed.length > 0 ? trimmed : null;
}

export function hasRuntimeApiToken(): boolean {
  return inMemoryApiToken !== null;
}

export class CloudGatewayError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code = 'GATEWAY_ERROR') {
    super(message);
    this.name = 'CloudGatewayError';
    this.status = status;
    this.code = code;
  }
}

const DEFAULT_NATIVE_BRIDGES: BridgeHealth[] = [
  {
    id: 'adb',
    name: 'ADB',
    state: 'disconnected',
    binaryHint: '/usr/bin/adb',
    detail: 'Android Debug Bridge requires Fedora native Tauri host.',
  },
  {
    id: 'scrcpy',
    name: 'scrcpy',
    state: 'disconnected',
    binaryHint: '/usr/bin/scrcpy',
    detail: 'Screen mirroring bridge unavailable in browser preview.',
  },
  {
    id: 'appium',
    name: 'Appium',
    state: 'not-configured',
    binaryHint: 'http://127.0.0.1:4723',
    detail: 'Local WebDriver server not attached.',
  },
  {
    id: 'jadx',
    name: 'JADX',
    state: 'disconnected',
    binaryHint: '/opt/jadx/bin/jadx',
    detail: 'DEX-to-Java decompiler requires local binary access.',
  },
  {
    id: 'apktool',
    name: 'Apktool',
    state: 'disconnected',
    binaryHint: '/usr/local/bin/apktool',
    detail: 'Resource decoder requires local JVM runtime.',
  },
  {
    id: 'mobsf',
    name: 'MobSF',
    state: 'not-configured',
    binaryHint: 'http://127.0.0.1:8000',
    detail: 'Static analysis scanner endpoint not configured.',
  },
  {
    id: 'frida',
    name: 'Frida',
    state: 'disconnected',
    binaryHint: 'frida-server (device)',
    detail: 'Dynamic instrumentation requires paired Android target.',
  },
  {
    id: 'mcp',
    name: 'MCP Host',
    state: 'disconnected',
    binaryHint: 'stdio / SSE',
    detail: 'No local Model Context Protocol host attached.',
  },
];

function buildAuthHeaders(base: Record<string, string> = {}): Record<string, string> {
  if (!inMemoryApiToken) return base;
  return {
    ...base,
    Authorization: `Bearer ${inMemoryApiToken}`,
  };
}

async function fetchStatus(): Promise<CloudAiStatusResponse> {
  const response = await fetch('/api/status');
  if (!response.ok) {
    throw new CloudGatewayError(
      `Status endpoint returned HTTP ${response.status}`,
      response.status,
      'STATUS_ERROR',
    );
  }
  return (await response.json()) as CloudAiStatusResponse;
}

async function sendAssistantMessage(
  payload: AssistantRequestPayload,
): Promise<AssistantResponsePayload> {
  const response = await fetch('/api/assistant', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as {
    reply?: string;
    model?: string;
    providerId?: string;
    latencyMs?: number;
    timestamp?: string;
    error?: string;
    code?: string;
  };

  if (!response.ok || !data.reply) {
    throw new CloudGatewayError(
      data.error || `Request failed with HTTP ${response.status}.`,
      response.status,
      data.code || 'UPSTREAM_ERROR',
    );
  }

  return {
    reply: data.reply,
    model: data.model ?? payload.model,
    providerId: data.providerId,
    latencyMs: data.latencyMs ?? 0,
    timestamp: data.timestamp ?? new Date().toISOString(),
  };
}

async function nvidiaTestConnection(
  model?: string,
): Promise<NvidiaTestConnectionResult> {
  const response = await fetch('/api/nvidia/test-connection', {
    method: 'POST',
    headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ model }),
  });
  const data = await response.json().catch(() => ({})) as NvidiaTestConnectionResult;
  if (!response.ok) {
    throw new CloudGatewayError(
      data.error || `NVIDIA connection test failed with HTTP ${response.status}`,
      response.status,
      data.code || 'NVIDIA_TEST_ERROR',
    );
  }
  return data;
}

async function nvidiaFetchModels(): Promise<{
  provider: string;
  primaryModel: string;
  models: NvidiaModelDescriptor[];
}> {
  const response = await fetch('/api/nvidia/models', {
    headers: buildAuthHeaders(),
  });
  if (!response.ok) {
    throw new CloudGatewayError(
      `NVIDIA models endpoint returned HTTP ${response.status}`,
      response.status,
      'NVIDIA_MODELS_ERROR',
    );
  }
  return (await response.json()) as { provider: string; primaryModel: string; models: NvidiaModelDescriptor[] };
}

async function nvidiaFetchAgentRouting(): Promise<{ routing: AgentRoleRouting[] }> {
  const response = await fetch('/api/nvidia/agent-routing', {
    headers: buildAuthHeaders(),
  });
  if (!response.ok) {
    throw new CloudGatewayError(
      `NVIDIA agent routing endpoint returned HTTP ${response.status}`,
      response.status,
      'NVIDIA_ROUTING_ERROR',
    );
  }
  return (await response.json()) as { routing: AgentRoleRouting[] };
}

export const browserPhantomRuntime: PhantomRuntime = {
  host: 'browser-sandbox',
  cloudAi: {
    fetchStatus,
    sendAssistantMessage,
    testConnection: nvidiaTestConnection,
    fetchModels: nvidiaFetchModels,
    fetchAgentRouting: nvidiaFetchAgentRouting,
  },
  orchestrator: demoAgentOrchestratorAdapter,
  bridges: DEFAULT_NATIVE_BRIDGES,
};

/**
 * Tauri-native runtime adapter. Only active when Phantom runs inside the
 * Fedora-native Tauri 2 desktop shell. Routes cloud AI and native tool
 * operations through typed Rust commands via `invoke()`.
 *
 * Browser preview never uses this — `isTauriAvailable()` guards selection.
 */
export async function buildTauriRuntime(): Promise<PhantomRuntime> {
  const {
    getHostStatus,
    getHostCapabilities,
    getNativeRuntimeInfo,
    getApplicationVersion,
    getToolHealth,
    getAdbDiscovery,
    adaptToolHealth,
    adaptAdbDevices,
    isTauriAvailable,
  } = await import('./nativeBridge');

  if (!isTauriAvailable()) {
    throw new Error('Tauri native host is not available in this context.');
  }

  const [status, capabilities, runtimeInfo, appVersion] = await Promise.all([
    getHostStatus(),
    getHostCapabilities(),
    getNativeRuntimeInfo(),
    getApplicationVersion(),
  ]);

  const bridges: BridgeHealth[] = adaptToolHealth(status.tools);

  return {
    host: 'tauri-fedora',
    cloudAi: {
      fetchStatus: async (): Promise<CloudAiStatusResponse> => {
        const response = await fetch('/api/status');
        if (!response.ok) {
          throw new CloudGatewayError(
            `Status endpoint returned HTTP ${response.status}`,
            response.status,
            'STATUS_ERROR',
          );
        }
        return (await response.json()) as CloudAiStatusResponse;
      },
      sendAssistantMessage,
      testConnection: nvidiaTestConnection,
      fetchModels: nvidiaFetchModels,
      fetchAgentRouting: nvidiaFetchAgentRouting,
    },
    orchestrator: demoAgentOrchestratorAdapter,
    bridges,
  };
}

/**
 * getPhantomRuntime — select the correct runtime using the official Tauri v2 API.
 *
 * When running inside the Tauri desktop shell (window.__TAURI__ present),
 * build the Tauri-native runtime backed by Rust commands. Otherwise fall back
 * to the honest browser-sandbox runtime whose native bridges report
 * disconnected status. Native operations are never exposed to ordinary
 * browser execution.
 */
export async function getPhantomRuntime(): Promise<PhantomRuntime> {
  const { isTauriAvailable } = await import('./nativeBridge');
  if (isTauriAvailable()) {
    try {
      return await buildTauriRuntime();
    } catch {
      // Fall back honestly to browser sandbox if Tauri init fails.
      return browserPhantomRuntime;
    }
  }
  return browserPhantomRuntime;
}
