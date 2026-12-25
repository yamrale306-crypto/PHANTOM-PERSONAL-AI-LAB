use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::models::{
    AdbDeviceRecord, AdbDeviceState, AdbDiscoveryResult, RuntimeEvent,
};
use std::process::{Command, Stdio};
use std::time::Duration;
use tauri::AppHandle;
use tauri::State;

/**
 * Fixed ADB command allowlist. Only these exact commands may be executed.
 * No arbitrary shell input is ever accepted.
 */
const ADB_ALLOWLIST: &[&str] = &["devices", "version"];

/**
 * Maximum bytes of ADB output to read (prevents runaway output).
 */
const ADB_OUTPUT_LIMIT: usize = 64 * 1024;

/**
 * Command timeout in seconds.
 */
const ADB_TIMEOUT_SECS: u64 = 10;

/**
 * Parse a single line from `adb devices -l` output.
 *
 * Example lines:
 *   8A4F2C10        device usb:1-1 product:CPH2651 model:CPH2651 device:oppo
 *   emulator-5554   unauthorized
 *   192.168.1.42:5555   offline
 *
 * Returns None for header/separator lines.
 */
fn parse_adb_device_line(line: &str) -> Option<AdbDeviceRecord> {
    let trimmed = line.trim();
    if trimmed.is_empty()
        || trimmed.starts_with("List of devices attached")
        || trimmed.starts_with("* daemon")
    {
        return None;
    }

    // Split on whitespace: serial, state, [transport+details...]
    let mut parts = trimmed.split_whitespace();
    let serial = parts.next()?.to_string();
    let state_str = parts.next()?.to_string();

    let state = match state_str.as_str() {
        "device" => AdbDeviceState::Device,
        "unauthorized" => AdbDeviceState::Unauthorized,
        "offline" => AdbDeviceState::Offline,
        _ => AdbDeviceState::NoDevice,
    };

    let authorized = state == AdbDeviceState::Device;

    // Parse key:value pairs from the remainder (transport, model, etc.)
    let mut model = String::new();
    let mut transport = "usb".to_string();
    let mut detail_parts: Vec<String> = Vec::new();

    for part in parts {
        if let Some(rest) = part.strip_prefix("model:") {
            model = rest.to_string();
        } else if let Some(rest) = part.strip_prefix("transport:") {
            transport = rest.to_string();
        } else if let Some(rest) = part.strip_prefix("product:") {
            detail_parts.push(format!("product:{}", rest));
        } else if let Some(rest) = part.strip_prefix("device:") {
            detail_parts.push(format!("device:{}", rest));
        } else if part.contains(':') {
            detail_parts.push(part.to_string());
        }
    }

    // Fallback model from transport endpoint if no model: key
    if model.is_empty() && transport == "wifi" {
        model = serial.clone();
    }

    Some(AdbDeviceRecord {
        serial,
        model,
        transport,
        state,
        authorized,
        detail: if detail_parts.is_empty() {
            None
        } else {
            Some(detail_parts.join(", "))
        },
    })
}

/**
 * Run a single allowed ADB subcommand with argument arrays (never shell
 * concatenation), a timeout, and an output limit.
 */
fn run_adb(subcommand: &str, args: &[&str]) -> PhantomResult<String> {
    if !ADB_ALLOWLIST.contains(&subcommand) {
        return Err(PhantomError::invalid_input("adb subcommand"));
    }

    let mut cmd = Command::new("adb");
    cmd.arg(subcommand);
    for arg in args {
        cmd.arg(arg);
    }
    cmd.stdout(Stdio::piped());
    cmd.stderr(Stdio::piped());

    let mut child = cmd.spawn().map_err(|e| {
        PhantomError::error("adb", &format!("failed to spawn adb: {}", e))
    })?;

    let output = match child.wait_with_timeout(Duration::from_secs(ADB_TIMEOUT_SECS)) {
        Ok(Some(_status)) => child.wait_with_output().map_err(|e| {
            PhantomError::error("adb", &format!("failed to read adb output: {}", e))
        })?,
        Ok(None) => {
            // Timeout — kill the process
            let _ = child.kill();
            return Err(PhantomError::timeout("adb devices"));
        }
        Err(e) => {
            return Err(PhantomError::error(
                "adb",
                &format!("failed to wait on adb process: {}", e),
            ))
        }
    };

    let stdout = String::from_utf8_lossy(&output.stdout);
    if stdout.len() > ADB_OUTPUT_LIMIT {
        return Err(PhantomError::error(
            "adb",
            "output exceeds safety limit.",
        ));
    }

    Ok(stdout.trim().to_string())
}

