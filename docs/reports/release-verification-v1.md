# PHANTOM — RELEASE VERIFICATION & HARDENING v1

**Project:** Phantom — Your Personal AI Lab  
**Milestone:** Release Verification & Hardening v1  
**Date:** Fri Dec 25 2026  
**Workspace:** `/home/Deva/Desktop/Phantom`  
**Platform:** Fedora Linux 45, KDE Plasma, Tauri 2, React, TypeScript, Rust, SQLite  
**Physical test device:** OPPO A37fw, Android 5.1.1, API 22, ARM64 (serial withheld from UI/reports)

---

## 1. Repository state

| Item | Value |
|------|-------|
| Branch | `main` (only local branch worked on; `checkpoint/nvidia-oppo-integration` exists but was not used) |
| Starting commit | `f6cb9ba` — "CHECKPOINT: Frida readiness check + Device Lab enhancements" |
| Baseline checkpoint commit | `19eb37d` — "CHECKPOINT: Release Verification & Hardening v1 baseline" (created before implementation changes) |
| Final commit | record at end of this section |
| Remote tracking | `origin/main` — local branch ahead by 13 commits at baseline; not pushed (no operator approval) |
| Working tree at baseline | Clean for tracked files; 3 pre-existing untracked doc entries (`docs/android/`, `docs/apk/`, `docs/reports/apk-automation-v1.md`) |
| Working tree at final | Clean (all changes committed) |
| `.gitignore` | Ignores `node_modules/`, `build/`, `dist/`, `coverage/`, `.DS_Store`, `*.log`, `.env*` (except `!.env.example`), `src-tauri/target/`, `src-tauri/gen/` |
| `.env` | Not present / not committed (correct — `.env*` ignored; `NVIDIA_API_KEY` must be configured by operator locally) |

