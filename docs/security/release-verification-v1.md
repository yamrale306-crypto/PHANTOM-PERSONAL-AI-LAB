# PHANTOM — SECURITY THREAT-MODEL UPDATE — RELEASE VERIFICATION & HARDENING v1

**Date:** Fri Dec 25 2026  
**Scope:** Native execution boundary (React UI → Tauri 2 → Rust commands → ADB/scrcpy/JADX/apktool/SQLite) and the server-side NVIDIA gateway.

---

## 1. Security architecture (preserved, not redesigned)

The existing architecture was retained. No competing permission system was created; the existing abstractions were used and hardened:

- **Tauri 2 command layer:** every native operation maps to a fixed, typed `#[tauri::command]` Rust handler in `src-tauri/src/commands/`. No arbitrary shell execution is exposed.
- **Argument-array process execution:** all child processes (adb, scrcpy, jadx, apktool) are spawned with `Command::new(...).args([...])` — never shell string concatenation.
- **Fixed executable allowlists:** ADB discovery allows only `devices`/`version`; ADB shell allows only `getprop`, `screencap`, `pm`, `am`, `input`, `dumpsys`, `logcat`; each argument is screened for shell metacharacters (`; | & $ ( ) { } ` newline).
- **Validated inputs:** tool arguments validated against JSON schemas (toolRegistry.ts); Rust command inputs typed and validated.
- **Bounded process output:** ADB output capped (256 KB), JADX/apktool reads piped, file reads capped at 2 MB with truncation flag.
- **Bounded execution time:** ADB 30s, JADX/apktool 300s via timeout killer threads.
- **Cancellation:** active execution registry with a cancellation flag checked between workflow steps.
- **No secret exposure:** NVIDIA API key read server-side only, never returned to frontend; never logged.
- **No unapproved device operations:** native `automation_execute` enforces approval for gated/control steps; the frontend is not the only security layer.
- **No cross-project memory access:** `security/mod.rs` scope-owner checks enforce project/agent/application/session isolation.
- **No path traversal:** APK/jadx read paths canonicalized and checked to be under the output dir; archive entry names screened for `..` and leading `/`.
- **No silent privilege escalation:** all operations run as the invoking operator; no elevation.

## 2. Threat-model changes in v1

| Area | Prior assumption | v1 finding | Update |
|------|------------------|------------|--------|
| Automation execution | `automation_execute` ran workflows | It only recorded a status; no steps, no approval at the native boundary | Native execution is now real, sequential, persisted, and approval-gated |
| scrcpy process lifecycle | `scrcpy_stop` terminated sessions | `kill` was fire-and-forget, no verification → orphan risk | `Child` handle retained; kill + wait (3s) + verification |
| ADB getprop | `adb getprop <key>` works | This adb build (1.0.41) rejects it: "unknown command getprop" | Switched to `adb shell getprop <key>` |
| APK archive validation | traversal/absolute/bomb/count checked | Duplicate/conflicting archive entries not detected | Duplicate-entry detection added |
| Approval boundary | frontend-only | Rust native boundary now enforces approval for gated/control steps | `automation_approvals` table + check in `automation_execute` |

## 3. Findings and fixes

| ID | Finding | Severity | Disposition |
|----|---------|----------|-------------|
| S1 | `automation_execute` recorded but did not execute workflow steps; no native approval check (frontend was the only approval layer). | High | **Fixed** — real sequential execution with persisted steps; Gate and control Tool nodes require a persisted `approved` record before running |
| S2 | `scrcpy_stop` fire-and-forgot `kill` without waiting/verifying termination. | Medium | **Fixed** — `Child` handle stored in session registry; stop kills, waits up to 3s, verifies exit, removes session |
| S3 | `get_device_properties` used `adb getprop`, rejected by adb 1.0.41. | Medium | **Fixed** — now `adb shell getprop` |
| S4 | `apk_validate` did not flag duplicate/conflicting archive entries (ZIP overwrite/slip risk). | Low | **Fixed** — duplicate entries flagged as suspicious |
| S5 | `hex` crate is an unused dependency (compiler warning). | Info | Not removed (no verified vulnerability; avoids churn) |
| S6 | NVIDIA gateway blocked — no `NVIDIA_API_KEY`. | Info | By design; documented as BLOCKED, not faked |

## 4. Residual / accepted risks

| Risk | Why accepted / next step |
|------|--------------------------|
| `run_adb` killer thread sleeps the full timeout before `join()`, so every ADB call blocks for the full timeout even when it completes early. | Affects responsiveness and "cancellation during a child process" latency. Acceptable for v1; candidate for next milestone (replace with `wait_timeout`-style polling). |
| scrcpy runs as a separate OS window, not embedded in Tauri. | Acceptable per milestone guidance; not claimed as embedded. |
| scrcpy USB-disconnect-during-session not physically tested. | Requires unplugging the device; documented as a test-matrix gap. |
| Visual confirmation of scrcpy video frames not possible in headless harness. | Process-level connectivity verified instead. |
| `zip` 0.6 crate — no vulnerability audit performed in this milestone beyond confirming no verified issue requiring upgrade. | Review at next milestone if a vulnerability is published. |

## 5. Trust boundaries enforced

- **React UI ↔ Tauri IPC:** typed `invoke()` only; no direct filesystem or shell access from frontend.
- **Tauri → Rust commands:** allowlisted handlers; input validated; no `Command::new("sh", "-c", ...)` patterns.
- **Rust → ADB:** fixed binary + argument array; metacharacter screening; output capped; timeout bounded.
- **Rust → scrcpy/JADX/apktool:** fixed binaries + argument arrays; per-job isolated output dirs; active-job mutex prevents concurrency on the memory-constrained host.
- **Rust → SQLite:** parameterized queries only; WAL mode; foreign keys ON; schema migrations idempotent.
- **Server → NVIDIA:** server-side only; API key never returned to frontend; model allowlist; rate limiting; origin guard; auth guard.
- **Memory isolation:** project/agent/application/session scope-owner checks enforced by `security/mod.rs`.

## 6. Verification method

All security findings were reproduced against real fixtures and the live OPPO device (adversarial archives, real ADB calls, real scrcpu sessions), then fixed and re-verified. No finding was accepted on the basis of code presence or compilation alone.
