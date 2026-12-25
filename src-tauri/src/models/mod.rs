use serde::{Deserialize, Serialize};

/**
 * Typed request/response contracts for Phantom Rust commands.
 *
 * These mirror the TypeScript interfaces in src/services/contracts.ts so the
 * frontend and Rust command layer stay aligned. All command inputs are
 * validated in Rust before any operation runs.
 */

// ---------------------------------------------------------------------------
// Host status / capability models
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum HealthState {
    Connected,
    Available,
    NotInstalled,
    NotConfigured,
    Disconnected,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolHealth {
    pub id: String,
    pub name: String,
    pub state: HealthState,
    pub version: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HostStatus {
    pub os: String,
    pub os_version: String,
    pub arch: String,
    pub hostname: String,
    pub tauri_version: String,
    pub app_version: String,
    pub runtime: String,
    pub tools: Vec<ToolHealth>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HostCapabilities {
    pub adb: bool,
    pub scrcpy: bool,
    pub java: bool,
    pub jadx: bool,
    pub apktool: bool,
    pub mobsf: bool,
    pub frida: bool,
    pub mcp: bool,
    pub sqlite: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NativeRuntimeInfo {
    pub runtime: String,
    pub language: String,
    pub ipc: String,
    pub database: String,
    pub events: String,
    pub security: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppVersion {
    pub version: String,
    pub product_name: String,
}

// ---------------------------------------------------------------------------
// ADB device discovery models
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum AdbDeviceState {
    Device,
    Unauthorized,
    Offline,
    NoDevice,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbDeviceRecord {
    pub serial: String,
    pub model: String,
    pub transport: String, // "usb" | "wifi"
    pub state: AdbDeviceState,
    pub authorized: bool,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbDiscoveryResult {
    pub adb_installed: bool,
    pub adb_version: Option<String>,
    pub devices: Vec<AdbDeviceRecord>,
    pub error: Option<String>,
}

// ---------------------------------------------------------------------------
// Memory models
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum MemoryScope {
    Global,
    Project,
    Agent,
    Application,
    Session,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryRecord {
    pub id: String,
    pub scope: String,
    pub scope_owner_id: String,
    pub title: String,
    pub content: String,
    pub tags: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
    pub created_by: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateMemoryInput {
    pub scope: String,
    pub scope_owner_id: Option<String>,
    pub title: String,
    pub content: String,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateMemoryInput {
    pub title: Option<String>,
    pub content: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryListResponse {
    pub records: Vec<MemoryRecord>,
    pub total: usize,
    pub scope: String,
    pub scope_owner_id: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MemorySearchInput {
    pub scope: Option<String>,
    pub scope_owner_id: Option<String>,
    pub query: Option<String>,
    pub tags: Option<Vec<String>>,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CallerContext {
    pub operator_id: String,
    pub project_id: Option<String>,
    pub agent_id: Option<String>,
    pub application_id: Option<String>,
    pub session_id: Option<String>,
    pub allowed_project_ids: Option<Vec<String>>,
    #[serde(default)]
    pub allow_global_write: bool,
}

// ---------------------------------------------------------------------------
// Backup / migration models
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupManifest {
    pub backup_id: String,
    pub created_at: String,
    pub schema_version: u32,
    pub database_file_name: String,
    pub sha256: String,
    pub app_version: String,
    pub verified: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupListEntry {
    pub backup_id: String,
    pub created_at: String,
    pub schema_version: u32,
    pub database_file_name: String,
    pub sha256: String,
    pub app_version: String,
    pub verified: bool,
    pub size_bytes: u64,
}

// ---------------------------------------------------------------------------
// Runtime event models
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeEvent {
    pub event: String,
    pub timestamp: String,
    pub correlation_id: Option<String>,
    pub status: String,
    pub payload: serde_json::Value,
}

// ---------------------------------------------------------------------------
// APK analysis models
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkImportResponse {
    pub artifact_id: String,
    pub file_name: String,
    pub stored_path: String,
    pub sha256: String,
    pub sha1: String,
    pub size_bytes: u64,
    pub imported_at: String,
    pub project_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkValidateResponse {
    pub artifact_id: String,
    pub valid: bool,
    pub zip_entries: usize,
    pub has_manifest: bool,
    pub has_dex: bool,
    pub dex_count: u32,
    pub suspicious_entries: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComponentEntry {
    pub name: String,
    pub exported: Option<bool>,
    pub permission: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkMetadataResponse {
    pub artifact_id: String,
    pub package_name: Option<String>,
    pub version_name: Option<String>,
    pub version_code: Option<i32>,
    pub min_sdk: Option<i32>,
    pub target_sdk: Option<i32>,
    pub application_label: Option<String>,
    pub permissions: Vec<String>,
    pub activities: Vec<ComponentEntry>,
    pub services: Vec<ComponentEntry>,
    pub receivers: Vec<ComponentEntry>,
    pub providers: Vec<ComponentEntry>,
    pub native_libraries: Vec<String>,
    pub debuggable: bool,
    pub allow_backup: bool,
    pub uses_cleartext_traffic: bool,
    pub signing_info: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxDecompileResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub status: String,
    pub output_dir: String,
    pub class_count: usize,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JadxFileEntry {
    pub path: String,
    pub language: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxListResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub files: Vec<JadxFileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxReadResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub file_path: String,
    pub content: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkApktoolDecodeResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub status: String,
    pub output_dir: String,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApktoolFileEntry {
    pub path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkApktoolListResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub files: Vec<ApktoolFileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkCompareResponse {
    pub base_artifact_id: String,
    pub target_artifact_id: String,
    pub sha256_base: String,
    pub sha256_target: String,
    pub package_name_changed: bool,
    pub package_name_base: Option<String>,
    pub package_name_target: Option<String>,
    pub version_changed: bool,
    pub version_base: Option<String>,
    pub version_target: Option<String>,
    pub min_sdk_changed: bool,
    pub min_sdk_base: Option<i32>,
    pub min_sdk_target: Option<i32>,
    pub target_sdk_changed: bool,
    pub target_sdk_base: Option<i32>,
    pub target_sdk_target: Option<i32>,
    pub added_permissions: Vec<String>,
    pub removed_permissions: Vec<String>,
    pub added_activities: Vec<String>,
    pub removed_activities: Vec<String>,
    pub added_native_libs: Vec<String>,
    pub removed_native_libs: Vec<String>,
    pub debuggable_changed: bool,
    pub allow_backup_changed: bool,
    pub cleartext_changed: bool,
    pub dex_count_changed: bool,
    pub dex_count_base: u32,
    pub dex_count_target: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJobRecord {
    pub job_id: String,
    pub artifact_id: String,
    pub job_type: String,
    pub status: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub output_dir: Option<String>,
    pub error: Option<String>,
    pub tool_version: Option<String>,
}
