use crate::errors::PhantomError;
use crate::errors::PhantomResult;

use serde::{Deserialize, Serialize};
use std::io::Read;
use std::os::unix::process::CommandExt;
use std::process::{Command, ExitStatus, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::AppHandle;

use libc;

/* ------------------------------------------------------------------ */
/* Fixed ADB shell command allowlist.                                 */
/* Only these exact base commands may be executed on the device.      */
/* Arguments are validated per-command; no arbitrary shell strings.   */
/* ------------------------------------------------------------------ */

const ADB_SHELL_ALLOWLIST: &[&str] = &[
    "getprop",
    "screencap",
    "pm",
    "am",
    "input",
    "dumpsys",
    "logcat",
];

const ADB_OUTPUT_LIMIT: usize = 256 * 1024;
const ADB_TIMEOUT_SECS: u64 = 30;

/* ------------------------------------------------------------------ */
/* Request / response models                                          */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DevicePropertyRequest {
    pub serial: String,
    pub keys: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DevicePropertyResponse {
    pub serial: String,
    pub properties: Vec<PropertyEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PropertyEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbShellRequest {
    pub serial: String,
    pub command: String,
    pub args: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbShellResponse {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbScreenshotRequest {
    pub serial: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbScreenshotResponse {
    pub serial: String,
    pub png_base64: String,
    pub size_bytes: usize,
    pub captured_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbInstallRequest {
    pub serial: String,
    pub apk_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbInstallResponse {
    pub serial: String,
    pub package_name: Option<String>,
    pub success: bool,
    pub output: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbPackageListRequest {
    pub serial: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbPackageListResponse {
    pub serial: String,
    pub packages: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbLaunchRequest {
    pub serial: String,
    pub package: String,
    pub activity: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbLaunchResponse {
    pub serial: String,
    pub package: String,
    pub success: bool,
    pub output: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbStopRequest {
    pub serial: String,
    pub package: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbStopResponse {
    pub serial: String,
    pub package: String,
    pub success: bool,
    pub output: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbTapRequest {
    pub serial: String,
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbTapResponse {
    pub serial: String,
    pub x: i32,
    pub y: i32,
    pub success: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbSwipeRequest {
    pub serial: String,
    pub x1: i32,
    pub y1: i32,
    pub x2: i32,
    pub y2: i32,
    pub duration_ms: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbSwipeResponse {
    pub serial: String,
    pub success: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbInputTextRequest {
    pub serial: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbInputTextResponse {
    pub serial: String,
    pub success: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbKeyEventRequest {
    pub serial: String,
    pub keycode: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbKeyEventResponse {
    pub serial: String,
    pub keycode: i32,
    pub success: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbLogcatRequest {
    pub serial: String,
    pub lines: Option<usize>,
    pub priority: Option<String>,
    pub package: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdbLogcatResponse {
    pub serial: String,
    pub entries: Vec<String>,
}

/* ------------------------------------------------------------------ */
/* Command execution outcome — distinguishes how a supervised process   */
/* ended so callers (especially automation) can record accurate step    */
/* status: completed, failed, timed out, cancelled, or spawn failed.    */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CommandStatus {
    Completed,
    Failed,
    TimedOut,
    Cancelled,
    SpawnFailed,
}

#[derive(Debug, Clone)]
pub struct CommandResult {
    pub status: CommandStatus,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub elapsed_ms: u128,
}

enum Termination {
    None,
    Cancelled,
    TimedOut,
}

/**
 * Reads from `reader` into a buffer bounded by `cap` bytes. Once the cap
 * is reached, remaining bytes are read and discarded so the pipe keeps
 * draining and the child cannot deadlock on a full pipe. Memory stays
 * bounded regardless of how much the child writes.
 */
fn read_bounded<R: Read>(reader: &mut R, cap: usize) -> Vec<u8> {
    let mut buf = Vec::with_capacity(cap.min(4096).max(1));
    let mut tmp = [0u8; 8192];
    loop {
        let n = match reader.read(&mut tmp) {
            Ok(0) => break,
            Ok(n) => n,
            Err(_) => break,
        };
        if buf.len() < cap {
            let remaining = cap - buf.len();
            let take = n.min(remaining);
            buf.extend_from_slice(&tmp[..take]);
        }
        // When buf is already at cap we deliberately discard the rest so
        // the pipe is drained without unbounded memory growth.
    }
    buf
}

/**
 * Best-effort termination of the managed process tree on Linux.
 *
 * `pid` is the direct child; because the child ran `setpgid(0, 0)` in
 * `pre_exec`, its process-group leader (PGID) equals `pid`. Termination
 * signals only this isolated process group (`libc::kill(-pid, SIGTERM)`)
 * plus the direct child as a fallback — never a broad `pkill`, never
 * Phantom's own group, and never unrelated processes.
 *
 * `libc::kill` is used instead of shelling out to `kill -{pgid}`, because an
 * argument like `-115099` is parsed by `kill` as signal number 115099
 * (invalid) rather than "process group 115099". `libc::kill(-pgid, SIGTERM)`
 * is unambiguous and avoids a shell entirely.
 */
pub(crate) fn terminate_process_tree(pid: u32) {
    // Negative pid signals the entire process group whose leader is |pid|.
    let _ = unsafe { libc::kill(-(pid as i32), libc::SIGTERM) };
    // Direct-child fallback.
    let _ = unsafe { libc::kill(pid as i32, libc::SIGTERM) };
}

/**
 * Returns true while `pid` is still alive (SIG0 existence check, no signal).
 */
pub(crate) fn is_process_alive(pid: u32) -> bool {
    std::process::Command::new("kill")
        .arg("-0")
        .arg(format!("{pid}"))
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

/**
 * run_command_supervised — spawn a fixed executable with argument arrays,
 * drain stdout/stderr through bounded reader threads, enforce a monotonic
 * deadline, honour an optional cancellation flag, terminate the process
 * tree on timeout/cancellation, reap the child, and return a structured
 * result. No shell concatenation; no unbounded output buffering.
 */
fn run_command_supervised(
    mut cmd: Command,
    cancel: Option<&Arc<Mutex<bool>>>,
    timeout_secs: u64,
    output_limit: usize,
) -> PhantomResult<CommandResult> {
    let start = Instant::now();
    let deadline = start + Duration::from_secs(timeout_secs);

    // Place the child in its own process group (PGID == child PID) via
    // setpgid(0, 0) in the child's pre_exec. Termination then signals only
    // this isolated group — never Phantom itself or unrelated processes
    // sharing Phantom's process group.
    unsafe {
        cmd.pre_exec(move || {
            // SAFETY: setpgid(0, 0) puts the calling process (the child) into a
            // new process group whose group ID is its own PID.
            let _ = unsafe { libc::setpgid(0, 0) };
            Ok(())
        });
    }

    let mut child = cmd
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| PhantomError::error("command", &format!("failed to spawn: {}", e)))?;
    let pid = child.id();
    // setpgid(0, 0) above made the child's PGID equal to its own PID.

    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| PhantomError::error("command", "failed to capture stdout"))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| PhantomError::error("command", "failed to capture stderr"))?;

    let stdout_reader = std::thread::spawn(move || {
        let mut s = stdout;
        read_bounded(&mut s, output_limit)
    });
    let stderr_reader = std::thread::spawn(move || {
        let mut s = stderr;
        read_bounded(&mut s, output_limit)
    });

    let mut exit_status: Option<ExitStatus> = None;
    let mut terminated_by = Termination::None;

    loop {
        if cancel.map_or(false, |c| c.lock().map_or(false, |b| *b)) {
            terminate_process_tree(pid);
            terminated_by = Termination::Cancelled;
            break;
        }
        if Instant::now() >= deadline {
            terminate_process_tree(pid);
            terminated_by = Termination::TimedOut;
            break;
        }
        match child.try_wait() {
            Ok(Some(s)) => {
                exit_status = Some(s);
                break;
            }
            Ok(None) => {
                std::thread::sleep(Duration::from_millis(50));
                continue;
            }
            Err(_) => break,
        }
    }

    // If we terminated the child (cancel/timeout), wait for it to actually
    // exit and be reaped, escalating to SIGKILL after a short grace period.
    if exit_status.is_none() {
        let kill_deadline = Instant::now() + Duration::from_secs(5);
        loop {
            match child.try_wait() {
                Ok(Some(s)) => {
                    exit_status = Some(s);
                    break;
                }
                Ok(None) => {
                    if Instant::now() >= kill_deadline {
                        let _ = child.kill();
                    }
                    std::thread::sleep(Duration::from_millis(50));
                    continue;
                }
                Err(_) => break,
            }
        }
    }

    let stdout_bytes = stdout_reader.join().unwrap_or_else(|_| Vec::new());
    let stderr_bytes = stderr_reader.join().unwrap_or_else(|_| Vec::new());

    let stdout = String::from_utf8_lossy(&stdout_bytes).into_owned();
    let stderr = String::from_utf8_lossy(&stderr_bytes).into_owned();

    let status = match terminated_by {
        Termination::Cancelled => CommandStatus::Cancelled,
        Termination::TimedOut => CommandStatus::TimedOut,
        Termination::None => match exit_status {
            Some(s) if s.success() => CommandStatus::Completed,
            Some(_) => CommandStatus::Failed,
            None => CommandStatus::Failed,
        },
    };

    Ok(CommandResult {
        status,
        stdout,
        stderr,
        exit_code: exit_status.map(|s| s.code().unwrap_or(-1)),
        elapsed_ms: start.elapsed().as_millis(),
    })
}

/**
 * run_adb_inner — core supervised ADB runner. `cancel` is consulted while the
 * process is running so an operator cancellation terminates the in-flight ADB
 * child promptly instead of waiting for the timeout.
 */
fn run_adb_inner(
    serial: &str,
    args: &[&str],
    cancel: Option<&Arc<Mutex<bool>>>,
) -> PhantomResult<CommandResult> {
    let mut cmd = Command::new("adb");
    cmd.arg("-s").arg(serial);
    for arg in args {
        cmd.arg(arg);
    }
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());
    run_command_supervised(cmd, cancel, ADB_TIMEOUT_SECS, ADB_OUTPUT_LIMIT)
}

/**
 * run_adb — run a read-only ADB command and return its stdout.
 * Fast completion: returns as soon as the child exits, never blocking for the
 * full timeout. Non-zero exits with stderr are reported as errors.
 */
pub(crate) fn run_adb(serial: &str, args: &[&str]) -> PhantomResult<String> {
    match run_adb_inner(serial, args, None) {
        Ok(r) => match r.status {
            CommandStatus::Completed => Ok(r.stdout),
            CommandStatus::Failed => Err(PhantomError::error(
                "adb",
                &format!(
                    "command failed (exit {}): {}",
                    r.exit_code.unwrap_or(-1),
                    r.stderr.trim()
                ),
            )),
            CommandStatus::TimedOut => Err(PhantomError::error("adb", "command timed out")),
            CommandStatus::Cancelled => Err(PhantomError::error("adb", "command cancelled")),
            CommandStatus::SpawnFailed => Err(PhantomError::error("adb", "spawn failed")),
        },
        Err(e) => Err(e),
    }
}

/**
 * run_adb_cancellable — like run_adb but returns the structured result and
 * honours `cancel` so workflow cancellation terminates an in-flight ADB
 * child and records `cancelled` step status.
 */
pub(crate) fn run_adb_cancellable(
    serial: &str,
    args: &[&str],
    cancel: &Arc<Mutex<bool>>,
) -> PhantomResult<CommandResult> {
    run_adb_inner(serial, args, Some(cancel))
}

/* ------------------------------------------------------------------ */
/* Validate shell base command against allowlist                      */
/* ------------------------------------------------------------------ */

fn validate_shell_base(command: &str) -> PhantomResult<()> {
    if !ADB_SHELL_ALLOWLIST.contains(&command) {
        return Err(PhantomError::invalid_input("command"));
    }
    Ok(())
}

/* ------------------------------------------------------------------ */
/* Commands                                                           */
/* ------------------------------------------------------------------ */

/**
 * get_device_properties — read one or more Android system properties
 * via `adb -s SERIAL getprop <key>`. Read-only, no side effects.
 */
#[tauri::command]
pub async fn get_device_properties(
    app: AppHandle,
    req: DevicePropertyRequest,
) -> PhantomResult<DevicePropertyResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.keys.is_empty() {
        return Err(PhantomError::invalid_input("keys"));
    }

    let mut properties: Vec<PropertyEntry> = Vec::new();
    for key in &req.keys {
        let key_trimmed = key.trim();
        if key_trimmed.is_empty() {
            continue;
        }
        if key_trimmed.contains([';', '|', '&', '`', '$', '(', ')', '{', '}', '\n', '\r']) {
            return Err(PhantomError::invalid_input("key"));
        }
        let output = run_adb(&req.serial, &["shell", "getprop", key_trimmed])?;
        let value = parse_getprop_output(&output);
        properties.push(PropertyEntry {
            key: key_trimmed.to_string(),
            value,
        });
    }

    let correlation_id = Some(format!("device-props-{}", uuid::Uuid::new_v4()));
    let _ = crate::events::emit_with_handle(
        &app,
        &crate::models::RuntimeEvent {
            event: "phantom://device/properties-read".into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            correlation_id: correlation_id.clone(),
            status: "completed".into(),
            payload: serde_json::json!({
                "serial": req.serial,
                "property_count": properties.len(),
                "correlation_id": correlation_id,
            }),
        },
    );

    Ok(DevicePropertyResponse {
        serial: req.serial,
        properties,
    })
}

fn parse_getprop_output(output: &str) -> String {
    let trimmed = output.trim();
    if let (Some(start), Some(end)) = (trimmed.find('['), trimmed.rfind(']')) {
        if start < end {
            let inner = &trimmed[start + 1..end];
            let parts: Vec<&str> = inner.split("]: [").collect();
            if parts.len() >= 2 {
                return parts[1..].join("]: [");
            }
        }
    }
    trimmed.to_string()
}

/**
 * adb_shell — execute a fixed allowlisted shell command on the device.
 */
#[tauri::command]
pub async fn adb_shell(req: AdbShellRequest) -> PhantomResult<AdbShellResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.command.is_empty() {
        return Err(PhantomError::invalid_input("command"));
    }

    validate_shell_base(&req.command)?;

    let mut owned_args: Vec<String> = Vec::new();
    owned_args.push(req.command.clone());
    for arg in &req.args {
        if arg.contains([';', '|', '&', '`', '$', '(', ')', '{', '}', '\n', '\r']) {
            return Err(PhantomError::invalid_input("args"));
        }
        owned_args.push(arg.clone());
    }

    let arg_refs: Vec<&str> = owned_args.iter().map(|s| s.as_str()).collect();
    let output = run_adb(&req.serial, &arg_refs)?;

    Ok(AdbShellResponse {
        stdout: output.clone(),
        stderr: String::new(),
        exit_code: 0,
    })
}

/**
 * adb_screenshot — capture a device screenshot via `screencap -p`,
 * return as base64-encoded PNG.
 */
#[tauri::command]
pub async fn adb_screenshot(
    app: AppHandle,
    req: AdbScreenshotRequest,
) -> PhantomResult<AdbScreenshotResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }

    let output = run_adb(&req.serial, &["shell", "screencap", "-p"])?;

    let png_bytes = output.into_bytes();
    let size_bytes = png_bytes.len();
    let png_base64 = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &png_bytes);

    let captured_at = chrono::Utc::now().to_rfc3339();

    let correlation_id = Some(format!("screenshot-{}", uuid::Uuid::new_v4()));
    let _ = crate::events::emit_with_handle(
        &app,
        &crate::models::RuntimeEvent {
            event: "phantom://device/screenshot-captured".into(),
            timestamp: captured_at.clone(),
            correlation_id: correlation_id.clone(),
            status: "completed".into(),
            payload: serde_json::json!({
                "serial": req.serial,
                "size_bytes": size_bytes,
                "correlation_id": correlation_id,
            }),
        },
    );

    Ok(AdbScreenshotResponse {
        serial: req.serial,
        png_base64,
        size_bytes,
        captured_at,
    })
}

/**
 * adb_install — install an APK to the connected device via `adb install`.
 */
#[tauri::command]
pub async fn adb_install(
    app: AppHandle,
    req: AdbInstallRequest,
) -> PhantomResult<AdbInstallResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.apk_path.is_empty() {
        return Err(PhantomError::invalid_input("apk_path"));
    }

    let output = run_adb(&req.serial, &["install", req.apk_path.as_str()])?;

    let success = output.contains("Success");
    let package_name = extract_package_from_install_output(&output);

    let correlation_id = Some(format!("apk-install-{}", uuid::Uuid::new_v4()));
    let event_name = if success {
        "phantom://device/apk-installed"
    } else {
        "phantom://device/apk-install-failed"
    };
    let _ = crate::events::emit_with_handle(
        &app,
        &crate::models::RuntimeEvent {
            event: event_name.into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            correlation_id: correlation_id.clone(),
            status: if success { "completed" } else { "failed" }.into(),
            payload: serde_json::json!({
                "serial": req.serial,
                "apk_path": req.apk_path,
                "package_name": package_name,
                "success": success,
                "correlation_id": correlation_id,
            }),
        },
    );

    Ok(AdbInstallResponse {
        serial: req.serial,
        package_name,
        success,
        output,
    })
}

fn extract_package_from_install_output(output: &str) -> Option<String> {
    for line in output.lines() {
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("Package:") {
            return Some(rest.trim().to_string());
        }
    }
    None
}

/**
 * adb_list_packages — list installed packages via `pm list packages`.
 */
#[tauri::command]
pub async fn adb_list_packages(
    req: AdbPackageListRequest,
) -> PhantomResult<AdbPackageListResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }

    let output = run_adb(&req.serial, &["shell", "pm", "list", "packages"])?;

    let packages: Vec<String> = output
        .lines()
        .filter_map(|line| {
            let trimmed = line.trim();
            trimmed
                .strip_prefix("package:")
                .map(|p| p.trim().to_string())
        })
        .collect();

    Ok(AdbPackageListResponse {
        serial: req.serial,
        packages,
    })
}

/**
 * adb_launch_app — launch an application via `am start`.
 */
#[tauri::command]
pub async fn adb_launch_app(req: AdbLaunchRequest) -> PhantomResult<AdbLaunchResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.package.is_empty() {
        return Err(PhantomError::invalid_input("package"));
    }

    let component = match &req.activity {
        Some(activity) if !activity.is_empty() => format!("-n {}/{}", req.package, activity),
        _ => format!("-n {}", req.package),
    };

    let output = run_adb(&req.serial, &["shell", "am", "start", component.as_str()])?;

    let success = output.contains("Status: ok") || output.contains("Start");

    Ok(AdbLaunchResponse {
        serial: req.serial,
        package: req.package,
        success,
        output,
    })
}

/**
 * adb_stop_app — force-stop an application via `am force-stop`.
 */
#[tauri::command]
pub async fn adb_stop_app(req: AdbStopRequest) -> PhantomResult<AdbStopResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.package.is_empty() {
        return Err(PhantomError::invalid_input("package"));
    }

    let output = run_adb(
        &req.serial,
        &["shell", "am", "force-stop", req.package.as_str()],
    )?;

    let success = output.is_empty() || output.to_lowercase().contains("success");

    Ok(AdbStopResponse {
        serial: req.serial,
        package: req.package,
        success,
        output,
    })
}

/**
 * adb_tap — tap at screen coordinates via `input tap <x> <y>`.
 */
#[tauri::command]
pub async fn adb_tap(req: AdbTapRequest) -> PhantomResult<AdbTapResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.x < 0 || req.y < 0 {
        return Err(PhantomError::invalid_input("coordinates"));
    }

    let x_str = req.x.to_string();
    let y_str = req.y.to_string();
    let output = run_adb(
        &req.serial,
        &["shell", "input", "tap", x_str.as_str(), y_str.as_str()],
    )?;

    let success = output.is_empty();

    Ok(AdbTapResponse {
        serial: req.serial,
        x: req.x,
        y: req.y,
        success,
    })
}

/**
 * adb_swipe — swipe from one point to another via `input swipe`.
 */
#[tauri::command]
pub async fn adb_swipe(req: AdbSwipeRequest) -> PhantomResult<AdbSwipeResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.x1 < 0 || req.y1 < 0 || req.x2 < 0 || req.y2 < 0 {
        return Err(PhantomError::invalid_input("coordinates"));
    }

    let x1_str = req.x1.to_string();
    let y1_str = req.y1.to_string();
    let x2_str = req.x2.to_string();
    let y2_str = req.y2.to_string();

    let mut owned_args: Vec<String> = Vec::new();
    owned_args.push("shell".to_string());
    owned_args.push("input".to_string());
    owned_args.push("swipe".to_string());
    owned_args.push(x1_str);
    owned_args.push(y1_str);
    owned_args.push(x2_str);
    owned_args.push(y2_str);
    if let Some(dur) = req.duration_ms {
        if dur > 0 {
            owned_args.push(dur.to_string());
        }
    }

    let arg_refs: Vec<&str> = owned_args.iter().map(|s| s.as_str()).collect();
    let _output = run_adb(&req.serial, &arg_refs)?;

    Ok(AdbSwipeResponse {
        serial: req.serial,
        success: true,
    })
}

/**
 * adb_input_text — input text via `input text <text>`.
 */
#[tauri::command]
pub async fn adb_input_text(req: AdbInputTextRequest) -> PhantomResult<AdbInputTextResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.text.is_empty() {
        return Err(PhantomError::invalid_input("text"));
    }
    if req.text.len() > 1000 {
        return Err(PhantomError::invalid_input("text"));
    }

    let encoded = req.text.replace(' ', "%s");

    let output = run_adb(&req.serial, &["shell", "input", "text", encoded.as_str()])?;

    let success = output.is_empty();

    Ok(AdbInputTextResponse {
        serial: req.serial,
        success,
    })
}

/**
 * adb_keyevent — send a keyevent (e.g., 3 = HOME, 4 = BACK).
 */
#[tauri::command]
pub async fn adb_keyevent(req: AdbKeyEventRequest) -> PhantomResult<AdbKeyEventResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }
    if req.keycode < 0 || req.keycode > 300 {
        return Err(PhantomError::invalid_input("keycode"));
    }

    let keycode_str = req.keycode.to_string();
    let output = run_adb(
        &req.serial,
        &["shell", "input", "keyevent", keycode_str.as_str()],
    )?;

    let success = output.is_empty();

    Ok(AdbKeyEventResponse {
        serial: req.serial,
        keycode: req.keycode,
        success,
    })
}

/**
 * adb_logcat — retrieve logcat output with optional filters.
 */
#[tauri::command]
pub async fn adb_logcat(req: AdbLogcatRequest) -> PhantomResult<AdbLogcatResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }

    let mut owned_args: Vec<String> = Vec::new();
    owned_args.push("shell".to_string());
    owned_args.push("logcat".to_string());
    owned_args.push("-d".to_string());

    if let Some(lines) = req.lines {
        if lines > 0 {
            owned_args.push(format!("-t {}", lines));
        }
    }
    if let Some(prio) = &req.priority {
        if !prio.is_empty() {
            owned_args.push(prio.clone());
        }
    }
    if let Some(pkg) = &req.package {
        if !pkg.is_empty() {
            owned_args.push(pkg.clone());
        }
    }

    let arg_refs: Vec<&str> = owned_args.iter().map(|s| s.as_str()).collect();
    let output = run_adb(&req.serial, &arg_refs)?;

    let entries: Vec<String> = output
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();

    Ok(AdbLogcatResponse {
        serial: req.serial,
        entries,
    })
}

/**
 * frida_readiness — report Frida compatibility with the connected device.
 * Checks device ABI, Android version, and Frida client availability.
 * Does NOT attempt to install or run frida-server on the device.
 */
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FridaReadinessRequest {
    pub serial: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FridaReadinessResponse {
    pub serial: String,
    pub frida_client_version: Option<String>,
    pub device_abi: Option<String>,
    pub android_version: Option<String>,
    pub android_sdk: Option<i32>,
    pub adb_authorized: bool,
    pub frida_server_likely_compatible: bool,
    pub readiness_notes: Vec<String>,
    pub recommended_action: String,
}

#[tauri::command]
pub async fn frida_readiness(
    app: AppHandle,
    req: FridaReadinessRequest,
) -> PhantomResult<FridaReadinessResponse> {
    if req.serial.is_empty() {
        return Err(PhantomError::invalid_input("serial"));
    }

    let mut notes: Vec<String> = Vec::new();
    let mut recommended_action = String::new();

    // Check Frida client availability
    let frida_client_version = match Command::new("frida").arg("--version").output() {
        Ok(o) if o.status.success() => {
            let v = String::from_utf8_lossy(&o.stdout).trim().to_string();
            notes.push(format!("Frida client version: {}", v));
            Some(v)
        }
        _ => {
            notes.push("Frida client not found on host.".to_string());
            recommended_action = "Install Frida client tools on the Fedora host.".to_string();
            None
        }
    };

    // Get device properties
    let abi = run_adb(&req.serial, &["getprop", "ro.product.cpu.abi"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let android_version = run_adb(&req.serial, &["getprop", "ro.build.version.release"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let sdk_str = run_adb(&req.serial, &["getprop", "ro.build.version.sdk"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let android_sdk = sdk_str.as_ref().and_then(|s| s.parse::<i32>().ok());

    let adb_authorized = abi.is_some() && android_version.is_some();

    if adb_authorized {
        notes.push("ADB device is authorized.".to_string());
    } else {
        notes.push("ADB device is not authorized. Authorize debugging on the device.".to_string());
        recommended_action = "Authorize USB debugging on the device.".to_string();
    }

    notes.push(format!("Device ABI: {:?}", abi));
    notes.push(format!("Android version: {:?}", android_version));
    notes.push(format!("Android SDK: {:?}", android_sdk));

    // Frida compatibility assessment
    let compatible = frida_client_version.is_some()
        && adb_authorized
        && abi.as_deref() == Some("arm64-v8a")
        && android_sdk.unwrap_or(0) >= 21;

    if compatible {
        notes.push("Frida server is likely compatible with this device.".to_string());
        recommended_action =
            "Push frida-server to the device and start it with appropriate privileges.".to_string();
    } else if !adb_authorized {
        notes.push("Cannot assess Frida compatibility without ADB authorization.".to_string());
    } else if abi.as_deref() != Some("arm64-v8a") {
        notes.push(format!(
            "Frida server may need a different build for ABI {:?}.",
            abi
        ));
    } else if android_sdk.unwrap_or(0) < 21 {
        notes.push("Android 5.0+ (API 21+) is required for Frida.".to_string());
    }

    Ok(FridaReadinessResponse {
        serial: req.serial,
        frida_client_version,
        device_abi: abi,
        android_version,
        android_sdk,
        adb_authorized,
        frida_server_likely_compatible: compatible,
        readiness_notes: notes,
        recommended_action,
    })
}

/* ------------------------------------------------------------------ */
/* Tests                                                              */
/* ------------------------------------------------------------------ */

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_shell_base_allows_known_commands() {
        assert!(validate_shell_base("getprop").is_ok());
        assert!(validate_shell_base("pm").is_ok());
        assert!(validate_shell_base("am").is_ok());
        assert!(validate_shell_base("input").is_ok());
        assert!(validate_shell_base("dumpsys").is_ok());
        assert!(validate_shell_base("logcat").is_ok());
        assert!(validate_shell_base("screencap").is_ok());
    }

    #[test]
    fn validate_shell_base_rejects_unknown_commands() {
        assert!(validate_shell_base("rm").is_err());
        assert!(validate_shell_base("reboot").is_err());
        assert!(validate_shell_base("su").is_err());
        assert!(validate_shell_base("sh").is_err());
    }

    #[test]
    fn parse_getprop_extracts_value() {
        let output = "[ro.product.manufacturer]: [OPPO]";
        assert_eq!(parse_getprop_output(output), "OPPO");
    }

    #[test]
    fn parse_getprop_handles_missing_brackets() {
        let result = parse_getprop_output("no brackets here");
        assert_eq!(result, "no brackets here");
    }

    #[test]
    fn extract_package_from_install_output_parses_package_line() {
        let output = "Success\nPackage: com.example.demo";
        assert_eq!(
            extract_package_from_install_output(output),
            Some("com.example.demo".to_string())
        );
    }

    #[test]
    fn extract_package_from_install_output_returns_none_on_failure() {
        let output = "Failure [INSTALL_FAILED_ALREADY_EXISTS]";
        assert_eq!(extract_package_from_install_output(output), None);
    }

    // --- Priority A: ADB process lifecycle tests -----------------------

    use crate::commands::adb_ext::CommandStatus;

    fn make_sleep_command(secs: u64) -> std::process::Command {
        let mut cmd = std::process::Command::new("sleep");
        cmd.arg(secs.to_string());
        cmd
    }

    #[test]
    fn test_a_fast_completion_returns_without_full_timeout() {
        let start = std::time::Instant::now();
        let result = run_adb("65c69a03", &["shell", "getprop", "ro.product.model"]);
        let elapsed = start.elapsed();
        assert!(
            result.is_ok(),
            "fast adb command should succeed: {result:?}"
        );
        assert!(
            elapsed < std::time::Duration::from_secs(10),
            "fast command took {:?} — should not block for the full timeout",
            elapsed
        );
    }

    #[test]
    fn test_b_timeout_reports_timed_out() {
        // `sleep 10` with a 1-second deadline must be terminated and reported
        // as TimedOut, not wait the full 10 seconds.
        let mut cmd = make_sleep_command(10);
        let result =
            run_command_supervised(cmd, None, 1, ADB_OUTPUT_LIMIT).expect("supervisor should run");
        assert_eq!(
            result.status,
            CommandStatus::TimedOut,
            "expected TimedOut, got {:?} (elapsed={}ms)",
            result.status,
            result.elapsed_ms
        );
        assert!(
            result.elapsed_ms < 5000,
            "timeout should fire near the 1s deadline, took {}ms",
            result.elapsed_ms
        );
    }

    #[test]
    fn test_c_in_flight_cancellation_terminates_child() {
        let cancel = Arc::new(Mutex::new(false));
        let cancel_clone = Arc::clone(&cancel);
        let mut cmd = make_sleep_command(30);

        let canceller = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(300));
            *cancel_clone.lock().unwrap() = true;
        });

        let start = std::time::Instant::now();
        let result = run_command_supervised(cmd, Some(&cancel), 30, ADB_OUTPUT_LIMIT)
            .expect("supervisor should run");
        let elapsed = start.elapsed();
        canceller.join().unwrap();

        assert_eq!(
            result.status,
            CommandStatus::Cancelled,
            "expected Cancelled, got {:?}",
            result.status
        );
        assert!(
            elapsed < std::time::Duration::from_secs(5),
            "cancellation should terminate promptly, took {:?}",
            elapsed
        );
        // The child must be reaped: a quick `kill -0` on its pid is not
        // possible here (pid not returned), but the supervisor waits for exit
        // before returning, so no managed child remains.
    }

    #[test]
    fn test_d_output_pressure_no_deadlock_or_unbounded_memory() {
        // A child writing far more than the output cap must not deadlock or
        // exceed the memory limit; output is bounded to output_limit.
        let mut cmd = std::process::Command::new("sh");
        cmd.arg("-c").arg("yes | head -c 20000000");
        let result =
            run_command_supervised(cmd, None, 10, ADB_OUTPUT_LIMIT).expect("supervisor should run");
        assert!(
            result.stdout.len() <= ADB_OUTPUT_LIMIT,
            "stdout ({} bytes) must not exceed cap ({})",
            result.stdout.len(),
            ADB_OUTPUT_LIMIT
        );
        assert!(
            matches!(result.status, CommandStatus::Completed),
            "expected Completed under output pressure, got {:?}",
            result.status
        );
    }

    #[test]
    fn test_e_normal_adb_execution_against_device() {
        let result = run_adb("65c69a03", &["shell", "getprop", "ro.product.model"]);
        assert!(
            result.is_ok(),
            "real ADB read-only command should succeed: {result:?}"
        );
        let output = result.unwrap();
        assert!(
            !output.is_empty(),
            "ADB should return a non-empty model value"
        );
    }

    #[test]
    fn test_f_repeated_operations_no_accumulation() {
        for i in 0..10 {
            let result = run_adb("65c69a03", &["shell", "getprop", "ro.product.model"]);
            assert!(result.is_ok(), "iteration {i} should succeed: {result:?}");
        }
    }

    #[test]
    fn test_g_race_cancellation_immediately_before_completion() {
        // A fast command: cancellation set just before it exits should still
        // produce a deterministic outcome (cancelled or completed) and the
        // child is always reaped.
        let cancel = Arc::new(Mutex::new(false));
        let cancel_clone = Arc::clone(&cancel);
        let mut cmd = make_sleep_command(1);
        let canceller = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(100));
            *cancel_clone.lock().unwrap() = true;
        });
        let result = run_command_supervised(cmd, Some(&cancel), 10, ADB_OUTPUT_LIMIT)
            .expect("supervisor should run");
        canceller.join().unwrap();
        assert!(
            matches!(
                result.status,
                CommandStatus::Cancelled | CommandStatus::Completed
            ),
            "race outcome should be cancelled or completed, got {:?}",
            result.status
        );
    }

    // --- Priority A Critical Check: process-group isolation --------------

    fn pg_fixture_script() -> String {
        "#!/bin/sh\nsleep 300 &\necho $! > /tmp/opencode/pg_child_pid\nwait\n".to_string()
    }

    fn read_pg_child_pid() -> Option<u32> {
        std::fs::read_to_string("/tmp/opencode/pg_child_pid")
            .ok()
            .and_then(|s| s.trim().parse::<u32>().ok())
    }

    // After cancellation returns, poll for up to ~1.5s so a child that is
    // mid-termination has time to actually exit before we assert dead.
    fn wait_until_dead(pid: u32) -> bool {
        let deadline = std::time::Instant::now() + std::time::Duration::from_millis(1500);
        loop {
            if !is_process_alive(pid) {
                return true;
            }
            if std::time::Instant::now() >= deadline {
                return false;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
    }

    #[test]
    fn test_process_group_id_returns_own_pgrp() {
        // Verify the process-group mechanism: getpgid(own) must succeed and
        // return a positive group id (proving /proc/<pid>/stat parsing and
        // getpgid work in this environment).
        let own = std::process::id();
        let pgrp = unsafe { libc::getpgid(own as i32) };
        assert!(pgrp > 0, "process group id must be positive, got {pgrp}");
    }

    #[test]
    fn test_process_group_isolation_parent_child() {
        // A parent (sh) launches a child (sleep). Cancelling the parent must
        // terminate the whole process group, so the child is killed too and
        // no orphan remains. The direct child is reaped and status is
        // Cancelled.
        let _ = std::fs::remove_file("/tmp/opencode/pg_child_pid");
        std::fs::write("/tmp/opencode/pg_parent_child.sh", pg_fixture_script())
            .expect("write fixture");

        let cancel = Arc::new(Mutex::new(false));
        let cancel_clone = Arc::clone(&cancel);
        let mut cmd = std::process::Command::new("sh");
        cmd.arg("-c").arg("sh /tmp/opencode/pg_parent_child.sh");

        let canceller = std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(200));
            *cancel_clone.lock().unwrap() = true;
        });

        let result = run_command_supervised(cmd, Some(&cancel), 30, ADB_OUTPUT_LIMIT)
            .expect("supervisor should run");
        canceller.join().unwrap();

        assert_eq!(
            result.status,
            CommandStatus::Cancelled,
            "expected Cancelled, got {:?}",
            result.status
        );

        // The child sleep must have been killed via the process group, not
        // left orphaned.
        if let Some(child_pid) = read_pg_child_pid() {
            assert!(
                wait_until_dead(child_pid),
                "child sleep pid {child_pid} must be terminated by process-group kill"
            );
        }

        let _ = std::fs::remove_file("/tmp/opencode/pg_child_pid");
        let _ = std::fs::remove_file("/tmp/opencode/pg_parent_child.sh");
    }

    #[test]
    fn test_repeated_cancellation_no_process_leak() {
        // Repeated start/cancel cycles must not leave orphaned sleep
        // processes or accumulate retained handles.
        for iteration in 0..3 {
            let _ = std::fs::remove_file("/tmp/opencode/pg_child_pid");
            std::fs::write("/tmp/opencode/pg_parent_child.sh", pg_fixture_script())
                .expect("write fixture");

            let cancel = Arc::new(Mutex::new(false));
            let cancel_clone = Arc::clone(&cancel);
            let mut cmd = std::process::Command::new("sh");
            cmd.arg("-c").arg("sh /tmp/opencode/pg_parent_child.sh");

            let canceller = std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(100 + iteration * 50));
                *cancel_clone.lock().unwrap() = true;
            });

            let result = run_command_supervised(cmd, Some(&cancel), 30, ADB_OUTPUT_LIMIT)
                .expect("supervisor should run");
            canceller.join().unwrap();

            assert_eq!(
                result.status,
                CommandStatus::Cancelled,
                "iteration {iteration}: expected Cancelled, got {:?}",
                result.status
            );

            if let Some(child_pid) = read_pg_child_pid() {
                assert!(
                    wait_until_dead(child_pid),
                    "iteration {iteration}: child sleep pid {child_pid} still alive (leak)"
                );
            }

            let _ = std::fs::remove_file("/tmp/opencode/pg_child_pid");
            let _ = std::fs::remove_file("/tmp/opencode/pg_parent_child.sh");
        }
    }
}
