/**
 * Service interface contracts for future Fedora-native Tauri 2 integration.
 *
 * In the browser preview runtime, native Linux/Android bridges report honest
 * `disconnected` statuses. When migrating to Tauri 2, implement each interface
 * via Rust `invoke()` commands without modifying React view components.
 */

import type { WorkflowDefinition } from '../state/types';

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

/* ------------------------------------------------------------------ */
/* APK analysis contracts                                             */
/* ------------------------------------------------------------------ */

export interface ComponentEntry {
  name: string;
  exported: boolean | null;
  permission: string | null;
}

export interface ApkImportRequest {
  source_path: string;
  project_id?: string;
}

export interface ApkImportResponse {
  artifact_id: string;
  file_name: string;
  stored_path: string;
  sha256: string;
  sha1: string;
  size_bytes: number;
  imported_at: string;
  project_id: string | null;
}

export interface ApkValidateRequest {
  artifact_id: string;
}

export interface ApkValidateResponse {
  artifact_id: string;
  valid: boolean;
  zip_entries: number;
  has_manifest: boolean;
  has_dex: boolean;
  dex_count: number;
  suspicious_entries: string[];
  error: string | null;
}

export interface ApkMetadataResponse {
  artifact_id: string;
  package_name: string | null;
  version_name: string | null;
  version_code: number | null;
  min_sdk: number | null;
  target_sdk: number | null;
  application_label: string | null;
  permissions: string[];
  activities: ComponentEntry[];
  services: ComponentEntry[];
  receivers: ComponentEntry[];
  providers: ComponentEntry[];
  native_libraries: string[];
  debuggable: boolean;
  allow_backup: boolean;
  uses_cleartext_traffic: boolean;
  signing_info: string | null;
}

export interface ApkJadxDecompileRequest {
  artifact_id: string;
}

export interface ApkJadxDecompileResponse {
  artifact_id: string;
  job_id: string;
  status: string;
  output_dir: string;
  class_count: number;
  started_at: string;
}

export interface JadxFileEntry {
  path: string;
  language: string;
  size_bytes: number;
}

export interface ApkJadxListRequest {
  artifact_id: string;
  job_id: string;
}

export interface ApkJadxListResponse {
  artifact_id: string;
  job_id: string;
  files: JadxFileEntry[];
}

export interface ApkJadxReadRequest {
  artifact_id: string;
  job_id: string;
  file_path: string;
}

export interface ApkJadxReadResponse {
  artifact_id: string;
  job_id: string;
  file_path: string;
  content: string;
  truncated: boolean;
}

export interface ApkApktoolDecodeRequest {
  artifact_id: string;
}

export interface ApkApktoolDecodeResponse {
  artifact_id: string;
  job_id: string;
  status: string;
  output_dir: string;
  started_at: string;
}

export interface ApktoolFileEntry {
  path: string;
  size_bytes: number;
}

export interface ApkApktoolListRequest {
  artifact_id: string;
  job_id: string;
}

export interface ApkApktoolListResponse {
  artifact_id: string;
  job_id: string;
  files: ApktoolFileEntry[];
}

export interface ApkCompareRequest {
  base_artifact_id: string;
  target_artifact_id: string;
}

export interface ApkCompareResponse {
  base_artifact_id: string;
  target_artifact_id: string;
  sha256_base: string;
  sha256_target: string;
  package_name_changed: boolean;
  package_name_base: string | null;
  package_name_target: string | null;
  version_changed: boolean;
  version_base: string | null;
  version_target: string | null;
  min_sdk_changed: boolean;
  min_sdk_base: number | null;
  min_sdk_target: number | null;
  target_sdk_changed: boolean;
  target_sdk_base: number | null;
  target_sdk_target: number | null;
  added_permissions: string[];
  removed_permissions: string[];
  added_activities: string[];
  removed_activities: string[];
  added_native_libs: string[];
  removed_native_libs: string[];
  debuggable_changed: boolean;
  allow_backup_changed: boolean;
  cleartext_changed: boolean;
  dex_count_changed: boolean;
  dex_count_base: number;
  dex_count_target: number;
}

export interface ApkJobRecord {
  job_id: string;
  artifact_id: string;
  job_type: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  output_dir: string | null;
  error: string | null;
  tool_version: string | null;
}

