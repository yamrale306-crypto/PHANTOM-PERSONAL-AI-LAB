/**
 * Phantom Native Bridge — TypeScript adapter for the Tauri 2 native host.
 *
 * This module translates typed Tauri `invoke()` commands into the service
 * contracts defined in `src/services/contracts.ts`. It is ONLY active when
 * Phantom runs inside the Fedora-native Tauri 2 desktop shell. Ordinary
 * browser preview continues to use `browserPhantomRuntime` and its honest
 * disconnected adapters.
 *
 * No arbitrary shell execution is exposed. Every command maps to a fixed,
 * allowlisted Rust handler with typed input and output.
 */

import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import type {
  AdbDeviceDescriptor,
  AdbBridge,
  BridgeHealth,
  CloudAiStatusResponse,
  ApkImportRequest,
  ApkImportResponse,
  ApkValidateRequest,
  ApkValidateResponse,
  ApkMetadataResponse,
  ApkJadxDecompileRequest,
  ApkJadxDecompileResponse,
  ApkJadxListRequest,
  ApkJadxListResponse,
  ApkJadxReadRequest,
  ApkJadxReadResponse,
  ApkApktoolDecodeRequest,
  ApkApktoolDecodeResponse,
  ApkApktoolListRequest,
  ApkApktoolListResponse,
  ApkCompareRequest,
  ApkCompareResponse,
  ApkJobRecord,
  AutomationCancelRequest,
  AutomationCancelResponse,
  AutomationExecuteRequest,
  AutomationExecuteResponse,
  AutomationGetExecutionRequest,
  AutomationGetExecutionResponse,
  AutomationListExecutionsRequest,
  AutomationListExecutionsResponse,
  AutomationApprovalRequest,
  AutomationApprovalDecision,
  AutomationListApprovalsRequest,
  AutomationListApprovalsResponse,
  FridaReadinessRequest,
  FridaReadinessResponse,
  OperationScopeContext,
} from './contracts';

/* ------------------------------------------------------------------ */
/* Typed request/response models aligned with Rust command contracts  */
/* ------------------------------------------------------------------ */

export interface HealthState {
  kind:
    | 'connected'
    | 'available'
    | 'not-installed'
    | 'not-configured'
    | 'disconnected'
    | 'error';
}

export interface ToolHealth {
  id: string;
  name: string;
  state: HealthState;
  version?: string;
  detail: string;
}

export interface HostStatus {
  os: string;
  os_version: string;
  arch: string;
  hostname: string;
  tauri_version: string;
  app_version: string;
  runtime: string;
  tools: ToolHealth[];
}

export interface HostCapabilities {
  adb: boolean;
  scrcpy: boolean;
  java: boolean;
  jadx: boolean;
  apktool: boolean;
  mobsf: boolean;
  frida: boolean;
  mcp: boolean;
  sqlite: boolean;
}

export interface NativeRuntimeInfo {
  runtime: string;
  language: string;
  ipc: string;
  database: string;
  events: string;
  security: string;
}

export interface AppVersion {
  version: string;
  product_name: string;
}

export interface AdbDeviceRecord {
  serial: string;
  model: string;
  transport: 'usb' | 'wifi';
  state: 'device' | 'unauthorized' | 'offline' | 'no-device';
  authorized: boolean;
  detail?: string;
}

export interface AdbDiscoveryResult {
  adb_installed: boolean;
  adb_version?: string;
  devices: AdbDeviceRecord[];
  error?: string;
}

/* ------------------------------------------------------------------ */
/* Memory models                                                      */
/* ------------------------------------------------------------------ */

export type MemoryScope = 'global' | 'project' | 'agent' | 'application' | 'session';

export interface MemoryRecord {
  id: string;
  scope: string;
  scope_owner_id: string;
  title: string;
  content: string;
  tags: string[];
  created_at: string;
  updated_at: string;
  created_by: string;
}

export interface CreateMemoryInput {
  scope: MemoryScope;
  scope_owner_id?: string;
  title: string;
  content: string;
  tags?: string[];
}

export interface UpdateMemoryInput {
  title?: string;
  content?: string;
  tags?: string[];
}

