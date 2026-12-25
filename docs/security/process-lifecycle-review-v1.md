# PHANTOM — SECURITY PROCESS-LIFECYCLE REVIEW v1

**Project:** Phantom — Your Personal AI Lab  
**Milestone:** Process Lifecycle, Device Reliability & Gateway Readiness v1  
**Date:** Fri Dec 25 2026  
**Scope:** ADB process supervision, scrcpy session lifecycle, automation cancellation boundary, UI status consistency, NVIDIA gateway credential handling.

---

## 1. Findings and fixes

| ID | Finding | Severity | Disposition |
|----|---------|----------|-------------|
| S1 | `run_adb` blocked ~30s on every call (even instant commands) because `killer.join()` ran after `wait_with_output()` returned; killer thread lived the full timeout; no cancellation could interrupt an in-flight child. | High | **Fixed** — replaced with `run_command_supervised`: `Instant` deadline + `try_wait` polling (50ms), bounded reader threads, optional cancellation flag, process-group SIGTERM + reap, structured `CommandResult` (`completed`/`failed`/`timed_out`/`cancelled`/`spawn_failed`). Verified by tests A–G. |
| S2 | No cancellation boundary between the automation engine and an in-flight ADB child — operator cancel could not stop a running tool. | High | **Fixed** — `automation exec_tool` uses `run_adb_cancellable` with the graph runner's `cancelled` flag; cancellation terminates the child and records step status `cancelled`/`timed_out`. |
| S3 | `scrcpy_start` launched scrcpy without verifying the device was connected/ADB-authorized — risk of silent or unintended session starts. | Medium | **Fixed** — `scrcpy_start` calls `device_authorized(serial)` (`getprop`, requires authorized device) before spawning; errors if not authorized. |
| S4 | `scrcpy_stop` fire-and-forgot `kill` without reaping/verifying; no disconnect detection for device loss or scrcpy exit. | Medium | **Fixed** — `end_session` reaps the child outside the registry lock; background monitor detects child death (`is_process_alive`) and device loss (`device_authorized`), terminates scrcpy via `terminate_process_tree`, ends session, emits `phantom://device/mirroring-disconnected` with reason. |
| S5 | UI showed "Stream Active" based only on session presence, not real device/process state. | Low | **Fixed** — `ScrcpySessionInfo` carries `status`/`reason` (`mirroring`/`controlling`/`disconnected`/`failed`/`stopped`); DeviceLabView reconciliation poll (`scrcpyListSessions` every 2s) clears the session when gone/disconnected; viewport shows status + reason. |
| S6 | `terminate_process_tree` uses targeted process-group SIGTERM (`kill -<pgid>` from `/proc/<pid>/stat` pgrp) + direct-child SIGTERM fallback — no broad `pkill`/process-name termination. | Info | Implemented; avoids affecting unrelated applications. |

## 2. Residual / accepted risks

| Risk | Why accepted |
|------|--------------|
| Physical USB-disconnect test not performed | Requires unplugging the OPPO device; not possible in headless automated execution. Manual procedure documented in the test matrix. |
| Interactive scrcpy input not verified | Requires GUI interaction with the scrcpy window; not possible headless. Process-level control start verified; input delivery not claimed. |
| Video-frame verification not performed | Requires a visible rendering session; not possible headless. |
| NVIDIA gateway LIVE not verified | No genuine `NVIDIA_API_KEY` configured locally and no operator-approved live request. Status remains `BLOCKED`. |
| `run_adb` child-reap grace period | After cancel/timeout, waits up to 5s then SIGKILL. If a child ignores SIGTERM and SIGKILL, `try_wait` returns `Err` and the session ends without reaping (acceptable edge case; adb/scrcpy honor signals). |

## 3. Trust boundaries enforced (preserved and extended)

- **React UI ↔ Tauri IPC:** typed `invoke()` only; no direct shell/filesystem access from frontend.
- **Tauri → Rust commands:** allowlisted handlers; arguments validated; no `sh -c` concatenation.
- **Rust → ADB:** fixed binary + argument array; metacharacter screening in `validate_shell_base`; output capped (256KB); timeout bounded (30s); cancellation-aware path for automation.
- **Rust → scrcpy:** fixed binary + argument array; device-authorization gate before start; process-tree termination on stop/disconnect; child reaped; no orphan sessions.
- **Rust → SQLite:** parameterized queries; WAL; foreign keys; idempotent schema v4 migrations.
- **Server → NVIDIA:** server-side only; API key never returned to frontend, never logged, not in browser storage; model allowlist; rate limiting; origin/auth guards.
- **No cross-device control:** scrcpy sessions keyed to serial; reconnect requires fresh explicit operator action and fresh `control: true`; no stale approval reuse.

## 4. Verification method

All security-relevant changes were reproduced against real fixtures and the live OPPO device (real ADB calls, real scrcpy sessions, real automation graph), then unit-tested (tests A–G and scrcpy `end_session`). No security property was accepted on the basis of code presence or compilation alone.

## 5. Unchanged security properties (carried forward from v1)

- Fixed executable allowlists for ADB and scrcpy.
- No unrestricted arbitrary shell execution anywhere in the native boundary.
- No secret leakage (NVIDIA key server-side only).
- No silent privilege escalation.
- Sequential process execution (no parallelism added).
- No Docker/Kubernetes/Redis/PostgreSQL or heavy background services.
