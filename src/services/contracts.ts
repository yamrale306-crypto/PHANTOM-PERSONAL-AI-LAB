/**
 * Service interface contracts for future Fedora-native Tauri 2 integration.
 *
 * In the browser preview runtime, native Linux/Android bridges report honest
 * `disconnected` statuses. When migrating to Tauri 2, implement each interface
 * via Rust `invoke()` commands without modifying React view components.
 */

export type BridgeConnectionState = 'connected' | 'disconnected' | 'not-configured' | 'error';

export type ExecutionMode = 'demo-simulated' | 'cloud-assisted' | 'native-autonomous';

/**
 * Explicit permission & target scope context attached to privileged native operations
 * when migrating to Fedora-native Tauri 2 execution.
 */
export interface OperationScopeContext {
  projectId: string;
  targetIdentifier: string;
  authorizedScopeRuleId?: string;
  approvalId?: string;
  requestedByAgentId?: string;
}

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
  getLogcatSnapshot(serial: string, lines: number, scopeContext?: OperationScopeContext): Promise<string[]>;
  executeShell(
    serial: string,
    command: string,
    scopeContext?: OperationScopeContext,
  ): Promise<{ stdout: string; stderr: string; exitCode: number }>;
}

export interface ScrcpyBridge {
  startStream(
    serial: string,
    options: { maxSize: number; maxFps: number; bitRateMbps: number },
    scopeContext?: OperationScopeContext,
  ): Promise<{ sessionId: string }>;
  stopStream(sessionId: string): Promise<void>;
}

export interface AppiumBridge {
  getServerStatus(): Promise<BridgeHealth>;
  runSuite(
    suitePath: string,
    deviceSerial: string,
    scopeContext?: OperationScopeContext,
  ): Promise<{ runId: string }>;
}

export interface JadxBridge {
  decompileApk(
    apkPath: string,
    outputDir: string,
    scopeContext?: OperationScopeContext,
  ): Promise<{ classesCount: number; outputDir: string }>;
  readSourceFile(outputDir: string, classPath: string): Promise<string>;
}

export interface ApktoolBridge {
  decodeResources(
    apkPath: string,
    outputDir: string,
    scopeContext?: OperationScopeContext,
  ): Promise<{ manifestPath: string }>;
  extractMetadata(apkPath: string): Promise<{ packageName: string; versionName: string; minSdk: number; targetSdk: number }>;
}

export interface MobSfBridge {
  submitStaticScan(
    apkPath: string,
    scopeContext?: OperationScopeContext,
  ): Promise<{ scanHash: string }>;
  fetchReport(scanHash: string): Promise<{ findingsCount: number; summary: string }>;
}

export interface FridaBridge {
  listProcesses(serial: string, scopeContext?: OperationScopeContext): Promise<Array<{ pid: number; name: string }>>;
  attachScript(
    serial: string,
    pid: number,
    scriptSource: string,
    scopeContext?: OperationScopeContext,
  ): Promise<{ sessionId: string }>;
  detach(sessionId: string): Promise<void>;
}

export interface McpRegistry {
  discoverServers(): Promise<Array<{ id: string; endpoint: string; transport: 'stdio' | 'sse'; state: BridgeConnectionState }>>;
  invokeTool(
    serverId: string,
    toolName: string,
    args: Record<string, unknown>,
    scopeContext?: OperationScopeContext,
  ): Promise<unknown>;
}

export interface CloudProviderSummary {
  id: 'google-gemini' | 'openai-compatible' | 'anthropic-compatible';
  label: string;
  configured: boolean;
  liveImplemented: boolean;
}

export interface CloudModelAvailability {
  id: string;
  providerId: string;
  providerLabel: string;
  displayName: string;
  capabilities: string[];
  adapterStatus: 'live' | 'not-configured' | 'planned';
  configured: boolean;
}

export interface CloudAiStatusResponse {
  cloudAiConfigured: boolean;
  provider: string;
  defaultModel: string;
  runtimeMode: string;
  hostBridge: string;
  hostBinding?: 'loopback-only' | 'configured-host';
  authMode?: 'token-required' | 'loopback-local' | 'hosted-preview-open' | 'blocked-unconfigured';
  authRequired?: boolean;
  supportedProviders?: CloudProviderSummary[];
  availableModels?: CloudModelAvailability[];
  memoryIsolation?: {
    scopes: string[];
    engine: string;
    backendEnforced: boolean;
    targetEngine: string;
  };
  nativeBridges: Record<string, BridgeConnectionState>;
  checkedAt: string;
}

export interface AssistantRequestPayload {
  message: string;
  model: string;
  agentName?: string;
  agentId?: string;
  projectId?: string;
  projectContext?: string;
  systemInstruction?: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface AssistantResponsePayload {
  reply: string;
  model: string;
  providerId?: string;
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

export interface ExecutionEvidenceArtifact {
  kind: 'command-output' | 'hash-digest' | 'policy-check' | 'provider-response' | 'manual-note';
  label: string;
  sha256?: string;
  recordedAt: string;
  origin: 'simulated-demo' | 'cloud-api' | 'native-host';
}

export interface DelegationDispatchRequest {
  delegationId: string;
  title: string;
  objective: string;
  targetAgentId: string;
  targetAgentName: string;
  model: string;
  projectName: string;
  projectId?: string;
  permissionScope: string;
  skills: string[];
  mcpTools: string[];
  requestedMode?: ExecutionMode;
  signal?: AbortSignal;
}

export interface DelegationDispatchResult {
  executionMode: 'demo-simulated' | 'tauri-ipc' | 'cloud-gateway';
  adapterLabel: string;
  outcome: 'Simulated' | 'Queued';
  duration: string;
  summary: string;
  traceSteps: string[];
  evidence?: ExecutionEvidenceArtifact[];
  recoverable?: boolean;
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

export type IsolatedMemoryScope = 'global' | 'project' | 'agent' | 'application' | 'session';

export interface ActivityEventStreamContract {
  connect(projectId: string, onEvent: (event: unknown) => void): () => void;
}

export interface PhantomRuntime {
  host: 'browser-sandbox' | 'tauri-fedora';
  cloudAi: CloudAiGateway;
  orchestrator: AgentOrchestratorAdapter;
  bridges: BridgeHealth[];
}
