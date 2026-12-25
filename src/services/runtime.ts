import type {
  AssistantRequestPayload,
  AssistantResponsePayload,
  BridgeHealth,
  CloudAiStatusResponse,
  PhantomRuntime,
} from './contracts';
import { demoAgentOrchestratorAdapter } from './agentOrchestrator';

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

async function fetchStatus(): Promise<CloudAiStatusResponse> {
  const response = await fetch('/api/status');
  if (!response.ok) {
    throw new Error(`Status endpoint returned HTTP ${response.status}`);
  }
  return (await response.json()) as CloudAiStatusResponse;
}

async function sendAssistantMessage(
  payload: AssistantRequestPayload,
): Promise<AssistantResponsePayload> {
  const response = await fetch('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as {
    reply?: string;
    model?: string;
    latencyMs?: number;
    timestamp?: string;
    error?: string;
  };

  if (!response.ok || !data.reply) {
    throw new Error(data.error || `Request failed with HTTP ${response.status}.`);
  }

  return {
    reply: data.reply,
    model: data.model ?? payload.model,
    latencyMs: data.latencyMs ?? 0,
    timestamp: data.timestamp ?? new Date().toISOString(),
  };
}

export const browserPhantomRuntime: PhantomRuntime = {
  host: 'browser-sandbox',
  cloudAi: {
    fetchStatus,
    sendAssistantMessage,
  },
  orchestrator: demoAgentOrchestratorAdapter,
  bridges: DEFAULT_NATIVE_BRIDGES,
};
