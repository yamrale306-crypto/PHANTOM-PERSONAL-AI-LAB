export type NavId =
  | 'home'
  | 'assistant'
  | 'agent-teams'
  | 'projects'
  | 'workbench'
  | 'apk-studio'
  | 'device-lab'
  | 'automation-studio'
  | 'security-centre'
  | 'mcp-tools'
  | 'skills-library'
  | 'memory-centre'
  | 'model-gateway'
  | 'reports-logs'
  | 'settings';

export type ProjectCategory =
  | 'AI Engineering'
  | 'Reverse Engineering'
  | 'Automation'
  | 'Cybersecurity';

export type ProjectStatus = 'Active' | 'Paused' | 'Archived';
export type TaskStatus = 'Todo' | 'In Progress' | 'Done';

export interface ProjectTask {
  id: string;
  title: string;
  status: TaskStatus;
  assigneeAgentId: string;
  priority: 'High' | 'Medium' | 'Low';
}

export interface ProjectHistoryEntry {
  id: string;
  timestamp: string;
  summary: string;
  actor: string;
}

export interface Project {
  id: string;
  name: string;
  category: ProjectCategory;
  targetPlatform: string;
  status: ProjectStatus;
  description: string;
  updatedAt: string;
  tasks: ProjectTask[];
  history: ProjectHistoryEntry[];
  isDemo: boolean;
}

export type AgentPermissionScope = 'Read-only' | 'Workspace write' | 'Approval required';
export type AgentStatus = 'Active' | 'Idle' | 'Disabled';
export type ProjectAccessMode = 'All' | 'Restricted';

