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
// Event models
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeEvent {
    pub event: String,
    pub timestamp: String,
    pub correlation_id: Option<String>,
    pub status: String,
    pub payload: serde_json::Value,
}
