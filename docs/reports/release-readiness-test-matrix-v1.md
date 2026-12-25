# PHANTOM — RELEASE READINESS & SIGN-OFF v1 — TEST MATRIX

**Date:** Fri Dec 25 2026  
**Evidence standard:** input, execution method, actual output, final status.  
**Status legend:** Implemented | Unit Tested | Integration Tested | Physically Verified | Not Tested | Blocked

---

## 1. Process lifecycle (Priority A / Critical Check A)

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| PL1 | Fast completion | `adb shell getprop ro.product.model` | `run_adb` unit test | returns `A37fw` in ~0s (was ~30s before fix) | Unit Tested |
| PL2 | Timeout | `sleep 10` with 1s deadline | `run_command_supervised` | `TimedOut`, elapsed ~1s | Unit Tested |
| PL3 | In-flight cancellation | `sleep 30`, cancel after 200ms | `run_command_supervised` | `Cancelled`, child terminated promptly | Unit Tested |
| PL4 | Output pressure | `yes \| head -c 20000000` | `run_command_supervised` (256KB cap) | `Completed`, stdout ≤ 256KB, no deadlock | Unit Tested |
| PL5 | Real ADB execution | `getprop ro.product.model` | real ADB vs authorized OPPO | `A37fw` | Integration Tested |
| PL6 | Repeated operations | 10× `getprop` | loop | all succeed, no accumulation | Integration Tested |
| PL7 | Race: cancel before completion | `sleep 1`, cancel at 100ms | unit test | `Cancelled`/`Completed`, child reaped | Unit Tested |
| PL8 | Process-group isolation | `sh` launches `sleep`, cancel parent | `run_command_supervised` | `Cancelled`, child killed via group, no orphan | Unit Tested |
| PL9 | Process-group stability | 3 start/cancel cycles | unit test | `Cancelled` each, no leaks | Unit Tested |

## 2. Automation cancellation integration

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| AM1 | Cancel during active ADB | running graph, cancel mid-step | `automation_execute` + `automation_cancel` | step `cancelled`, child terminated/reaped | Integration Tested |
| AM2 | Cancel between steps | multi-node graph | `automation_cancel` | runner stops, status `cancelled` | Unit Tested |
| AM3 | Cancel while awaiting approval | gated step | `automation_cancel` | execution stops, `cancelled` | Unit Tested |
| AM4 | Timeout within workflow | ADB exceeding deadline | `run_adb_cancellable` | step `timed_out` | Unit Tested |
| AM5 | Re-execution after cancellation | new graph | `automation_execute` | succeeds, registry clean | Integration Tested |

## 3. APK analysis (previously verified in Release Verification & Hardening v1)

| # | Test | Status |
|---|------|--------|
| APK import | Integration Tested |
| SHA-256 | Integration Tested |
| Metadata extraction | Integration Tested |
| JADX real decompilation | Integration Tested |
| Apktool real decode | Integration Tested |
| APK comparison (diff pkg) | Integration Tested |
| Malformed archive handling | Integration Tested |
| Path traversal | Integration Tested |
| Duplicate archive entries | Integration Tested |
| Decompression limits | Integration Tested |
| Original-file preservation | Integration Tested |

## 4. scrcpy mirroring (physically verified on live OPPO)

| # | Test | Status |
|---|------|--------|
| Device discovery + authorization | Physically Verified |
| Normal mirroring (`--no-control`) | Physically Verified |
| Control-enabled session start | Physically Verified |
| `--stay-awake` requires control | Physically Verified |
| Session stop + child cleanup | Physically Verified |
| Duplicate-session prevention | Integration Tested |
| Device-authorized gate at start | Unit-tested logic |
| No auto-restart of control session | Implemented (design) |

## 5. scrcpy interactive input (NOT TESTED — headless)

| # | Test | Status |
|---|------|--------|
| Actual input reaches device | Not Tested |
| Video-frame verification | Not Tested |

## 6. USB disconnect / reconnection (NOT TESTED — physical)

| # | Test | Status |
|---|------|--------|
| Physical USB disconnect during mirroring | Not Tested |
| Process cleanup on disconnect | Implemented + unit-tested logic |
| Reconnection + fresh authorization | Implemented + unit-tested logic |

## 7. NVIDIA gateway (BLOCKED)

| # | Test | Status |
|---|------|--------|
| Missing-key → HTTP 503 | Unit Tested |
| No network without key | Implemented |
| No secret leakage | Implemented |
| Correct provider + model | Implemented |
| Live smoke test | Blocked |

## 8. Production build

| # | Test | Status |
|---|------|--------|
| `npm run tauri:build` | Integration Tested |
| Binary launch | Physically Verified |
| SQLite init | Physically Verified |
| Clean shutdown | Physically Verified |

## 9. Full regression results

| Suite | Result |
|-------|--------|
| Rust `cargo test` | 48 passed, 0 failed |
| Rust `cargo check` | 0 errors |
| Rust `cargo fmt --check` | clean |
| TypeScript `npm test` | 45 passed, 0 failed |
| TypeScript `npm run lint` | pass |
