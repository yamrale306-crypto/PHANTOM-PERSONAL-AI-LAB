/**
 * Service interface contracts for future Fedora-native Tauri 2 integration.
 *
 * In the browser preview runtime, native Linux/Android bridges report honest
 * `disconnected` statuses. When migrating to Tauri 2, implement each interface
 * via Rust `invoke()` commands without modifying React view components.
 */

export type BridgeConnectionState = 'connected' | 'disconnected' | 'not-configured' | 'error';

export interface BridgeHealth {
  id: string;
  name: string;
  state: BridgeConnectionState;
  binaryHint: string;
  detail: string;
}

export interface AdbDeviceDescriptor {
  serial: string;
  model: string;
  androidVersion: string;
  transport: 'usb' | 'wifi';
  authorized: boolean;
}

export interface AdbBridge {
  listDevices(): Promise<AdbDeviceDescriptor[]>;
  getLogcatSnapshot(serial: string, lines: number): Promise<string[]>;
  executeShell(serial: string, command: string): Promise<{ stdout: string; stderr: string; exitCode: number }>;
}

export interface ScrcpyBridge {
  startStream(serial: string, options: { maxSize: number; maxFps: number; bitRateMbps: number }): Promise<{ sessionId: string }>;
  stopStream(sessionId: string): Promise<void>;
}

export interface AppiumBridge {
  getServerStatus(): Promise<BridgeHealth>;
  runSuite(suitePath: string, deviceSerial: string): Promise<{ runId: string }>;
}

export interface JadxBridge {
  decompileApk(apkPath: string, outputDir: string): Promise<{ classesCount: number; outputDir: string }>;
  readSourceFile(outputDir: string, classPath: string): Promise<string>;
}

export interface ApktoolBridge {
  decodeResources(apkPath: string, outputDir: string): Promise<{ manifestPath: string }>;
  extractMetadata(apkPath: string): Promise<{ packageName: string; versionName: string; minSdk: number; targetSdk: number }>;
}

export interface MobSfBridge {
  submitStaticScan(apkPath: string): Promise<{ scanHash: string }>;
  fetchReport(scanHash: string): Promise<{ findingsCount: number; summary: string }>;
}

export interface FridaBridge {
  listProcesses(serial: string): Promise<Array<{ pid: number; name: string }>>;
  attachScript(serial: string, pid: number, scriptSource: string): Promise<{ sessionId: string }>;
  detach(sessionId: string): Promise<void>;
}

export interface McpRegistry {
  discoverServers(): Promise<Array<{ id: string; endpoint: string; transport: 'stdio' | 'sse'; state: BridgeConnectionState }>>;
  invokeTool(serverId: string, toolName: string, args: Record<string, unknown>): Promise<unknown>;
}

export interface CloudAiStatusResponse {
  cloudAiConfigured: boolean;
  provider: string;
  defaultModel: string;
  runtimeMode: string;
  hostBridge: string;
  nativeBridges: Record<string, BridgeConnectionState>;
  checkedAt: string;
}

export interface AssistantRequestPayload {
  message: string;
  model: string;
  agentName?: string;
  projectContext?: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AssistantResponsePayload {
  reply: string;
  model: string;
  latencyMs: number;
  timestamp: string;
}

export interface CloudAiGateway {
  fetchStatus(): Promise<CloudAiStatusResponse>;
  sendAssistantMessage(payload: AssistantRequestPayload): Promise<AssistantResponsePayload>;
}

export interface SpecialistSuggestion {
  agentId: string;
  agentName: string;
  confidence: 'High' | 'Medium' | 'Low';
  rationale: string;
  matchedKeywords: string[];
}

export interface DelegationDispatchRequest {
  delegationId: string;
  title: string;
  objective: string;
  targetAgentId: string;
  targetAgentName: string;
  model: string;
  projectName: string;
  permissionScope: string;
  skills: string[];
  mcpTools: string[];
}

export interface DelegationDispatchResult {
  executionMode: 'demo-simulated' | 'tauri-ipc' | 'cloud-gateway';
  adapterLabel: string;
  outcome: 'Simulated' | 'Queued';
  duration: string;
  summary: string;
  traceSteps: string[];
  dispatchedAt: string;
}

export interface AgentOrchestratorAdapter {
  readonly mode: 'demo-sandbox' | 'tauri-ipc' | 'cloud-gateway';
  readonly label: string;
  readonly isLiveAi: boolean;
  suggestSpecialist(
    objective: string,
    candidates: Array<{
      id: string;
      name: string;
      role: string;
      specialty: string;
      status: 'Active' | 'Idle' | 'Disabled';
      skillNames: string[];
    }>,
  ): SpecialistSuggestion | null;
  dispatchDelegation(request: DelegationDispatchRequest): Promise<DelegationDispatchResult>;
  cancelDelegation(delegationId: string): Promise<{ cancelled: boolean; note: string }>;
}

export interface PhantomRuntime {
  host: 'browser-sandbox' | 'tauri-fedora';
  cloudAi: CloudAiGateway;
  orchestrator: AgentOrchestratorAdapter;
  bridges: BridgeHealth[];
}