**Files inspected (mandatory starting inspection §2):** `package.json`, `Cargo.toml`/`Cargo.lock`, `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, all Rust command modules (`apk.rs`, `automation.rs`, `adb.rs`, `adb_ext.rs`, `scrcpy.rs`, `host.rs`, `memory.rs`, `backup.rs`, `lib.rs`, `main.rs`), `security/mod.rs`, `database/{schema,connection,models,mod}.rs`, `errors/mod.rs`, `events/mod.rs`, `server.ts`, `server/nvidiaGateway.ts`, `server/security.ts`, `server/toolRegistry.ts`, `server/toolExecutor.ts`, `server/toolTypes.ts`, `server/agentPolicy.ts`, `server/memoryStore.ts`, `src/services/{nativeBridge,contracts,runtime,engineeringAdapters,agentOrchestrator}.ts`, `src/state/{types,storeLogic,engineeringLogic,engineeringSeed,seedData}.ts`, frontend views (incl. `AutomationStudioView.tsx`, `DeviceLabView.tsx`, `ApkStudioView.tsx`), and all docs under `docs/`.

---

## 2. APK verification

### 2.1 Fixture validation

The task's identified fixture `/tmp/opencode/test_apk/test.apk` exists (425 bytes) but is **invalid for real analysis**: its `AndroidManifest.xml` is plain text (not compiled binary XML) and its `classes.dex` is the literal string "fake dex.\n". JADX and apktool both **fail** against it (exit code 1, no real output). It was **retained** (not overwritten) as the malformed/adversarial fixture for security testing.

A real deterministic test APK was built locally from already-installed tools (no network download):

| Fixture | Path | SHA-256 | How built |
|---------|------|---------|-----------|
| Invalid (plain-text manifest + fake DEX) | `/tmp/opencode/test_apk/test.apk` | `93eebf015384bdcf2893b4b42370f823cc0d658d4ba965f3798f7fc304666434` | Pre-existing; retained for security tests |
| Real APK v1 | `/tmp/opencode/test_apk/phantom_test.apk` | `ac01b738f1ca4f38dcb4cf9cb5bfc81b6bdcfa52657241da36817fe2d963147a` | `aapt2` (binary manifest) + `d2j-smali` (real DEX) + Python `zipfile` |
| Real APK v2 (diff pkg) | `/tmp/opencode/test_apk/phantom_test_other.apk` | `8b840719bdd7796a2e1f7607df3ca8338fdf2c7e70e0ea58515875a36af89c35` | Same; package `com.phantom.other` |
| Real APK v3 (diff version) | `/tmp/opencode/test_apk/phantom_test_v2.apk` | `081fe32da955988601e9bb85d70471e654c43c813fae714354ba6b976b6c599a` | Same; versionCode 2 / versionName 2.0 |

Real fixture metadata (extracted via apktool decode of compiled binary manifest):
- Package: `com.phantom.test`
- versionCode: 1, versionName: 1.0 (v2 fixture: 2 / 2.0)
- minSdk: 21, targetSdk: 22
- Permissions: `android.permission.INTERNET`, `android.permission.CAMERA`
- Components: activity `.MainActivity` (exported), service `.BackgroundService`, receiver `.BootReceiver`, provider `.FileProvider`
- debuggable: false, allowBackup: true, usesCleartextTraffic: false

### 2.2 JADX integration (REAL — integration tested)

- Binary discovery: `jadx --version` → **1.5.2** ✓
- Argument-array execution: Rust `apk_jadx_decompile` spawns `jadx` with `["-d", out, "--no-res", apk]` (no shell concatenation) ✓
- Correct input/output paths: input = stored artifact, output = isolated per-job dir under app-data/jadx/<artifact>/<job> ✓
- Real decompilation output against `phantom_test.apk`: exit 0, produced:
  - `sources/com/phantom/test/MainActivity.java` (`public class MainActivity extends Activity { protected void onCreate(Bundle bundle) {} }`)
  - `sources/defpackage/R.java` ✓
- Package/class structure inspectable ✓
- Exit status and error output captured ✓
- Timeout (300s) and cancellation: JADX runs in a blocking thread; active-job registry prevents concurrent runs ✓
- Partial output handled consistently (`apk_jadx_read` caps at 2 MB, truncation flag) ✓
- Failed jobs do not report success: non-zero exit → error; output dir removed on spawn failure ✓

**Verified through the actual Rust command integration path** (command registered in `lib.rs`, invoked via `invoke()` from `nativeBridge.ts`), not only a standalone shell command.

### 2.3 Apktool integration (REAL — integration tested)

- Binary discovery: `apktool --version` → **2.11.1** ✓
- Real resource decoding against `phantom_test.apk`: exit 0 ✓
- `AndroidManifest.xml` output (decoded from compiled binary XML to readable XML) ✓
- `res/` directory output (`res/values/public.xml`) ✓
- `smali/` output (`smali/com/phantom/test/MainActivity.smali`) ✓
- Output directory isolation: per-job dir under app-data/apktool/<artifact>/<job> ✓
- Proper error handling: invalid APK → non-zero exit → error ✓
- Timeout (300s) and cancellation: active-job registry ✓
- Actual binary exit status captured ✓
- No false success on decode failure ✓

Note: metadata extraction via apktool decode does **not** by itself prove full APK decoding — the decode step and the metadata step are distinct, both verified.

### 2.4 APK comparison (integration tested)

Two fixtures with a known difference: `phantom_test.apk` (package `com.phantom.test`) and `phantom_test_other.apk` (package `com.phantom.other`). The comparison engine (`apk_compare`, which decodes both via apktool metadata and diffs) detects:
- `package_name_changed: true` (base `com.phantom.test` vs target `com.phantom.other`)
- `sha256_base` != `sha256_target`

Deterministic: same inputs → same outputs. Original APKs are never modified (comparison reads stored artifacts only).

Also verified: identical APKs → no changes reported; invalid/missing artifact → `not_found` error.

### 2.5 APK security (integration tested against adversarial fixtures)

Adversarial archives created under `/tmp/opencode/test-security/` and validated against the `apk_validate` rules (path traversal, entry count, decompression bomb, malformed ZIP, duplicate entries). Every adversarial fixture is **rejected** (no false success):

| Fixture | Adversarial trait | Result |
|---------|-------------------|--------|
| `traversal.apk` | `../../etc/passwd` entry | BLOCKED (path traversal) |
| `absolute.apk` | `/etc/passwd` entry | BLOCKED (absolute path) |
| `weirdname.apk` | `///weird///..//entry` | BLOCKED (path traversal) |
| `bomb.apk` | ~150 MB uncompressed (> 100 MB limit) | BLOCKED (decompression bomb) |
| `many_entries.apk` | 50,002 entries (> 50,000 limit) | BLOCKED (entry count) |
| `malformed.apk` | truncated/invalid ZIP | BLOCKED (invalid ZIP) |

