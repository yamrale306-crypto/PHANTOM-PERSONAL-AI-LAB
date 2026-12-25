# Frida Readiness

## Overview

Frida readiness assessment checks whether the connected Android device is compatible with Frida dynamic instrumentation. No frida-server installation or execution is performed — this is a read-only compatibility check.

## Checked Properties

| Property | Source |
|----------|--------|
| Frida client version | `frida --version` on host |
| Device ABI | `getprop ro.product.cpu.abi` |
| Android version | `getprop ro.build.version.release` |
| Android SDK | `getprop ro.build.version.sdk` |
| ADB authorization | Device state from `adb devices` |

## Compatibility Criteria

Frida server is considered likely compatible when ALL of the following are true:
- Frida client is installed on the host
- ADB device is authorized
- Device ABI is `arm64-v8a`
- Android SDK is 21 (Android 5.0) or higher

## API Command

- **Command**: `frida_readiness`
- **Handler**: Rust Tauri command in `src-tauri/src/commands/adb_ext.rs`

## Limitations

- Does not install or run frida-server on the device
- Does not verify frida-server binary compatibility beyond ABI/SDK checks
- Intrusive instrumentation requires explicit operator approval
- Device must not be rooted or modified

## OPPO A37fw Status

| Property | Value |
|----------|-------|
| Manufacturer | OPPO |
| Model | A37fw |
| Android | 5.1.1 (API 22) |
| ABI | arm64-v8a |
| ADB | Authorized |
| Frida Client | 17.32.2 (installed) |
| Compatibility | Likely compatible (arm64-v8a, API 22+) |
