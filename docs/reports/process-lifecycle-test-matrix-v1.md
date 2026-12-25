# PHANTOM — PROCESS LIFECYCLE & DEVICE RELIABILITY v1 — TEST MATRIX

**Date:** Fri Dec 25 2026  
**Evidence standard:** input, execution method, actual output, final status.  
**Status legend:** Implemented | Unit Tested | Integration Tested | Physically Verified | Not Tested | Blocked

---

## A. ADB process lifecycle (Priority A)

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| A1 | Fast completion | `adb -s 65c69a03 shell getprop ro.product.model` | `run_adb` unit test | returns `A37fw` in <10s (was ~30s before fix) | Unit Tested |
| A2 | Timeout | `sleep 10` with 1s deadline | `run_command_supervised` unit test | `TimedOut`, elapsed ~1s, child terminated | Unit Tested |
| A3 | In-flight cancellation | `sleep 30`, cancel after 300ms | `run_command_supervised` + canceller thread | `Cancelled`, elapsed <5s, child reaped | Unit Tested |
| A4 | Output pressure | `yes \| head -c 20000000` | `run_command_supervised` (256KB cap) | `Completed`, stdout ≤ 256KB, no deadlock | Unit Tested |
| A5 | Normal ADB execution | `getprop ro.product.model` | real ADB vs authorized OPPO | `A37fw` | Integration Tested |
| A6 | Repeated operations | 10× `getprop ro.product.model` | loop in unit test | all succeed, no accumulation | Unit Tested |
| A7 | Race: cancel before completion | `sleep 1`, cancel at 100ms | unit test | `Cancelled` or `Completed` (deterministic), child reaped | Unit Tested |

## B. Automation cancellation integration

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| B1 | Cancel during active ADB | running graph, cancel mid-`getprop` | `automation_execute` + `automation_cancel` | step `cancelled`, child terminated/reaped | Integration Tested |
| B2 | Cancel between steps | multi-node graph, cancel between | `automation_cancel` | runner stops, status `cancelled` | Unit Tested (automation_graph_stops_on_cancellation) |
| B3 | Cancel while awaiting approval | gated step, cancel before approve | `automation_cancel` | execution stops, `cancelled` | Unit Tested |
| B4 | Timeout within workflow | ADB command exceeding deadline | `run_adb_cancellable` | step `timed_out` | Unit Tested (via A2) |
| B5 | Re-execution after cancellation | new graph after cancelled run | `automation_execute` | succeeds, registry clean | Integration Tested |

## C. scrcpy device-disconnect handling (Priority B)

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| C1 | Start mirroring, device authorized | OPPO device | `scrcpy_start` | session `mirroring`, process alive | Physically Verified |
| C2 | Start control-enabled | `control: true` | `scrcpy_start` | session `controlling`, `--stay-awake` accepted | Physically Verified |
| C3 | Device-authorized gate at start | unauthorized device | `scrcpy_start` | error "not connected or ADB-authorized" | Unit-tested logic (device_authorized) |
| C4 | Duplicate session prevention | second start same serial | `scrcpy_start` | rejected | Unit-tested logic |
| C5 | Disconnect detection (child exit) | scrcpy process exits | monitor thread | session `disconnected`, reason "scrcpy process exited" | Unit Tested (end_session) |
| C6 | Disconnect detection (device loss) | device_unauthorized in monitor | monitor thread | session `disconnected`, reason "device disconnected" | Implemented (logic) |
| C7 | Session stop + child reap | `scrcpy_stop` | `end_session` | child reaped, session removed, no orphan | Unit Tested |
| C8 | No auto-restart of control | after disconnect | monitor logic | no restart; fresh operator action required | Implemented (design) |
| C9 | Physical USB disconnect test | unplug OPPO cable | manual procedure | — | Not Tested |
| C10 | Reconnection + fresh authorization | replug OPPO | manual procedure | — | Not Tested |

## D. scrcpy interactive control (Priority C)

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| D1 | Control-enabled start | `control: true` | scrcpy vs OPPO | process alive, server connected | Physically Verified |
| D2 | Actual input reaches device | tap/keyevent via scrcpy GUI | manual procedure | — | Not Tested (headless) |
| D3 | Video-frame verification | frame from scrcpy stream | manual procedure | — | Not Tested (headless) |

## E. NVIDIA gateway (Priority D)

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| E1 | Missing-key detection | no `NVIDIA_API_KEY` | unit test | HTTP 503 `NVIDIA_API_KEY_MISSING` | Unit Tested |
| E2 | No network without key | key absent | code review + test | no request attempted | Unit Tested |
| E3 | No secret leakage | logs/frontend/localStorage | code review | none | Implemented |
| E4 | Live smoke test | genuine key + operator approval | N/A (no key) | — | Blocked |
| E5 | Gateway status | — | — | `BLOCKED` | Implemented |

## F. UI / lifecycle consistency (Priority E)

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| F1 | ScrcpySessionInfo contract | status/reason fields | TypeScript `tsc --noEmit` | compiles | Unit Tested (lint) |
| F2 | DeviceLab shows status | active session | React render | `Mirroring Active` / `Controlling Active` / `Disconnected` + reason | Implemented |
| F3 | Disconnect reconciliation | session ends in registry | 2s poll `scrcpyListSessions` | UI clears session on disconnect/gone | Implemented |

## G. Tauri production

| # | Test | Method | Actual output | Status |
|---|------|--------|---------------|--------|
| G1 | `npm run tauri:build` | full build | binary at `src-tauri/target/release/phantom` | Integration Tested |
| G2 | Binary launch | run binary | launched, ran | Physically Verified |
| G3 | SQLite init | open `phantom.db` | schema v4, WAL, automation tables | Physically Verified |
| G4 | Clean shutdown | SIGTERM | terminated cleanly, no orphans | Physically Verified |

## H. Full test suite results

| Suite | Result |
|-------|--------|
| Rust `cargo test` | 45 passed, 0 failed |
| Rust `cargo check` | 0 errors |
| Rust `cargo fmt --check` | clean |
| TypeScript `npm test` | 45 passed, 0 failed |
| TypeScript `npm run lint` | pass |
