use crate::commands::adb_ext::{is_process_alive, run_adb, terminate_process_tree};
use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::models::RuntimeEvent;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::os::unix::process::CommandExt;
use std::process::{Child, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::AppHandle;

use lazy_static::lazy_static;
use libc;

/* ------------------------------------------------------------------ */
/* Session lifecycle states                                           */
/*
 * stopped      — no session
 * starting     — scrcpy process spawned, not yet confirmed
 * mirroring    — no-control mirroring active
 * controlling  — interactive control active
 * disconnecting— operator-initiated stop in progress
 * disconnected — device lost / scrcpy exited unexpectedly
 * failed       — scrcpy failed to start
 * stopping     — internal stop transition
 * ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScrcpyStartRequest {
    pub serial: String,
    pub max_size: Option<u32>,
    pub max_fps: Option<u32>,
    pub bit_rate_mbps: Option<u32>,
    pub stay_awake: Option<bool>,
    pub control: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScrcpyStartResponse {
    pub session_id: String,
    pub serial: String,
    pub pid: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScrcpyStopRequest {
    pub session_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScrcpyStopResponse {
    pub session_id: String,
    pub stopped: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScrcpySessionInfo {
    pub session_id: String,
    pub serial: String,
    pub pid: u32,
    pub status: String,
    pub reason: Option<String>,
    pub started_at: String,
}

struct ScrcpySession {
    session_id: String,
    serial: String,
    pid: u32,
    child: Option<Child>,
    status: String,
    reason: Option<String>,
    started_at: String,
}

lazy_static! {
    static ref SCRCPY_SESSIONS: Mutex<HashMap<String, ScrcpySession>> = Mutex::new(HashMap::new());
}

const POLL_INTERVAL_SECS: u64 = 1;

/* ------------------------------------------------------------------ */
/* end_session — remove a session from the registry, reap its child,    */
/* and return the session info for event emission. The registry lock is */
/* held only while copying fields out; the (potentially blocking) child */
/* wait happens outside the lock.                                       */
/* ------------------------------------------------------------------ */

fn end_session(session_id: &str, status: &str, reason: Option<&str>) -> Option<ScrcpySessionInfo> {
    let (child, serial, pid, session_id_owned, started_at) = {
        let mut sessions = SCRCPY_SESSIONS.lock().ok()?;
        let mut sess = sessions.remove(session_id)?;
        (
            sess.child.take(),
            sess.serial.clone(),
            sess.pid,
            sess.session_id.clone(),
            sess.started_at.clone(),
        )
    };
    if let Some(mut child) = child {
        let _ = child.wait();
    }
    Some(ScrcpySessionInfo {
        session_id: session_id_owned,
        serial,
        pid,
        status: status.to_string(),
        reason: reason.map(|r| r.to_string()),
        started_at,
    })
}

/**
 * device_authorized — quick read-only check that the device is connected
 * and ADB-authorized. Uses getprop, which requires an authorized device.
 */
fn device_authorized(serial: &str) -> bool {
    run_adb(serial, &["getprop", "ro.product.model"]).is_ok()
}

/**
 * monitor_session — background watcher for a single scrcpy session. It
 * polls (1) whether the scrcpy child is still alive and (2) whether the
 * device remains ADB-authorized. On either loss it terminates scrcpy,
 * ends the session, and emits a disconnect event so the UI reflects the
 * real device state. It never auto-restarts a control session.
 */
fn monitor_session(app: AppHandle, session_id: String, serial: String, pid: u32, control: bool) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(POLL_INTERVAL_SECS));

        let device_gone = !device_authorized(&serial);
        let process_dead = !is_process_alive(pid);

        if process_dead {
            if let Some(info) =
                end_session(&session_id, "disconnected", Some("scrcpy process exited"))
            {
                let _ = crate::events::emit_with_handle(
                    &app,
                    &RuntimeEvent {
                        event: "phantom://device/mirroring-disconnected".into(),
                        timestamp: chrono::Utc::now().to_rfc3339(),
                        correlation_id: Some(session_id.clone()),
                        status: "disconnected".into(),
                        payload: serde_json::json!({
                            "session_id": session_id,
                            "serial": info.serial,
                            "pid": info.pid,
                            "control": control,
                            "reason": info.reason,
                            "correlation_id": session_id,
                        }),
                    },
                );
            }
            return;
        }

        if device_gone {
            terminate_process_tree(pid);
            if let Some(info) =
                end_session(&session_id, "disconnected", Some("device disconnected"))
            {
                let _ = crate::events::emit_with_handle(
                    &app,
                    &RuntimeEvent {
                        event: "phantom://device/mirroring-disconnected".into(),
                        timestamp: chrono::Utc::now().to_rfc3339(),
                        correlation_id: Some(session_id.clone()),
                        status: "disconnected".into(),
                        payload: serde_json::json!({
                            "session_id": session_id,
                            "serial": info.serial,
                            "pid": info.pid,
                            "control": control,
                            "reason": info.reason,
                            "correlation_id": session_id,
                        }),
                    },
                );
            }
            return;
        }
    });
}

