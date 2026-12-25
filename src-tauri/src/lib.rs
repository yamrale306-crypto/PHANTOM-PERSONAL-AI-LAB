mod commands;
mod database;
mod errors;
mod events;
mod models;
mod security;

use crate::commands::{
    adb::get_adb_discovery,
    adb_ext::{
        adb_input_text, adb_install, adb_keyevent, adb_launch_app, adb_list_packages, adb_logcat,
        adb_screenshot, adb_shell, adb_stop_app, adb_swipe, adb_tap, frida_readiness,
        get_device_properties,
    },
    apk::{
        apk_apktool_decode, apk_apktool_list, apk_compare, apk_extract_metadata, apk_import,
        apk_jadx_decompile, apk_jadx_list, apk_jadx_read, apk_list_jobs, apk_validate,
    },
    automation::{
        automation_cancel, automation_decide_approval, automation_execute,
        automation_get_execution, automation_list_approvals, automation_list_executions,
        automation_request_approval,
    },
    backup::{create_backup, list_backups, verify_backup},
    host::{
        get_application_version, get_host_capabilities, get_host_status, get_native_runtime_info,
        get_tool_health,
    },
    memory::{
        create_memory_entry, delete_memory_entry, get_memory_entry, list_memory, search_memory,
        update_memory_entry,
    },
    scrcpy::{scrcpy_list_sessions, scrcpy_start, scrcpy_stop},
};
use crate::database::connection::open_database;
use crate::database::DbState;
use std::sync::{Arc, Mutex};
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
            // ADB discovery (read-only)
            get_adb_discovery,
            // Extended ADB device control (requires authorized device)
            get_device_properties,
            adb_shell,
            adb_screenshot,
            adb_install,
            adb_list_packages,
            adb_launch_app,
            adb_stop_app,
            adb_tap,
            adb_swipe,
            adb_input_text,
            adb_keyevent,
            adb_logcat,
            frida_readiness,
            // scrcpy screen mirroring
            scrcpy_start,
            scrcpy_stop,
            scrcpy_list_sessions,
            // Automation engine
            automation_execute,
            automation_cancel,
            automation_list_executions,
            automation_get_execution,
            automation_request_approval,
            automation_decide_approval,
            automation_list_approvals,
            apk_import,
            apk_validate,
            apk_extract_metadata,
            apk_jadx_decompile,
            apk_jadx_list,
            apk_jadx_read,
            apk_apktool_decode,
            apk_apktool_list,
            apk_compare,
            apk_list_jobs,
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
                conn: Arc::new(Mutex::new(conn)),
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