/**
 * get_adb_discovery — read-only ADB device discovery.
 *
 * Executes the fixed allowlisted command `adb devices -l`, parses device
 * records, and distinguishes device states. Never executes arbitrary shell
 * input. Returns `no device` state when no devices are attached.
 */
#[tauri::command]
pub async fn get_adb_discovery(app: AppHandle) -> PhantomResult<AdbDiscoveryResult> {
    // Check ADB executable availability first
    let version_output = match run_adb("version", &[]) {
        Ok(out) => Some(out),
        Err(PhantomError { code, .. }) if code == "ERROR" => {
            // adb not installed (spawn failed with NotFound)
            return Ok(AdbDiscoveryResult {
                adb_installed: false,
                adb_version: None,
                devices: Vec::new(),
                error: Some("ADB executable is not installed on this host.".into()),
            });
        }
        Err(e) => return Err(e),
    };

    let adb_version = version_output
        .as_ref()
        .and_then(|out| out.lines().next().map(|s| s.trim().to_string()));

    let mut devices: Vec<AdbDeviceRecord> = Vec::new();
    let mut error: Option<String> = None;

    // Execute the fixed read-only discovery command
    match run_adb("devices", &["-l"]) {
        Ok(output) => {
            if output.is_empty() {
                // adb ran but returned no device lines
                devices = Vec::new();
            } else {
                for line in output.lines() {
                    if let Some(record) = parse_adb_device_line(line) {
                        devices.push(record);
                    }
                }
                if devices.is_empty() && !output.contains("device") {
                    error = Some(format!("Unexpected adb output: {}", output));
                }
            }
        }
        Err(e) => {
            error = Some(e.to_string());
        }
    }

    // Record a device discovery event
    let correlation_id = Some(format!("adb-discovery-{}", uuid::Uuid::new_v4()));
    let event = RuntimeEvent {
        event: "phantom://device/discovered".into(),
        timestamp: chrono::Utc::now().to_rfc3339(),
        correlation_id: correlation_id.clone(),
        status: if devices.is_empty() {
            "no-device"
        } else {
            "devices-found"
        }
        .into(),
        payload: serde_json::json!({
            "adb_installed": true,
            "device_count": devices.len(),
            "states": devices.iter().map(|d| format!("{}:{:?}", d.serial, d.state)).collect::<Vec<_>>(),
            "correlation_id": correlation_id,
        }),
    };
    let _ = crate::events::emit_with_handle(&app, &event);

    Ok(AdbDiscoveryResult {
        adb_installed: true,
        adb_version,
        devices,
        error,
    })
}

/**
 * Parse canned ADB output for deterministic testing of device states.
 * This is exposed so unit tests can verify parsing without a physical device.
 */
pub fn parse_adb_output_for_test(output: &str) -> Vec<AdbDeviceRecord> {
    output.lines().filter_map(parse_adb_device_line).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_authorized_usb_device() {
        let line = "8A4F2C10\tdevice usb:1-1 product:CPH2651 model:CPH2651 device:oppo";
        let rec = parse_adb_device_line(line).unwrap();
        assert_eq!(rec.serial, "8A4F2C10");
        assert_eq!(rec.state, AdbDeviceState::Device);
        assert!(rec.authorized);
        assert_eq!(rec.model, "CPH2651");
        assert_eq!(rec.transport, "usb");
    }

    #[test]
    fn parse_unauthorized_device() {
        let line = "1234567890ABCDEF\tunauthorized";
        let rec = parse_adb_device_line(line).unwrap();
        assert_eq!(rec.state, AdbDeviceState::Unauthorized);
        assert!(!rec.authorized);
    }

    #[test]
    fn parse_offline_device() {
        let line = "192.168.1.42:5555\toffline";
        let rec = parse_adb_device_line(line).unwrap();
        assert_eq!(rec.state, AdbDeviceState::Offline);
        assert!(!rec.authorized);
    }

    #[test]
    fn ignore_header_and_daemon_lines() {
        assert!(parse_adb_device_line("List of devices attached").is_none());
        assert!(parse_adb_device_line("* daemon not running; starting now at tcp:5037").is_none());
        assert!(parse_adb_device_line("").is_none());
        assert!(parse_adb_device_line("   ").is_none());
    }

    #[test]
    fn parse_multiple_devices_mixed_states() {
        let output = "List of devices attached\n\
            8A4F2C10\tdevice usb:1-1 model:CPH2651 device:oppo\n\
            ZYX987\tunauthorized\n\
            192.168.1.42:5555\toffline\n";
        let recs = parse_adb_output_for_test(output);
        assert_eq!(recs.len(), 3);
        assert_eq!(recs[0].state, AdbDeviceState::Device);
        assert_eq!(recs[1].state, AdbDeviceState::Unauthorized);
        assert_eq!(recs[2].state, AdbDeviceState::Offline);
    }
}