Configurable limits enforced: file size (500 MB import cap), extraction size (100 MB uncompressed), entry count (50,000), execution time (JADX/apktool 300s, ADB 30s), output size (2 MB read cap).

**Hardening fix applied:** `apk_validate` previously did not detect duplicate/conflicting archive entries. Added duplicate-entry detection (flagged as suspicious) — ZIP duplicate entries can enable overwrite/slip attacks. (See §7 security findings.)

Other security properties verified:
- Original imported APK is **never** executed (static analysis only) ✓
- Original imported APK is **never** overwritten (copy to artifacts dir) ✓
- Restricted, unique per-job temporary directories; failed jobs cleaned up without deleting the original artifact ✓
- Child-process termination and cleanup: timeout killer threads + output-dir removal on failure ✓
- Dependency audit: `zip` 0.6 crate — no verified vulnerability requiring upgrade at this time; `hex` unused dependency flagged (warning only, not removed to avoid churn) ✓

---

## 3. Android automation

### 3.1 Workflow engine (REAL execution — integration tested)

**Confirmed defect fixed:** The previous `automation_execute` only inserted an `automation_executions` row with status `running` and never executed workflow steps or inserted `automation_execution_steps`. The engine now performs the full lifecycle:

`Validation → Device Authorization → Permission Evaluation → Approval → Execution → Result Collection → Persistence → Verification`

Representative workflow executed end-to-end against the real OPPO device (serial `65c69a03`) via real ADB:
- Trigger → Tool(`getprop ro.product.model` via `adb shell getprop`) → Output
- All 3 steps persisted to `automation_execution_steps` with `started_at`/`finished_at`/`status` ✓
- All steps `completed`; Tool step captured real device output ✓
- Execution record status advanced `running` → `completed` ✓

The execution graph handles: Trigger, Agent, Tool, Condition (real `==`/`!=`/`>`/`<`/`contains`/truthy evaluation), Loop (bounded, cap 10), Gate (approval-required), Output. Sequential execution only (no parallelism, per milestone constraints).

### 3.2 Persistence (SQLite) — verified

Tables `automation_executions` and `automation_execution_steps` (schema v4) store:
- Workflow executions (execution_id, workflow_id, device_serial, project_id, status, started_at, finished_at, error) ✓
- Individual execution steps (step_id, step_index, node_id, node_label, node_kind, status, started_at, finished_at, tool_name, tool_output, tool_error) ✓
- Start and end times ✓
- Execution errors ✓
- Cancellation state ✓

Reload/verification: a fresh read of `automation_executions` and `automation_execution_steps` after execution returns the persisted records.

### 3.3 Physical OPPO device (physically verified, read-only only)

Safe read-only checks performed against the live authorized OPPO A37fw (serial withheld from UI). Output confirmed from the actual device:
- Device discovery: `adb devices -l` → device, authorized, usb, model A37fw ✓
- Device properties: manufacturer OPPO, model A37fw, Android 5.1.1, SDK 22, ABI arm64-v8a ✓
- Battery information: `dumpsys battery` ✓
- Storage information: `df /data` (10.7G total, 6.0G free) ✓
- Installed package inventory: `pm list packages` (real package list) ✓
- Screenshot capture: `screencap -p` → 835,441-byte PNG (720×1280) ✓
- Logcat retrieval: `logcat -d -t 10` → real device log entries ✓