export interface AgentProfile {
  id: string;
  name: string;
  role: string;
  specialty: string;
  status: AgentStatus;
  model: string;
  permissionScope: AgentPermissionScope;
  systemPrompt: string;
  assignedSkillIds: string[];
  teamId?: string;
  projectAccessMode?: ProjectAccessMode;
  allowedProjectIds?: string[];
  assignedMcpServerIds?: string[];
  assignedMcpTools?: string[];
  tasksCompleted: number;
  lastAction: string;
  isDemo?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ChiefAgentConfig {
  id: string;
  name: string;
  title: string;
  status: 'Ready' | 'Paused';
  model: string;
  routingMode: 'Auto-recommend' | 'Manual-only';
  requireApprovalForDelegation: boolean;
  enforceProjectPermissions: boolean;
  maxConcurrentDelegations: number;
  systemPrompt: string;
  updatedAt: string;
}

export interface AgentTeam {
  id: string;
  name: string;
  description: string;
  leadAgentId: string;
  memberAgentIds: string[];
  defaultScope: AgentPermissionScope;
  allowedProjectIds: string[];
  createdAt: string;
  isDemo?: boolean;
}

export type DelegationStatus = 'Queued' | 'Simulated' | 'Completed' | 'Blocked' | 'Cancelled';

export interface AgentDelegation {
  id: string;
  title: string;
  objective: string;
  requestedBy: string;
  targetAgentId: string;
  teamId?: string;
  projectId: string;
  linkedTaskId?: string;
  priority: 'High' | 'Medium' | 'Low';
  status: DelegationStatus;
  executionMode: 'demo-simulated';
  adapterLabel: string;
  modelAssigned: string;
  rationale: string;
  traceSteps: string[];
  skillsSnapshot: string[];
  mcpToolsSnapshot: string[];
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export type AgentExecutionOutcome =
  | 'Simulated'
  | 'Queued'
  | 'Completed'
  | 'Blocked'
  | 'Cancelled'
  | 'Config';

export interface AgentExecutionRecord {
  id: string;
  delegationId?: string;
  timestamp: string;
  actor: string;
  agentId: string;
  agentName: string;
  teamName: string;
  projectName: string;
  model: string;
  action: string;
  outcome: AgentExecutionOutcome;
  duration: string;
  adapterLabel: string;
  detail: string;
  skillsUsed: string[];
  mcpToolsUsed: string[];
}

export interface ApprovalItem {
  id: string;
  title: string;
  agentName: string;
  projectName: string;
  actionType: string;
  riskLevel: 'High' | 'Medium' | 'Low';
  requestedAt: string;
  detail: string;
  status: 'Pending' | 'Approved' | 'Rejected';
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  module: string;
  outcome: 'Completed' | 'Approved' | 'Rejected' | 'Info' | 'Warning';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
  timestamp: string;
  model?: string;
  agentName?: string;
  projectName?: string;
  latencyMs?: number;
}

export type Severity = 'Critical' | 'High' | 'Medium' | 'Low';
export type FindingStatus = 'Open' | 'In Progress' | 'Remediated' | 'Verified';
export type DataOrigin = 'simulated-demo' | 'actual-hash' | 'operator-entered' | 'bridge-unavailable';

export interface SecurityFinding {
  id: string;
  title: string;
  severity: Severity;
  status: FindingStatus;
  component: string;
  projectId: string;
  assessmentId?: string;
  evidence: string;
  remediation: string;
  verificationNote?: string;
  dataOrigin?: DataOrigin;
  requiresApproval?: boolean;
  discoveredAt: string;
  verifiedAt?: string;
}

export interface SecurityScopeRule {
  id: string;
  targetPattern: string;
  kind: 'Package' | 'Host' | 'Device' | 'FilePath';
  authorized: boolean;
  allowsIntrusive: boolean;
  authorizedBy: string;
  notes: string;
}

export interface SecurityAssessmentRecord {
  id: string;
  title: string;
  projectId: string;
  targetScope: string;
  mode: 'Passive' | 'Active (Intrusive)';
  status: 'Draft' | 'Pending Approval' | 'Simulated' | 'Completed' | 'Blocked';
  dataOrigin: DataOrigin;
  summary: string;
  createdAt: string;
}

export type WorkflowNodeKind =
  | 'Trigger'
  | 'Agent'
  | 'Tool'
  | 'Condition'
  | 'Loop'
  | 'Gate'
  | 'Output';

export interface WorkflowNode {
  id: string;
  label: string;
  kind: WorkflowNodeKind;
  detail: string;
  x: number;
  y: number;
  conditionExpr?: string;
  loopCount?: number;
  outputVar?: string;
  outputValue?: string;
}

export interface WorkflowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  branch?: 'always' | 'true' | 'false' | 'loop-body';
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  variables?: Record<string, string>;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface ApkCodeFile {
  path: string;
  language: 'java' | 'smali' | 'xml';
  content: string;
}

export interface ApkResourceEntry {
  path: string;
  type: 'layout' | 'values' | 'xml' | 'drawable' | 'raw' | 'lib';
  sizeLabel: string;
  preview: string;
}

export interface ApkArtifactRecord {
  id: string;
  fileName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  sizeBytes: number;
  sizeLabel: string;
  sha256: string;
  sha1: string;
  signatureScheme: string;
  debuggable: boolean;
  allowBackup: boolean;
  usesCleartextTraffic: boolean;
  source: 'demo-sample' | 'local-import';
  importedAt: string;
  permissions: Array<{ name: string; risk: 'Normal' | 'Runtime' | 'Signature/Elevated'; note: string }>;
  activities: Array<{ name: string; exported: boolean; intentFilter: string }>;
  manifestXml: string;
  javaFiles: ApkCodeFile[];
  smaliFiles: ApkCodeFile[];
  resources: ApkResourceEntry[];
  analysisSummary: Array<{ category: string; severity: 'High' | 'Medium' | 'Low'; note: string }>;
}

export interface ApkAnalysisRun {
  id: string;
  apkId: string;
  fileName: string;
  tool: string;
  status: 'Hashed' | 'Simulated' | 'Unavailable';
  dataOrigin: DataOrigin;
  timestamp: string;
  summary: string;
}

export interface AndroidDeviceRecord {
  id: string;
  label: string;
  model: string;
  manufacturer: string;
  androidVersion: string;
  sdkInt: number;
  serial: string;
  transport: 'usb' | 'wifi-tls';
  endpoint: string;
  connectionState: 'disconnected' | 'unpaired' | 'not-configured';
  screenResolution: string;
  dpi: string;
  abi: string;
  notes: string;
  isDemo: boolean;
}

export interface DeviceScreenshotRecord {
  id: string;
  deviceId: string;
  label: string;
  capturedAt: string;
  resolution: string;
  source: 'demo-placeholder';
  note: string;
}

export interface DeviceLogEntry {
  id: string;
  deviceId: string;
  timestamp: string;
  level: 'D' | 'I' | 'W' | 'E';
  tag: string;
  message: string;
  source: 'demo-sample';
}

export interface McpServerEntry {
  id: string;
  name: string;
  transport: 'stdio' | 'SSE';
  endpoint: string;
  connectionState: 'disconnected' | 'not-configured';
  tools: Array<{
    name: string;
    description: string;
    permission: 'Allow' | 'Ask' | 'Deny';
  }>;
}

export interface SkillEntry {
  id: string;
  name: string;
  category: string;
  description: string;
  commandPattern: string;
  assignedAgentIds: string[];
  enabled: boolean;
}

export interface MemoryEntry {
  id: string;
  scope: 'Project' | 'Agent' | 'Knowledge';
  refLabel: string;
  title: string;
  content: string;
  updatedAt: string;
  tags: string[];
}

export interface ModelCatalogEntry {
  id: string;
  provider: string;
  displayName: string;
  tier: string;
  contextWindow: string;
  capabilities: string[];
  inputModalities: string[];
  outputModalities: string[];
  liveAvailability: 'Server-side live' | 'Not configured' | 'Planned';
  configured: boolean;
}

export interface ReportLogEntry {
  id: string;
  timestamp: string;
  module: string;
  summary: string;
  duration: string;
  status: 'Passed' | 'Failed' | 'Warning' | 'Simulated';
  environment: string;
}

export interface WorkspaceSettings {
  operatorName: string;
  hostLabel: string;
  androidCompanionTarget: string;
  defaultModel: string;
  requireApprovalForWrite: boolean;
  showDemoIndicators: boolean;
  compactTables: boolean;
}

export interface WorkspaceState {
  projects: Project[];
  chiefAgent: ChiefAgentConfig;
  agents: AgentProfile[];
  agentTeams: AgentTeam[];
  delegations: AgentDelegation[];
  agentExecutions: AgentExecutionRecord[];
  apkArtifacts: ApkArtifactRecord[];
  apkAnalysisHistory: ApkAnalysisRun[];
  devices: AndroidDeviceRecord[];
  deviceScreenshots: DeviceScreenshotRecord[];
  deviceLogs: DeviceLogEntry[];
  approvals: ApprovalItem[];
  activities: ActivityEvent[];
  chatMessages: ChatMessage[];
  findings: SecurityFinding[];
  securityScopes: SecurityScopeRule[];
  securityAssessments: SecurityAssessmentRecord[];
  workflows: WorkflowDefinition[];
  mcpServers: McpServerEntry[];
  skills: SkillEntry[];
  memories: MemoryEntry[];
  models: ModelCatalogEntry[];
  reports: ReportLogEntry[];
  settings: WorkspaceSettings;
}
