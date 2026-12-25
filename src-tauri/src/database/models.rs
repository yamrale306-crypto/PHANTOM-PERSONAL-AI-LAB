use serde::{Deserialize, Serialize};

/**
 * Internal row representations. These map 1:1 to the SQLite tables and are
 * converted to/from the public `crate::models::MemoryRecord` by the command
 * layer. Keeping them separate prevents database schema details from leaking
 * into the frontend contract.
 */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbMemoryRow {
    pub id: String,
    pub scope: String,
    pub scope_owner_id: String,
    pub title: String,
    pub content: String,
    pub tags_json: String,
    pub created_by: String,
    pub created_at: String,
    pub updated_at: String,
    pub expires_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct NewMemoryRow {
    pub id: String,
    pub scope: String,
    pub scope_owner_id: String,
    pub title: String,
    pub content: String,
    pub tags_json: String,
    pub created_by: String,
    pub now_iso: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbBackupRow {
    pub backup_id: String,
    pub created_at: String,
    pub schema_version: u32,
    pub database_file_name: String,
    pub sha256: String,
    pub app_version: String,
    pub verified: bool,
}
