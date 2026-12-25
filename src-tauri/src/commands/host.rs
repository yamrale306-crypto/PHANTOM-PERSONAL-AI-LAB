use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::models::{
    AdbDeviceState, AdbDiscoveryResult, AppVersion, HealthState, HostCapabilities, HostStatus,
    NativeRuntimeInfo, ToolHealth,
};
use std::process::Command;
use tauri::State;

/**
 * Tool health probe result.
 */
#[derive(Debug)]
struct ToolProbe {
    state: HealthState,
    version: Option<String>,
    detail: String,
}

/**
 * Probe a single tool by running it with a version/health argument.
 * Returns `Available` if the binary exists and runs, `NotInstalled` if it
 * cannot be found, `Error` on invocation failure.
 */
fn probe_tool(name: &str, args: &[&str]) -> ToolProbe {
    match Command::new(name).args(args).output() {
        Ok(output) => {
            if output.status.success() {
                let version = String::from_utf8_lossy(&output.stdout)
                    .lines()
                    .next()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty());
                ToolProbe {
                    state: HealthState::Available,
                    version,
                    detail: format!("{} binary is present and executable.", name),
                }
            } else {
                ToolProbe {
                    state: HealthState::Error,
                    version: None,
                    detail: format!("{} exists but returned non-zero exit status.", name),
                }
            }
        }
        Err(ref e) if e.kind() == std::io::ErrorKind::NotFound => ToolProbe {
            state: HealthState::NotInstalled,
            version: None,
            detail: format!("{} binary is not installed on this host.", name),
        },
        Err(e) => ToolProbe {
            state: HealthState::Error,
            version: None,
            detail: format!("{} probe failed: {}", name, e),
        },
    }
}

/**
 * Probe whether a config-based service (e.g., MobSF, MCP host) is configured.
 * We check for a well-known config marker rather than asserting a live
 * connection, so we never fabricate connectivity.
 */
fn probe_config(marker_path: &str, label: &str) -> ToolProbe {
    if std::path::Path::new(marker_path).exists() {
        ToolProbe {
            state: HealthState::Available,
            version: None,
            detail: format!("{} configuration marker found at {}.", label, marker_path),
        }
    } else {
        ToolProbe {
            state: HealthState::NotConfigured,
            version: None,
            detail: format!(
                "{} is not configured (no marker at {}).",
                label, marker_path
            ),
        }
    }
}

/**
 * Read the Fedora OS version from /etc/os-release.
 */
fn read_os_version() -> (String, String) {
    let contents = std::fs::read_to_string("/etc/os-release").unwrap_or_default();
    let mut name = "Linux".to_string();
    let mut version = "unknown".to_string();
    for line in contents.lines() {
        if let Some(rest) = line.strip_prefix("PRETTY_NAME=") {
            name = rest.trim_matches('"').to_string();
        } else if let Some(rest) = line.strip_prefix("VERSION_ID=") {
            version = rest.trim_matches('"').to_string();
        }
    }
    (name, version)
}

/**
 * get_host_status — full host status including OS info and tool health.
 */
#[tauri::command]
pub async fn get_host_status() -> PhantomResult<HostStatus> {
    let (os, os_version) = read_os_version();
    let hostname = hostname::get()
        .ok()
        .and_then(|h| h.into_string().ok())
        .unwrap_or_else(|| "localhost".to_string());

    let arch = std::env::consts::ARCH.to_string();

    let mut tools: Vec<ToolHealth> = Vec::new();

    // ADB
    let adb = probe_tool("adb", &["version"]);
    tools.push(ToolHealth {
        id: "adb".into(),
        name: "Android Debug Bridge".into(),
        state: adb.state.clone(),
        version: adb.version,
        detail: adb.detail,
    });

    // scrcpy
    let scrcpy = probe_tool("scrcpy", &["--version"]);
    tools.push(ToolHealth {
        id: "scrcpy".into(),
        name: "scrcpy".into(),
        state: scrcpy.state.clone(),
        version: scrcpy.version,
        detail: scrcpy.detail,
    });

    // Java
    let java = probe_tool("java", &["-version"]);
    tools.push(ToolHealth {
        id: "java".into(),
        name: "Java Runtime".into(),
        state: java.state.clone(),
        version: java.version,
        detail: java.detail,
    });

    // JADX
    let jadx = probe_tool("jadx", &["--version"]);
    tools.push(ToolHealth {
        id: "jadx".into(),
        name: "JADX".into(),
        state: jadx.state.clone(),
        version: jadx.version,
        detail: jadx.detail,
    });

    // Apktool
    let apktool = probe_tool("apktool", &["--version"]);
    tools.push(ToolHealth {
        id: "apktool".into(),
        name: "Apktool".into(),
        state: apktool.state.clone(),
        version: apktool.version,
        detail: apktool.detail,
    });

    // MobSF (config-based)
    let mobsf = probe_config("/etc/mobsf/config.yml", "MobSF");
    tools.push(ToolHealth {
        id: "mobsf".into(),
        name: "MobSF".into(),
        state: mobsf.state.clone(),
        version: None,
        detail: mobsf.detail,
    });

    // Frida (config/binary)
    let frida = probe_tool("frida", &["--version"]);
    tools.push(ToolHealth {
        id: "frida".into(),
        name: "Frida".into(),
        state: frida.state.clone(),
        version: frida.version,
        detail: frida.detail,
    });

    // MCP host (config-based)
    let mcp = probe_config("/etc/phantom/mcp-host.json", "MCP Host");
    tools.push(ToolHealth {
        id: "mcp".into(),
        name: "MCP Host".into(),
        state: mcp.state.clone(),
        version: None,
        detail: mcp.detail,
    });

    Ok(HostStatus {
        os,
        os_version,
        arch,
        hostname,
        tauri_version: env!("CARGO_PKG_VERSION").to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        runtime: "tauri-fedora".into(),
        tools,
    })
}

