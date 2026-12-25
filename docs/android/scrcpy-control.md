# scrcpy Control

## Overview

scrcpy (version 3.1) is integrated into Phantom for Android screen mirroring. Both control-enabled and no-control modes are supported.

## Modes

### No-Control Mode (Default)
- scrcpy runs with `--no-control` flag
- Video mirroring only; no input injection
- Safe for passive observation

### Interactive Control Mode
- scrcpy runs without `--no-control`
- ADB input injection is enabled
- Requires explicit user action to enable
- All input operations (tap, swipe, text, keyevent) go through the validated ADB command allowlist

## API Commands

| Command | Description |
|---------|-------------|
| `scrcpy_start` | Start a mirroring session with optional control mode |
| `scrcpy_stop` | Stop an active mirroring session |
| `scrcpy_list_sessions` | List active mirroring sessions |

## Session Management

- Duplicate sessions for the same device are prevented
- Session PIDs are tracked for cleanup
- Process termination is attempted on stop
- Orphaned processes are prevented through session registry

## UI

The Device Lab provides:
- Resolution, FPS, and bitrate configuration
- Stay-awake toggle
- Interactive control toggle (explicit opt-in)
- Start/stop session buttons
- Session status indicator

## Safety

- Interactive control is opt-in only (default: off)
- All input operations use fixed ADB command builders
- Coordinate validation against device dimensions (720×1280 for OPPO A37fw)
- No arbitrary shell commands are exposed