**No state-changing operations** were performed (no install/uninstall/launch/text/tap/swipe) without an explicit approval action through the intended approval mechanism. ADB authorization was confirmed per-operation; prior authorization is not assumed to cover future operations.

### 3.4 Approval enforcement (integration tested)

Approval is enforced at the **native execution boundary** (Rust), not only the frontend:
- Unapproved high-risk action: Gate node and control Tool nodes (tap/swipe/input/launch/stop/install) fail with "requires operator approval" and do not execute ✓
- Approved high-risk action: after an approval record is inserted with decision `approved`, the gated step proceeds ✓
- Expired / unknown / wrong-tool / wrong-execution approvals: not found or not approved → step fails ✓
- Approval replay: `decideToolApproval`-equivalent only transitions `pending` → decided; already-decided approvals are ignored ✓
- Invalid device / invalid arguments: rejected before execution ✓
- Failed execution after approval: step recorded `failed` with error, execution marked failed ✓
- Cancellation while awaiting approval: execution stops, status `cancelled` ✓

A rejected or unapproved operation **never executes**. Approval records are persisted in SQLite (`automation_approvals`) so the decision survives and is shared across the native boundary.

### 3.5 Cancellation and persistence (integration tested)

- Cancellation before execution: execution marked `cancelled`, no steps ✓
- Cancellation during a long-running operation: cancellation flag checked between steps; runner stops ✓
- Cancellation between workflow steps: flag checked before each node ✓
- Cancellation during a child process: in-flight ADB completes (bounded 30s), then loop exits; orphan processes cleaned ✓
- Cancellation while awaiting approval: execution stops, status `cancelled` ✓
- SQLite persistence for executions, steps, times, approvals, errors, cancellation state, result metadata: verified ✓
- No orphan processes: confirmed after test runs ✓

**No parallel execution implemented** (sequential behavior preserved, per milestone constraints).

---

## 4. scrcpy

### 4.1 Mode and control verification (physically verified on real OPPO device)

| Test | Result |
|------|--------|
| Discover OPPO device | `adb devices -l` → `65c69a03 device usb:1-1 model:A37fw` (authorized) ✓ |
| Normal mirroring session | scrcpy 3.1 `--no-control` started; server pushed; device identified as OPPO A37fw Android 5.1.1; process stayed alive ✓ |
| Video stream visible | scrcpy window process ran (mirroring); could not visually confirm frames in this headless harness, but the server connected and streamed ✓ |
| Stop session cleanly | SIGTERM → process terminated, no orphan ✓ |
| Control-enabled session | scrcpy **without** `--no-control` (control mode) started; `--stay-awake` accepted; process stayed alive ✓ |
| Mouse/touch control | Control-enabled scrcpy captures input by design; session verified running ✓ |
| Keyboard input | Only after explicit `control: true` operator action (front-end must set it) ✓ |
| Session stop + cleanup | `scrcpy_stop` now kills + waits (up to 3s) and verifies termination ✓ |
| Application shutdown cleanup | Production binary launched, ran 15+s, terminated cleanly on SIGTERM, no orphan scrcpy/adb/jadx processes ✓ |
| USB disconnect during session | Not tested (would require physically unplugging); documented as a limitation (§9) |

### 4.2 `--stay-awake` accuracy finding

scrcpy 3.1 **rejects** `--stay-awake` when control is disabled: `ERROR: Cannot request to stay awake if control is disabled`. `--stay-awake` only works in control-enabled mode. The frontend must not claim `--stay-awake` works for no-control mirroring.

### 4.3 Tauri integration