/* ------------------------------------------------------------------ */
/* scrcpy_start — launch scrcpy for a specific device serial.           */
/* Prevents duplicate sessions for the same serial. Verifies the device */
/* is connected and authorized before starting, so there are no silent  */
/* or unintended session starts.                                        */
/* ------------------------------------------------------------------ */

#[tauri::command]
pub async fn scrcpy_start(
    app: AppHandle,
    req: ScrcpyStartRequest,
) -> PhantomResult<ScrcpyStartResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }

    // Refuse to start a session against a device that is not connected /
    // ADB-authorized — prevents silent or unintended session starts.
    if !device_authorized(&req.serial) {
        return Err(PhantomError::error(
            "scrcpy",
            &format!("device {} is not connected or ADB-authorized", req.serial),
        ));
    }

    // Prevent duplicate sessions for the same serial
    {
        let sessions = SCRCPY_SESSIONS.lock().map_err(|e| {
            PhantomError::error("scrcpy", &format!("session registry lock failed: {}", e))
        })?;
        for info in sessions.values() {
            if info.serial == req.serial {
                return Err(PhantomError::error(
                    "scrcpy",
                    &format!(
                        "session already active for device {} (session {})",
                        info.serial, info.session_id
                    ),
                ));
            }
        }
    }

    let session_id = format!("scrcpy-{}", uuid::Uuid::new_v4());

    let mut owned_args: Vec<String> = vec!["-s".to_string(), req.serial.clone()];

    if let Some(size) = req.max_size {
        if size > 0 {
            owned_args.push("--max-size".to_string());
            owned_args.push(size.to_string());
        }
    }
    if let Some(fps) = req.max_fps {
        if fps > 0 {
            owned_args.push("--max-fps".to_string());
            owned_args.push(fps.to_string());
        }
    }
    if let Some(bps) = req.bit_rate_mbps {
        if bps > 0 {
            owned_args.push("--video-bit-rate".to_string());
            owned_args.push(format!("{}M", bps));
        }
    }
    if req.stay_awake.unwrap_or(false) {
        owned_args.push("--stay-awake".to_string());
    }
    // Only add --no-control when interactive control is NOT requested
    if !req.control.unwrap_or(false) {
        owned_args.push("--no-control".to_string());
    }

    let arg_refs: Vec<&str> = owned_args.iter().map(|s| s.as_str()).collect();

    // Place scrcpy in its own process group (PGID == scrcpy PID) so that
    // termination signals only this isolated group.
    let mut scrcpy_cmd = std::process::Command::new("scrcpy");
    unsafe {
        scrcpy_cmd.pre_exec(move || {
            // SAFETY: setpgid(0, 0) puts the calling process (scrcpy) into
            // a new process group whose group ID is its own PID.
            let _ = unsafe { libc::setpgid(0, 0) };
            Ok(())
        });
    }

    let child = scrcpy_cmd
        .args(&arg_refs)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .stdin(Stdio::null())
        .spawn()
        .map_err(|e| PhantomError::error("scrcpy", &format!("failed to spawn scrcpy: {}", e)))?;

    let pid = child.id();
    let control = req.control.unwrap_or(false);
    let status = if control { "controlling" } else { "mirroring" }.to_string();

    // Register session and start the background disconnect monitor.
    let started_at = chrono::Utc::now().to_rfc3339();
    {
        let mut sessions = SCRCPY_SESSIONS.lock().map_err(|e| {
            PhantomError::error("scrcpy", &format!("session registry lock failed: {}", e))
        })?;
        sessions.insert(
            session_id.clone(),
            ScrcpySession {
                session_id: session_id.clone(),
                serial: req.serial.clone(),
                pid,
                child: Some(child),
                status: status.clone(),
                reason: None,
                started_at: started_at.clone(),
            },
        );
    }

    // Background monitor: detects child exit and device disconnection.
    monitor_session(
        app.clone(),
        session_id.clone(),
        req.serial.clone(),
        pid,
        control,
    );

    let _ = crate::events::emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://device/mirroring-started".into(),
            timestamp: started_at.clone(),
            correlation_id: Some(session_id.clone()),
            status: "started".into(),
            payload: serde_json::json!({
                "session_id": session_id,
                "serial": req.serial,
                "pid": pid,
                "control": control,
                "status": status,
                "correlation_id": session_id,
            }),
        },
    );

    Ok(ScrcpyStartResponse {
        session_id,
        serial: req.serial,
        pid,
    })
}