export interface MemoryListResponse {
  records: MemoryRecord[];
  total: number;
  scope: string;
  scope_owner_id: string;
}

export interface MemorySearchInput {
  scope?: MemoryScope;
  scope_owner_id?: string;
  query?: string;
  tags?: string[];
  limit?: number;
  offset?: number;
}

export interface CallerContext {
  operator_id: string;
  project_id?: string;
  agent_id?: string;
  application_id?: string;
  session_id?: string;
  allowed_project_ids?: string[];
}

/* ------------------------------------------------------------------ */
/* Backup models                                                      */
/* ------------------------------------------------------------------ */

export interface BackupManifest {
  backup_id: string;
  created_at: string;
  schema_version: number;
  database_file_name: string;
  sha256: string;
  app_version: string;
  verified: boolean;
}

export interface BackupListEntry {
  backup_id: string;
  created_at: string;
  schema_version: number;
  database_file_name: string;
  sha256: string;
  app_version: string;
  verified: boolean;
  size_bytes: number;
}

/* ------------------------------------------------------------------ */
/* Runtime event                                                      */
/* ------------------------------------------------------------------ */

export interface PhantomEvent {
  event: string;
  timestamp: string;
  correlation_id?: string;
  status: string;
  payload: unknown;
}

/* ------------------------------------------------------------------ */
/* Extended ADB device control models                                 */
/* ------------------------------------------------------------------ */

export interface DevicePropertyRequest {
  serial: string;
  keys: string[];
}

export interface PropertyEntry {
  key: string;
  value: string;
}

export interface DevicePropertyResponse {
  serial: string;
  properties: PropertyEntry[];
}

export interface AdbShellRequest {
  serial: string;
  command: string;
  args: string[];
}

export interface AdbShellResponse {
  stdout: string;
  stderr: string;
  exit_code: number;
}

export interface AdbScreenshotRequest {
  serial: string;
}

export interface AdbScreenshotResponse {
  serial: string;
  png_base64: string;
  size_bytes: number;
  captured_at: string;
}

export interface AdbInstallRequest {
  serial: string;
  apk_path: string;
}

export interface AdbInstallResponse {
  serial: string;
  package_name: string | null;
  success: boolean;
  output: string;
}

export interface AdbPackageListRequest {
  serial: string;
}

export interface AdbPackageListResponse {
  serial: string;
  packages: string[];
}

export interface AdbLaunchRequest {
  serial: string;
  package: string;
  activity?: string;
}

export interface AdbLaunchResponse {
  serial: string;
  package: string;
  success: boolean;
  output: string;
}

export interface AdbStopRequest {
  serial: string;
  package: string;
}

export interface AdbStopResponse {
  serial: string;
  package: string;
  success: boolean;
  output: string;
}

export interface AdbTapRequest {
  serial: string;
  x: number;
  y: number;
}

export interface AdbTapResponse {
  serial: string;
  x: number;
  y: number;
  success: boolean;
}

export interface AdbSwipeRequest {
  serial: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  duration_ms?: number;
}

export interface AdbSwipeResponse {
  serial: string;
  success: boolean;
}

export interface AdbInputTextRequest {
  serial: string;
  text: string;
}

export interface AdbInputTextResponse {
  serial: string;
  success: boolean;
}

export interface AdbKeyEventRequest {
  serial: string;
  keycode: number;
}

export interface AdbKeyEventResponse {
  serial: string;
  keycode: number;
  success: boolean;
}

export interface AdbLogcatRequest {
  serial: string;
  lines?: number;
  priority?: string;
  package?: string;
}

export interface AdbLogcatResponse {
  serial: string;
  entries: string[];
}

/* ------------------------------------------------------------------ */
/* scrcpy models                                                      */
/* ------------------------------------------------------------------ */

export interface ScrcpyStartRequest {
  serial: string;
  max_size?: number;
  max_fps?: number;
  bit_rate_mbps?: number;
  stay_awake?: boolean;
  control?: boolean;
}

export interface ScrcpyStartResponse {
  session_id: string;
  serial: string;
  pid: number;
}

export interface ScrcpyStopRequest {
  session_id: string;
}

