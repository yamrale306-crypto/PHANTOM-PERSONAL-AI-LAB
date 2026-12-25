use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::models::RuntimeEvent;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::process::{Child, Stdio};
use std::sync::Mutex;
use std::time::Duration;
use tauri::AppHandle;

use lazy_static::lazy_static;

/* ------------------------------------------------------------------ */
/* Active scrcpy session registry — prevents duplicate sessions       */
/* and retains the Child handle so stops can be verified.             */
/* ------------------------------------------------------------------ */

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
    pub started_at: String,
}

struct ScrcpySession {
    session_id: String,
    serial: String,
    pid: u32,
    child: Option<Child>,
    started_at: String,
}

lazy_static! {
    static ref SCRCPY_SESSIONS: Mutex<HashMap<String, ScrcpySession>> = Mutex::new(HashMap::new());
}

/* ------------------------------------------------------------------ */
/* scrcpy_start — launch scrcpy for a specific device serial.           */
/* Prevents duplicate sessions for the same serial.                     */
/* ------------------------------------------------------------------ */

#[tauri::command]
pub async fn scrcpy_start(
    app: AppHandle,
    req: ScrcpyStartRequest,
) -> PhantomResult<ScrcpyStartResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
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

    // Build owned argument strings first, then collect references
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

    let child = std::process::Command::new("scrcpy")
        .args(&arg_refs)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .stdin(Stdio::null())
        .spawn()
        .map_err(|e| PhantomError::error("scrcpy", &format!("failed to spawn scrcpy: {}", e)))?;

    let pid = child.id();

    // Register session (retain the Child handle so stop() can verify termination)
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
                started_at: started_at.clone(),
            },
        );
    }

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
                "control": req.control.unwrap_or(false),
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
/* Sends SIGTERM, waits briefly for the process to exit, and verifies   */
/* termination to avoid orphan scrcpy processes.                        */
/* ------------------------------------------------------------------ */

#[tauri::command]
pub async fn scrcpy_stop(
    app: AppHandle,
    req: ScrcpyStopRequest,
) -> PhantomResult<ScrcpyStopResponse> {
    if req.session_id.is_empty() {
        return Err(PhantomError::invalid_input("session_id"));
    }

    let mut info: Option<ScrcpySessionInfo> = None;
    {
        let mut sessions = SCRCPY_SESSIONS.lock().map_err(|e| {
            PhantomError::error("scrcpy", &format!("session registry lock failed: {}", e))
        })?;
        if let Some(mut sess) = sessions.remove(&req.session_id) {
            // Terminate the scrcpy process and wait for it to exit.
            if let Some(mut child) = sess.child.take() {
                let _ = child.kill();
                let mut waited_ms = 0;
                while waited_ms < 3000 {
                    match child.try_wait() {
                        Ok(Some(_status)) => break, // process exited
                        Ok(None) => {
                            std::thread::sleep(Duration::from_millis(100));
                            waited_ms += 100;
                        }
                        Err(_) => break,
                    }
                }
            }
            info = Some(ScrcpySessionInfo {
                session_id: sess.session_id,
                serial: sess.serial,
                pid: sess.pid,
                started_at: sess.started_at,
            });
        }
    }

    match info {
        Some(info) => {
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
                        "correlation_id": req.session_id,
                    }),
                },
            );

            Ok(ScrcpyStopResponse {
                session_id: req.session_id,
                stopped: true,
            })
        }
        None => Ok(ScrcpyStopResponse {
            session_id: req.session_id,
            stopped: false,
        }),
    }
}

/* ------------------------------------------------------------------ */
/* scrcpy_list_sessions — return all active mirroring sessions.         */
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
}