/* ------------------------------------------------------------------ */
/* scrcpy_stop — terminate an active scrcpy session by session ID.      */
/* Ends the session (reaps the child outside the registry lock) and     */
/* emits a mirroring-stopped event.                                     */
/* ------------------------------------------------------------------ */

#[tauri::command]
pub async fn scrcpy_stop(
    app: AppHandle,
    req: ScrcpyStopRequest,
) -> PhantomResult<ScrcpyStopResponse> {
    if req.session_id.is_empty() {
        return Err(PhantomError::invalid_input("session_id"));
    }

    let info = match end_session(&req.session_id, "stopped", Some("operator")) {
        Some(info) => info,
        None => {
            return Ok(ScrcpyStopResponse {
                session_id: req.session_id,
                stopped: false,
            })
        }
    };

    let _ = crate::events::emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://device/mirroring-stopped".into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            correlation_id: Some(req.session_id.clone()),
            status: "stopped".into(),
            payload: serde_json::json!({
                "session_id": req.session_id,
                "serial": info.serial,
                "pid": info.pid,
                "control": false,
                "reason": info.reason,
                "correlation_id": req.session_id,
            }),
        },
    );

    Ok(ScrcpyStopResponse {
        session_id: req.session_id,
        stopped: true,
    })
}

/* ------------------------------------------------------------------ */
/* scrcpy_list_sessions — return all active mirroring sessions with     */
/* their current status (mirroring / controlling / disconnected …).     */
/* ------------------------------------------------------------------ */

#[tauri::command]
pub async fn scrcpy_list_sessions() -> PhantomResult<Vec<ScrcpySessionInfo>> {
    let sessions = SCRCPY_SESSIONS.lock().map_err(|e| {
        PhantomError::error("scrcpy", &format!("session registry lock failed: {}", e))
    })?;
    Ok(sessions
        .values()
        .map(|s| ScrcpySessionInfo {
            session_id: s.session_id.clone(),
            serial: s.serial.clone(),
            pid: s.pid,
            status: s.status.clone(),
            reason: s.reason.clone(),
            started_at: s.started_at.clone(),
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn session_registry_starts_empty() {
        let sessions = SCRCPY_SESSIONS.lock().unwrap();
        assert_eq!(sessions.len(), 0);
    }

    #[test]
    fn end_session_removes_and_reaps() {
        let session_id = "scrcpy-test".to_string();
        let serial = "test-serial".to_string();
        // Spawn a short-lived process to act as the scrcpy child.
        let mut cmd = std::process::Command::new("sleep");
        cmd.arg("0.2");
        cmd.stdout(Stdio::piped());
        cmd.stderr(Stdio::piped());
        let child = cmd.spawn().expect("spawn sleep");
        let pid = child.id();

        {
            let mut sessions = SCRCPY_SESSIONS.lock().unwrap();
            sessions.insert(
                session_id.clone(),
                ScrcpySession {
                    session_id: session_id.clone(),
                    serial,
                    pid,
                    child: Some(child),
                    status: "mirroring".to_string(),
                    reason: None,
                    started_at: chrono::Utc::now().to_rfc3339(),
                },
            );
        }

        let info = end_session(&session_id, "stopped", Some("operator"));
        assert!(info.is_some());
        let info = info.unwrap();
        assert_eq!(info.status, "stopped");
        assert_eq!(info.reason.as_deref(), Some("operator"));

        // Session must no longer be present (no duplicate / stale reference).
        let sessions = SCRCPY_SESSIONS.lock().unwrap();
        assert!(!sessions.contains_key(&session_id));
    }
}