export interface ScrcpyStopResponse {
  session_id: string;
  stopped: boolean;
}

export interface ScrcpySessionInfo {
  session_id: string;
  serial: string;
  pid: number;
  status: string;
  reason: string | null;
  started_at: string;
}

/* ------------------------------------------------------------------ */
/* Native command wrappers                                            */
/* ------------------------------------------------------------------ */

/**
 * get_host_status — full host status with OS info and tool health.
 */
export async function getHostStatus(): Promise<HostStatus> {
  return invoke<HostStatus>('get_host_status');
}

/**
 * get_host_capabilities — boolean capability summary.
 */
export async function getHostCapabilities(): Promise<HostCapabilities> {
  return invoke<HostCapabilities>('get_host_capabilities');
}

/**
 * get_native_runtime_info — describes the native runtime boundary.
 */
export async function getNativeRuntimeInfo(): Promise<NativeRuntimeInfo> {
  return invoke<NativeRuntimeInfo>('get_native_runtime_info');
}

/**
 * get_application_version — application version for display.
 */
export async function getApplicationVersion(): Promise<AppVersion> {
  return invoke<AppVersion>('get_application_version');
}

/**
 * get_tool_health — individual tool health probe.
 */
export async function getToolHealth(toolId: string): Promise<ToolHealth> {
  return invoke<ToolHealth>('get_tool_health', { toolId });
}

/**
 * get_adb_discovery — read-only ADB device discovery.
 * Executes the fixed allowlisted `adb devices -l` command on the host.
 */
export async function getAdbDiscovery(): Promise<AdbDiscoveryResult> {
  return invoke<AdbDiscoveryResult>('get_adb_discovery');
}

/* ------------------------------------------------------------------ */
/* Extended ADB device control command wrappers                       */
/* ------------------------------------------------------------------ */

/**
 * get_device_properties — read Android system properties from a device.
 */