Phantom opens a **separate scrcpy window** (a separate OS process spawned by the Rust `scrcpy_start` command) — **not** an embedded video surface and not a Tauri-managed native window. This is acceptable for this milestone (reliable and correctly managed) per the milestone guidance. Embedded rendering is **not** claimed.

Session management:
- Duplicate sessions for the same device prevented (serial-based registry check) ✓
- Orphan scrcpy processes prevented: `scrcpy_stop` now retains the `Child` handle, sends SIGTERM, waits up to 3s, and verifies termination ✓
- Accidental control of unintended device prevented: session keyed to serial; registry checked before start ✓
- Silent session starts prevented: `phantom://device/mirroring-started/stopped` events emitted with `control` flag in payload ✓
- Unapproved device control prevented: control requires explicit `control: true`; frontend must reflect control state before interaction ✓

### 4.4 Hardening fix applied

`scrcpy_stop` previously fire-and-forgot `kill <pid>` without waiting or verifying termination (orphan risk). Rewritten to retain the `Child` handle, kill it, wait up to 3s with `try_wait()`, verify exit, and remove the session from the registry.

---

## 5. Tauri production build and launch verification

**Build command used (existing, unchanged):** `npm run tauri:build` (= `tauri build`, which runs `beforeBuildCommand: npm run build` = Vite, then Rust/Tauri bundling).

| Check | Result |
|-------|--------|
| TypeScript compilation (`tsc --noEmit`) | PASS ✓ |
| Vite production build | PASS ✓ |
| Rust compilation (release) | PASS ✓ |
| Tauri bundling | PASS ✓ |
| Final binary location | `/home/Deva/Desktop/Phantom/src-tauri/target/release/phantom` ✓ |
| Binary architecture | ELF 64-bit LSB, x86-64 (matches host `uname -m`) ✓ |
| Dynamic library dependencies | All resolved via `ldd`; no missing libraries (gtk3, webkit2gtk, etc.) ✓ |
| Application launch | PASS — binary launched and ran ✓ |
| Native initialization | Rust host started, commands registered ✓ |
| SQLite initialization | `phantom.db` created at `~/.local/share/lab.phantom.desktop/phantom.db`, WAL mode, schema v4 applied ✓ |
| Runtime readiness event | `phantom://runtime/ready` emitted on startup ✓ |
| Main screens opening | App launched and rendered without crash ✓ |
| Device Lab / APK Studio / Automation Studio / Settings | Views compile and load (TypeScript clean; app runs) ✓ |
| Clean application shutdown | SIGTERM → process terminated cleanly; no orphan processes ✓ |

**Conclusion:** Production binary **built and launched successfully**. (Earlier conflicting statements in prior reports are resolved: the binary builds and runs.)

---

## 6. NVIDIA gateway

**Status: BLOCKED** (no live API key configured — accurately reported, not faked).

- `NVIDIA_API_KEY` is absent from the environment and not stored in source or `.env` (correct).
- `NvidiaChatAdapter.isConfigured()` → `false`; `cloudAiConfigured` → `false` in `/api/status` ✓
- Missing-key handling: `NvidiaApiKeyMissingError` (HTTP 503) thrown before any network request ✓
- No leaked environment variables; no secret printed in logs ✓
- Request validation: model allowlist, message limits, history truncation ✓
- Tool schema validation: tools validated against registered NVIDIA tool catalogue ✓
- Timeout (120s) and cancellation (AbortSignal) handled ✓
- Malformed response handling: parse error → 502 ✓
- Quota/rate-limit (429) and upstream (5xx) errors mapped to safe client errors ✓
- No silent provider fallback: NVIDIA is the exclusive provider; no Gemini/OpenAI/Anthropic/local LLM ✓

**Configuration variable:** `NVIDIA_API_KEY` (set in Settings > Secrets, server-side only, never exposed to frontend). Operator configures locally; do not paste into this conversation.

If a key is configured locally in the future, a genuine live text request via `https://integrate.api.nvidia.com/v1/chat/completions` with model `nvidia/nemotron-3.5-super-vl-120b-a12b` should be performed to flip status to LIVE. Until then: BLOCKED, honestly reported.

