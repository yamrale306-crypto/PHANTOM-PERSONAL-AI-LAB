mod commands;
mod database;
mod errors;
mod events;
mod models;
mod security;

use crate::commands::{
    adb::get_adb_discovery,
    backup::{create_backup, list_backups, verify_backup},
    host::{
        get_application_version, get_host_capabilities, get_host_status, get_native_runtime_info,
        get_tool_health,
    },
    memory::{
        create_memory_entry, delete_memory_entry, get_memory_entry, list_memory, search_memory,
        update_memory_entry,
    },
};
use crate::database::connection::open_database;
use crate::database::DbState;
use std::sync::Mutex;
use tauri::Emitter;
use tauri::Manager;

/**
 * Build and configure the Tauri application.
 *
 * - Opens (and migrates) the SQLite database once, managed in Tauri state.
 * - Registers all typed Rust commands via `generate_handler!`.
 * - Emits a `phantom://runtime/ready` event on startup.
 * - Emits a `phantom://runtime/error` event on setup failure.
 */
pub fn build() -> tauri::Builder<tauri::Wry> {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            // Host / capability commands
            get_host_status,
            get_host_capabilities,
            get_native_runtime_info,
            get_application_version,
            get_tool_health,
            // ADB discovery
            get_adb_discovery,
            // Memory commands
            create_memory_entry,
            get_memory_entry,
            list_memory,
            update_memory_entry,
            delete_memory_entry,
            search_memory,
            // Backup commands
            create_backup,
            list_backups,
            verify_backup,
        ])
        .setup(|app| {
            // Open the database and manage it as Tauri state
            let handle = app.handle();
            let conn = open_database(handle).map_err(|e| {
                tauri::Error::from(::std::io::Error::new(
                    ::std::io::ErrorKind::Other,
                    e.to_string(),
                ))
            })?;
            app.manage(DbState {
                conn: Mutex::new(conn),
            });

            // Emit runtime-ready event with app version
            let version = env!("CARGO_PKG_VERSION").to_string();
            let _ = app.handle().emit(
                "phantom://runtime/ready",
                serde_json::json!({
                    "event": "phantom://runtime/ready",
                    "timestamp": chrono::Utc::now().to_rfc3339(),
                    "status": "ready",
                    "version": version,
                }),
            );

            Ok(())
        })
}
