# Android Automation Engine

## Overview

The Android Automation Engine executes workflow definitions against connected Android devices using native ADB commands. Workflows are authored in Automation Studio and executed through the Phantom Rust backend.

## Supported Node Types

| Node Type | Description | Approval Required |
|-----------|-------------|-------------------|
| Trigger | Workflow entry point | No |
| Agent | Placeholder for agent-based logic | No |
| Tool | Execute an ADB tool command | Yes (for control operations) |
| Condition | Evaluate a deterministic condition | No |
| Loop | Bounded iteration (max 10) | No |
| Gate | Approval gate | Yes |
| Output | Workflow result | No |

## Tool Operations

The following ADB tools are available for automation:

| Tool | Permission | Risk | Approval |
|------|-----------|------|----------|
| `adb_tap` | `adb:control` | Medium | Yes |
| `adb_swipe` | `adb:control` | Medium | Yes |
| `adb_input_text` | `adb:control` | Medium | Yes |
| `adb_keyevent` | `adb:control` | Medium | Yes |
| `adb_screenshot` | `device:screenshot` | Low | No |
| `adb_logcat` | `device:logcat` | Low | No |
| `adb_list_packages` | `adb:read` | Low | No |
| `get_device_properties` | `adb:read` | Low | No |
| `adb_launch_app` | `adb:control` | Medium | Yes |
| `adb_stop_app` | `adb:control` | Medium | Yes |

## Execution State

Every workflow execution is recorded in SQLite:

- **Execution ID**: Unique identifier
- **Workflow ID**: Reference to the workflow definition
- **Device Serial**: Target device
- **Project ID**: Project scope
- **Status**: `running`, `completed`, `failed`, `cancelled`
- **Start/Finish Times**: Timestamps
- **Step History**: Step-level records with tool outputs and errors

## Approval Gates

Device-modifying actions (tap, swipe, text input, app launch/stop) require operator approval before execution. Approval requests are stored and can be approved or rejected via the API.

## Cancellation

Running executions can be cancelled via the `automation_cancel` command. Cancellation sets a flag that is checked between steps; side-effecting actions already in progress are not rolled back.

## Limitations

- Only one JADX/apktool job runs at a time (8 GB RAM constraint)
- ADB commands have a 30-second timeout
- Output is limited to 256 KB per command
- Path traversal and shell metacharacters are blocked in all arguments
