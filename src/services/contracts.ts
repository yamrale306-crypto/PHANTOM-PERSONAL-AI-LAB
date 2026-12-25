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
  id: 'nvidia';
  label: string;
  configured: boolean;
  liveImplemented: boolean;
}

export interface CloudModelAvailability {
  id: string;
  providerId: string;
  providerLabel: string;
  displayName: string;
  inputModalities: string[];
  outputModalities: string[];
  contextWindow?: number;
  capabilities: string[];
  availability: 'available' | 'planned' | 'deprecated';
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
  provider: string;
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
  providerId: string;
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

export interface NvidiaTestConnectionResult {
  success: boolean;
  model?: string;
  providerId?: string;
  latencyMs?: number;
  timestamp?: string;
  usage?: unknown;
  reply?: string;
  error?: string;
  code?: string;
}

export interface AgentRoleRouting {
  role: string;
  model: string;
}

/* ------------------------------------------------------------------ */
/* Tool-calling contracts                                             */
/* ------------------------------------------------------------------ */

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  requiredPermission: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  requiresApproval: boolean;
  handler: string;
}

export interface ToolExecutionRequest {
  toolName: string;
  arguments: Record<string, unknown>;
  projectId: string;
  deviceSerial?: string;
  operatorId: string;
  correlationId?: string;
}

export interface ToolExecutionResult {
  toolName: string;
  arguments: Record<string, unknown>;
  success: boolean;
  output: Record<string, unknown>;
  error?: string;
  latencyMs: number;
  timestamp: string;
  correlationId: string;
}

export interface ToolPermissionDecision {
  allowed: boolean;
  requiresApproval: boolean;
  code: 'ALLOWED' | 'APPROVAL_REQUIRED' | 'PERMISSION_DENIED' | 'TOOL_UNKNOWN';
  reason: string;
}

export interface ToolInvokeOutcome {
  decision: ToolPermissionDecision;
  validation?: { valid: boolean; errors: string[] };
  result?: ToolExecutionResult;
  approvalRequired: boolean;
}

export interface ToolApprovalRequest {
  id: string;
  toolName: string;
  arguments: Record<string, unknown>;
  projectId: string;
  deviceSerial?: string;
  operatorId: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
}

export interface ToolExecutionEvidence {
  id: string;
  projectId: string;
  toolName: string;
  arguments: Record<string, unknown>;
  result: ToolExecutionResult;
  correlationId: string;
  storedAt: string;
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
  testConnection(model?: string): Promise<NvidiaTestConnectionResult>;
  fetchModels(): Promise<{ provider: string; primaryModel: string; models: NvidiaModelDescriptor[] }>;
  fetchAgentRouting(): Promise<{ routing: AgentRoleRouting[] }>;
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