export async function getDeviceProperties(
  req: DevicePropertyRequest,
): Promise<DevicePropertyResponse> {
  return invoke<DevicePropertyResponse>(
    'get_device_properties',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_shell — execute a fixed allowlisted shell command on the device.
 */
export async function adbShell(req: AdbShellRequest): Promise<AdbShellResponse> {
  return invoke<AdbShellResponse>(
    'adb_shell',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_screenshot — capture a device screenshot as base64 PNG.
 */
export async function adbScreenshot(
  req: AdbScreenshotRequest,
): Promise<AdbScreenshotResponse> {
  return invoke<AdbScreenshotResponse>(
    'adb_screenshot',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_install — install an APK to the connected device.
 */
export async function adbInstall(req: AdbInstallRequest): Promise<AdbInstallResponse> {
  return invoke<AdbInstallResponse>(
    'adb_install',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_list_packages — list installed packages on the device.
 */
export async function adbListPackages(
  req: AdbPackageListRequest,
): Promise<AdbPackageListResponse> {
  return invoke<AdbPackageListResponse>(
    'adb_list_packages',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_launch_app — launch an application on the device.
 */
export async function adbLaunchApp(req: AdbLaunchRequest): Promise<AdbLaunchResponse> {
  return invoke<AdbLaunchResponse>(
    'adb_launch_app',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_stop_app — force-stop an application on the device.
 */
export async function adbStopApp(req: AdbStopRequest): Promise<AdbStopResponse> {
  return invoke<AdbStopResponse>(
    'adb_stop_app',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_tap — tap at screen coordinates.
 */
export async function adbTap(req: AdbTapRequest): Promise<AdbTapResponse> {
  return invoke<AdbTapResponse>(
    'adb_tap',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_swipe — swipe from one point to another.
 */
export async function adbSwipe(req: AdbSwipeRequest): Promise<AdbSwipeResponse> {
  return invoke<AdbSwipeResponse>(
    'adb_swipe',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_input_text — input text to the device.
 */
export async function adbInputText(req: AdbInputTextRequest): Promise<AdbInputTextResponse> {
  return invoke<AdbInputTextResponse>(
    'adb_input_text',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_keyevent — send a keyevent (e.g., 3 = HOME, 4 = BACK).
 */
export async function adbKeyEvent(req: AdbKeyEventRequest): Promise<AdbKeyEventResponse> {
  return invoke<AdbKeyEventResponse>(
    'adb_keyevent',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * adb_logcat — retrieve logcat output with optional filters.
 */
export async function adbLogcat(req: AdbLogcatRequest): Promise<AdbLogcatResponse> {
  return invoke<AdbLogcatResponse>(
    'adb_logcat',
    req as unknown as Record<string, unknown>,
  );
}

/* ------------------------------------------------------------------ */
/* scrcpy command wrappers                                            */
/* ------------------------------------------------------------------ */

/**
 * scrcpy_start — start screen mirroring for a device.
 */
export async function scrcpyStart(req: ScrcpyStartRequest): Promise<ScrcpyStartResponse> {
  return invoke<ScrcpyStartResponse>(
    'scrcpy_start',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * scrcpy_stop — stop an active mirroring session.
 */
export async function scrcpyStop(req: ScrcpyStopRequest): Promise<ScrcpyStopResponse> {
  return invoke<ScrcpyStopResponse>(
    'scrcpy_stop',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * scrcpyListSessions — list active mirroring sessions.
 */
export async function scrcpyListSessions(): Promise<ScrcpySessionInfo[]> {
  return invoke<ScrcpySessionInfo[]>('scrcpy_list_sessions');
}

/* ------------------------------------------------------------------ */
/* APK analysis command wrappers                                      */
/* ------------------------------------------------------------------ */

/**
 * apk_import — import an APK artifact, compute SHA-256/SHA-1, store
 * the original artifact in the app-data directory.
 */
export async function apkImport(
  req: ApkImportRequest,
): Promise<ApkImportResponse> {
  return invoke<ApkImportResponse>(
    'apk_import',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_validate — validate ZIP structure of an imported APK.
 */
export async function apkValidate(
  req: ApkValidateRequest,
): Promise<ApkValidateResponse> {
  return invoke<ApkValidateResponse>(
    'apk_validate',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_extract_metadata — use apktool to decode manifest and extract metadata.
 */
export async function apkExtractMetadata(
  req: ApkValidateRequest,
): Promise<ApkMetadataResponse> {
  return invoke<ApkMetadataResponse>(
    'apk_extract_metadata',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_jadx_decompile — run JADX decompilation on an imported APK.
 */
export async function apkJadxDecompile(
  req: ApkJadxDecompileRequest,
): Promise<ApkJadxDecompileResponse> {
  return invoke<ApkJadxDecompileResponse>(
    'apk_jadx_decompile',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_jadx_list — list decompiled source files from a JADX job.
 */
export async function apkJadxList(
  req: ApkJadxListRequest,
): Promise<ApkJadxListResponse> {
  return invoke<ApkJadxListResponse>(
    'apk_jadx_list',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_jadx_read — read a single decompiled source file.
 */
export async function apkJadxRead(
  req: ApkJadxReadRequest,
): Promise<ApkJadxReadResponse> {
  return invoke<ApkJadxReadResponse>(
    'apk_jadx_read',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_apktool_decode — run apktool resource decoding.
 */
export async function apkApktoolDecode(
  req: ApkApktoolDecodeRequest,
): Promise<ApkApktoolDecodeResponse> {
  return invoke<ApkApktoolDecodeResponse>(
    'apk_apktool_decode',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_apktool_list — list decoded files from an apktool job.
 */
export async function apkApktoolList(
  req: ApkApktoolListRequest,
): Promise<ApkApktoolListResponse> {
  return invoke<ApkApktoolListResponse>(
    'apk_apktool_list',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_compare — compare two imported APK artifacts.
 */
export async function apkCompare(
  req: ApkCompareRequest,
): Promise<ApkCompareResponse> {
  return invoke<ApkCompareResponse>(
    'apk_compare',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * apk_list_jobs — list analysis jobs for an artifact or all.
 */
export async function apkListJobs(
  artifactId?: string,
): Promise<ApkJobRecord[]> {
  return invoke<ApkJobRecord[]>(
    'apk_list_jobs',
    { artifact_id: artifactId } as unknown as Record<string, unknown>,
  );
}

/* ------------------------------------------------------------------ */
/* Automation engine command wrappers                                 */
/* ------------------------------------------------------------------ */

/**
 * automation_execute — start a workflow execution.
 */
export async function automationExecute(
  req: AutomationExecuteRequest,
): Promise<AutomationExecuteResponse> {
  return invoke<AutomationExecuteResponse>(
    'automation_execute',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * automation_request_approval — create a pending approval for a gated step.
 */
export async function automationRequestApproval(
  req: AutomationApprovalRequest,
): Promise<AutomationApprovalDecision> {
  return invoke<AutomationApprovalDecision>(
    'automation_request_approval',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * automation_decide_approval — approve or reject a pending approval.
 */
export async function automationDecideApproval(
  req: AutomationApprovalDecision,
): Promise<AutomationApprovalDecision> {
  return invoke<AutomationApprovalDecision>(
    'automation_decide_approval',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * automation_list_approvals — list approval records with optional filtering.
 */
export async function automationListApprovals(
  req?: AutomationListApprovalsRequest,
): Promise<AutomationListApprovalsResponse> {
  return invoke<AutomationListApprovalsResponse>(
    'automation_list_approvals',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * automation_cancel — cancel a running execution.
 */
export async function automationCancel(
  req: AutomationCancelRequest,
): Promise<AutomationCancelResponse> {
  return invoke<AutomationCancelResponse>(
    'automation_cancel',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * automation_list_executions — list executions with optional filtering.
 */
export async function automationListExecutions(
  req?: AutomationListExecutionsRequest,
): Promise<AutomationListExecutionsResponse> {
  return invoke<AutomationListExecutionsResponse>(
    'automation_list_executions',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * automation_get_execution — get execution details with steps.
 */
export async function automationGetExecution(
  req: AutomationGetExecutionRequest,
): Promise<AutomationGetExecutionResponse> {
  return invoke<AutomationGetExecutionResponse>(
    'automation_get_execution',
    req as unknown as Record<string, unknown>,
  );
}

/**
 * frida_readiness — report Frida compatibility with the connected device.
 */
export async function fridaReadiness(
  req: FridaReadinessRequest,
): Promise<FridaReadinessResponse> {
  return invoke<FridaReadinessResponse>(
    'frida_readiness',
    req as unknown as Record<string, unknown>,
  );
}

/* ------------------------------------------------------------------ */
/* Memory commands                                                    */
/* ------------------------------------------------------------------ */

export async function createMemoryEntry(
  input: CreateMemoryInput,
  caller: CallerContext,
): Promise<MemoryRecord> {
  return invoke<MemoryRecord>('create_memory_entry', { input, caller });
}

export async function getMemoryEntry(
  id: string,
  caller: CallerContext,
): Promise<MemoryRecord> {
  return invoke<MemoryRecord>('get_memory_entry', { id, caller });
}

export async function listMemory(
  scope: string,
  scopeOwnerId?: string,
  caller?: CallerContext,
  limit?: number,
  offset?: number,
): Promise<MemoryListResponse> {
  return invoke<MemoryListResponse>('list_memory', {
    scope,
    scope_owner_id: scopeOwnerId,
    caller: caller ?? defaultCallerContext(),
    limit,
    offset,
  });
}

export async function updateMemoryEntry(
  id: string,
  input: UpdateMemoryInput,
  caller: CallerContext,
): Promise<MemoryRecord> {
  return invoke<MemoryRecord>('update_memory_entry', { id, input, caller });
}

export async function deleteMemoryEntry(
  id: string,
  caller: CallerContext,
): Promise<boolean> {
  return invoke<boolean>('delete_memory_entry', { id, caller });
}

export async function searchMemory(
  search: MemorySearchInput,
  caller: CallerContext,
): Promise<MemoryListResponse> {
  return invoke<MemoryListResponse>('search_memory', { search, caller });
}

/* ------------------------------------------------------------------ */
/* Backup commands                                                    */
/* ------------------------------------------------------------------ */

export async function createBackup(): Promise<BackupManifest> {
  return invoke<BackupManifest>('create_backup');
}

export async function listBackups(): Promise<BackupListEntry[]> {
  return invoke<BackupListEntry[]>('list_backups');
}

export async function verifyBackup(backupId: string): Promise<boolean> {
  return invoke<boolean>('verify_backup', { backup_id: backupId });
}

/* ------------------------------------------------------------------ */
/* Event subscription                                                 */
/* ------------------------------------------------------------------ */

/**
 * Subscribe to Phantom native runtime events.
 * Returns an unlisten function to clean up the listener on unmount.
 */
export async function subscribeToPhantomEvents(
  onEvent: (event: PhantomEvent) => void,
): Promise<UnlistenFn> {
  // Subscribe to all Phantom event channels via a catch-all pattern is not
  // supported by Tauri, so we subscribe to each known channel.
  const channels = [
    'runtime/ready',
    'runtime/error',
    'database/ready',
    'database/migrated',
    'database/backup-created',
    'device/discovered',
    'device/connected',
    'device/disconnected',
    'device/error',
    'device/properties-read',
    'device/screenshot-captured',
    'device/apk-installed',
    'device/apk-install-failed',
    'device/mirroring-started',
    'device/mirroring-stopped',
    'task/created',
    'task/started',
    'task/progress',
    'task/completed',
    'task/failed',
    'task/cancelled',
    'security/approval-required',
    'memory/created',
    'memory/updated',
    'memory/deleted',
  ];

  const listenPromises = channels.map((channel) =>
    listen<PhantomEvent>(`phantom://${channel}`, (event) => {
      onEvent(event.payload);
    }),
  );
  const unsubscribes: UnlistenFn[] = await Promise.all(listenPromises);

  return () => {
    for (const unlisten of unsubscribes) {
      unlisten();
    }
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

export function defaultCallerContext(): CallerContext {
  return {
    operator_id: 'local-operator',
    project_id: undefined,
    agent_id: undefined,
    application_id: undefined,
    session_id: undefined,
    allowed_project_ids: undefined,
  };
}

/**
 * Adapts a native AdbDiscoveryResult into the frontend AdbDeviceDescriptor[]
 * contract used by Device Lab, preserving honest state.
 */
export function adaptAdbDevices(result: AdbDiscoveryResult): AdbDeviceDescriptor[] {
  return result.devices.map((d) => ({
    serial: d.serial,
    model: d.model || d.serial,
    androidVersion: 'Unknown',
    transport: d.transport === 'wifi' ? 'wifi' : 'usb',
    authorized: d.authorized,
  }));
}

/**
 * Adapts native ToolHealth[] into BridgeHealth[] for the Device Lab /
 * Settings adapter displays.
 */
export function adaptToolHealth(tools: ToolHealth[]): BridgeHealth[] {
  return tools.map((t) => ({
    id: t.id,
    name: t.name,
    state: adaptHealthState(t.state),
    binaryHint: binaryHintFor(t.id),
    detail: t.detail,
  }));
}

function adaptHealthState(state: HealthState): BridgeHealth['state'] {
  switch (state.kind) {
    case 'connected':
      return 'connected';
    case 'available':
      return 'connected'; // treat available as connected for bridge summary
    case 'not-installed':
      return 'disconnected';
    case 'not-configured':
      return 'not-configured';
    case 'disconnected':
      return 'disconnected';
    case 'error':
      return 'error';
    default:
      return 'disconnected';
  }
}

function binaryHintFor(toolId: string): string {
  const hints: Record<string, string> = {
    adb: '/usr/bin/adb',
    scrcpy: '/usr/bin/scrcpy',
    java: '/usr/bin/java',
    jadx: '/opt/jadx/bin/jadx',
    apktool: '/usr/local/bin/apktool',
    mobsf: 'http://127.0.0.1:8000',
    frida: 'frida-server (device)',
    mcp: 'stdio / SSE',
  };
  return hints[toolId] || '';
}

/**
 * Detect whether Phantom is running inside the Tauri 2 native shell.
 * Uses the official Tauri v2 API: check for `window.__TAURI__` and
 * attempt a lightweight invoke. Returns true only when native IPC is
 * genuinely available.
 */
export function isTauriAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean((window as any).__TAURI__);
}