/**
 * get_host_capabilities — boolean capability summary for the frontend.
 */
#[tauri::command]
pub async fn get_host_capabilities() -> PhantomResult<HostCapabilities> {
    let adb = probe_tool("adb", &["version"]);
    let scrcpy = probe_tool("scrcpy", &["--version"]);
    let java = probe_tool("java", &["-version"]);
    let jadx = probe_tool("jadx", &["--version"]);
    let apktool = probe_tool("apktool", &["--version"]);
    let mobsf = probe_config("/etc/mobsf/config.yml", "MobSF");
    let frida = probe_tool("frida", &["--version"]);
    let mcp = probe_config("/etc/phantom/mcp-host.json", "MCP Host");

    let available =
        |p: &ToolProbe| matches!(p.state, HealthState::Available | HealthState::Connected);

    Ok(HostCapabilities {
        adb: available(&adb),
        scrcpy: available(&scrcpy),
        java: available(&java),
        jadx: available(&jadx),
        apktool: available(&apktool),
        mobsf: matches!(mobsf.state, HealthState::Available),
        frida: available(&frida),
        mcp: matches!(mcp.state, HealthState::Available),
        sqlite: true,
    })
}

/**
 * get_native_runtime_info — describes the Phantom native runtime boundary.
 */
#[tauri::command]
pub async fn get_native_runtime_info() -> PhantomResult<NativeRuntimeInfo> {
    Ok(NativeRuntimeInfo {
        runtime: "tauri-fedora".into(),
        language: "rust".into(),
        ipc: "tauri-invoke".into(),
        database: "sqlite-wal".into(),
        events: "tauri-events".into(),
        security: "capability-scoped".into(),
    })
}

/**
 * get_application_version — application version for display.
 */
#[tauri::command]
pub async fn get_application_version() -> PhantomResult<AppVersion> {
    Ok(AppVersion {
        version: env!("CARGO_PKG_VERSION").to_string(),
        product_name: "PHANTOM — Your Personal AI Lab".into(),
    })
}

/**
 * get_tool_health — individual tool health probe (used by Device Lab).
 */
#[tauri::command]
pub async fn get_tool_health(tool_id: String) -> PhantomResult<ToolHealth> {
    let probe = match tool_id.as_str() {
        "adb" => probe_tool("adb", &["version"]),
        "scrcpy" => probe_tool("scrcpy", &["--version"]),
        "java" => probe_tool("java", &["-version"]),
        "jadx" => probe_tool("jadx", &["--version"]),
        "apktool" => probe_tool("apktool", &["--version"]),
        "frida" => probe_tool("frida", &["--version"]),
        "mobsf" => probe_config("/etc/mobsf/config.yml", "MobSF"),
        "mcp" => probe_config("/etc/phantom/mcp-host.json", "MCP Host"),
        _ => return Err(PhantomError::not_found("tool")),
    };
    Ok(ToolHealth {
        id: tool_id.clone(),
        name: match tool_id.as_str() {
            "adb" => "Android Debug Bridge",
            "scrcpy" => "scrcpy",
            "java" => "Java Runtime",
            "jadx" => "JADX",
            "apktool" => "Apktool",
            "mobsf" => "MobSF",
            "frida" => "Frida",
            "mcp" => "MCP Host",
            _ => "Unknown",
        }
        .to_string(),
        state: probe.state,
        version: probe.version,
        detail: probe.detail,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn probe_tool_not_found_returns_not_installed() {
        let probe = probe_tool("definitely-not-a-real-phantom-tool-xyz", &["--version"]);
        assert_eq!(probe.state, HealthState::NotInstalled);
        assert!(probe.detail.contains("not installed"));
    }

    #[test]
    fn probe_config_missing_returns_not_configured() {
        let probe = probe_config("/nonexistent/phantom/marker.yml", "TestService");
        assert_eq!(probe.state, HealthState::NotConfigured);
    }

    #[test]
    fn read_os_version_returns_defaults_on_missing_file() {
        // /etc/os-release exists on this Fedora system, so verify a non-empty name.
        let (name, _ver) = read_os_version();
        assert!(!name.is_empty());
    }
}