export interface ApkAnalysisGateway {
  importApk(request: ApkImportRequest): Promise<ApkImportResponse>;
  validateApk(request: ApkValidateRequest): Promise<ApkValidateResponse>;
  extractMetadata(request: ApkValidateRequest): Promise<ApkMetadataResponse>;
  jadxDecompile(request: ApkJadxDecompileRequest): Promise<ApkJadxDecompileResponse>;
  jadxList(request: ApkJadxListRequest): Promise<ApkJadxListResponse>;
  jadxRead(request: ApkJadxReadRequest): Promise<ApkJadxReadResponse>;
  apktoolDecode(request: ApkApktoolDecodeRequest): Promise<ApkApktoolDecodeResponse>;
  apktoolList(request: ApkApktoolListRequest): Promise<ApkApktoolListResponse>;
  compareApks(request: ApkCompareRequest): Promise<ApkCompareResponse>;
  listJobs(artifactId?: string): Promise<ApkJobRecord[]>;
}

/* ------------------------------------------------------------------ */
/* Automation engine contracts                                        */
/* ------------------------------------------------------------------ */

export interface AutomationExecuteRequest {
  workflow_id: string;
  device_serial?: string;
  project_id: string;
  variables?: Record<string, string>;
  // Inline workflow definition executed by the native Tauri host.
  definition?: WorkflowDefinition | null;
}

export interface AutomationExecuteResponse {
  execution_id: string;
  status: string;
  started_at: string;
}

export interface AutomationCancelRequest {
  execution_id: string;
}

export interface AutomationCancelResponse {
  execution_id: string;
  cancelled: boolean;
}

export interface AutomationListExecutionsRequest {
  project_id?: string;
  workflow_id?: string;
}

export interface AutomationListExecutionsResponse {
  executions: AutomationExecutionSummary[];
}

export interface AutomationExecutionSummary {
  execution_id: string;
  workflow_id: string;
  device_serial: string | null;
  project_id: string;
  status: string;
  started_at: string;
  finished_at: string | null;
}

export interface AutomationGetExecutionRequest {
  execution_id: string;
}

export interface AutomationGetExecutionResponse {
  execution: AutomationExecutionDetail;
  steps: AutomationStepDetail[];
}

export interface AutomationExecutionDetail {
  execution_id: string;
  workflow_id: string;
  device_serial: string | null;
  project_id: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  error: string | null;
}

export interface AutomationStepDetail {
  step_id: string;
  step_index: number;
  node_id: string;
  node_label: string;
  node_kind: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  tool_name: string | null;
  tool_output: string | null;
  tool_error: string | null;
}

export interface AutomationApprovalRequest {
  execution_id?: string;
  workflow_id?: string;
  node_id?: string;
  tool_name?: string;
  reason: string;
}

export interface AutomationApprovalDecision {
  approval_id: string;
  decision: string; // "approved" | "rejected" | "pending"
  decided_by: string;
}

export interface AutomationListApprovalsRequest {
  execution_id?: string;
  workflow_id?: string;
  decision?: string;
}

export interface AutomationListApprovalsResponse {
  approvals: AutomationApprovalRecord[];
}

export interface AutomationApprovalRecord {
  approval_id: string;
  execution_id: string | null;
  workflow_id: string | null;
  node_id: string | null;
  tool_name: string | null;
  decision: string;
  requested_at: string;
  decided_at: string | null;
  decided_by: string | null;
  reason: string;
}

export interface AutomationGateway {
  executeWorkflow(request: AutomationExecuteRequest): Promise<AutomationExecuteResponse>;
  cancelExecution(request: AutomationCancelRequest): Promise<AutomationCancelResponse>;
  listExecutions(request?: AutomationListExecutionsRequest): Promise<AutomationListExecutionsResponse>;
  getExecution(request: AutomationGetExecutionRequest): Promise<AutomationGetExecutionResponse>;
}

/* ------------------------------------------------------------------ */
/* Frida readiness contracts                                          */
/* ------------------------------------------------------------------ */

export interface FridaReadinessRequest {
  serial: string;
}

export interface FridaReadinessResponse {
  serial: string;
  frida_client_version: string | null;
  device_abi: string | null;
  android_version: string | null;
  android_sdk: number | null;
  adb_authorized: boolean;
  frida_server_likely_compatible: boolean;
  readiness_notes: string[];
  recommended_action: string;
}