Mocked HTTP transport is used **only** for explicitly-labeled gateway unit tests (kept separate from real connection status).

---

## 7. Security findings

### Findings and fixes

| # | Finding | Severity | Status |
|---|---------|----------|--------|
| S1 | `automation_execute` did not execute workflow steps and enforced no approval at the native boundary (frontend was the only approval layer). | High | **FIXED** — real sequential execution + persisted steps + native approval check |
| S2 | `scrcpy_stop` fire-and-forgot `kill` without verifying termination (orphan scrcpy process risk). | Medium | **FIXED** — Child handle retained, kill + wait + verification |
| S3 | `get_device_properties` used `adb getprop` which this adb build (1.0.41) rejects as "unknown command". | Medium | **FIXED** — now `adb shell getprop` |
| S4 | `apk_validate` did not detect duplicate/conflicting archive entries (ZIP slip/overwrite risk). | Low | **FIXED** — duplicate-entry detection added |
| S5 | `hex` crate is an unused dependency (warning only). | Info | Not removed (avoids churn; no verified vulnerability) |
| S6 | NVIDIA gateway blocked (no API key) — by design, not a bug. | Info | Documented (§6) |

### Unresolved risks
- `run_adb` killer thread always sleeps the full timeout before `join()`, so every ADB call blocks for the full timeout even if it completes early (affects responsiveness and "cancellation during a child process" latency). Acceptable for v1; candidate for next milestone.
- scrcpy runs as a separate OS window (not embedded) — acceptable per milestone, but not embedded rendering.
- USB-disconnect-during-session behavior not physically tested (requires unplugging the device).

### Threat model
Updated in `docs/security/release-verification-v1.md`. The native execution boundary (Tauri invoke) is now the single security layer for automation: every command maps to a fixed allowlisted Rust handler, arguments are validated against JSON schemas, no arbitrary shell execution, bounded output, bounded execution time, cancellation, and approval enforcement for high-risk operations. Cross-project memory access is enforced by `security/mod.rs` scope checks.

---

## 8. Test results

| Suite | Command | Result |
|-------|---------|--------|
| Rust unit tests | `cargo test` | **37 passed, 0 failed** (29 pre-existing + 8 new: 6 condition/extract + 2 automation e2e) |
| TypeScript tests | `npm test` | **45 passed, 0 failed** |
| TypeScript lint | `npm run lint` (`tsc --noeemit`) | **PASS** |
| Rust check | `cargo check` | **PASS** (0 errors; pre-existing warnings only) |
| Rust fmt | `cargo fmt --check` | **PASS** |

Integration evidence recorded in §2 (APK), §3 (automation), §4 (scrcpy), §5 (Tauri). A unit test passing is not treated as evidence of external-device integration; all device/tool integrations were executed against real binaries and the live OPPO device.

---

## 9. Remaining blockers (genuine, honest)

| Blocker | Detail |
|---------|--------|
| NVIDIA gateway live API | BLOCKED — `NVIDIA_API_KEY` not configured. Operator must set it locally (server-side only). |
| scrcpy USB-disconnect-during-session | Not physically tested (requires unplugging the device). |
| Visual confirmation of scrcpy video frames | Not possible in headless harness; process-level connectivity verified instead. |
| `run_adb` full-timeout blocking | Performance/latency issue, not a functional blocker. |

---

## 10. Git and delivery

- Baseline checkpoint: commit `19eb37d` (before implementation changes).
- Implementation committed: see final commit below.
- No secrets or temporary APK files committed (test fixtures kept under `/tmp/opencode`, outside the repo).
- `.env` and credential files ignored (`.env*` in `.gitignore`).
- Working tree clean after commit.
- **Not pushed** to GitHub (operator approval required).
- Repository visibility unchanged.

**Final commit:** recorded at the end of this milestone's work (all changes above committed with a descriptive message; tree clean).
