# PHANTOM — RELEASE VERIFICATION & HARDENING v1 — BASELINE

**Snapshot taken before any implementation changes for this milestone.**

## 1. Starting repository state

| Item | Value |
|------|-------|
| Working directory | `/home/Deva/Desktop/Phantom` |
| Branch | `main` (only local branch; `checkpoint/nvidia-oppo-integration` also exists) |
| Remote tracking | `origin/main` — local branch is **ahead by 13 commits** |
| Starting commit | `f6cb9ba` — "CHECKPOINT: Frida readiness check + Device Lab enhancements" |
| HEAD commit | `f6cb9ba` |
| Working tree | Clean for tracked files; **3 untracked entries**: `docs/android/`, `docs/apk/`, `docs/reports/apk-automation-v1.md` |
| Git status | `On branch main`, ahead of `origin/main` by 13 commits, untracked files present |
| `.gitignore` | Ignores `node_modules/`, `build/`, `dist/`, `coverage/`, `.DS_Store`, `*.log`, `.env*` (except `!.env.example`), `src-tauri/target/`, `src-tauri/gen/` |
| `.env.example` | Present; defines `NVIDIA_API_KEY=`, `APP_URL=`, `PHANTOM_HOST=`, `PHANTOM_API_TOKEN=` |
| No `.env` file committed (correct — `.env*` ignored) |

## 2. Files inspected (starting inspection, §2)

- `package.json` — scripts: `dev`, `tauri:dev`, `tauri:build` (`tauri build`), `build` (`vite build`), `lint` (`tsc --noEmit`), `test` (tsx test runner over 4 test files)
- `Cargo.toml` / `Cargo.lock` — Tauri 2, rusqlite (bundled), zip 0.6, sha2, sha1, base64, lazy_static, serde, chrono, uuid, tauri-build
- `src-tauri/tauri.conf.json` — productName PHANTOM, frontendDist `../dist`, one main window, CSP with `unsafe-inline` scripts/styles, connect-src loopback
- `src-tauri/capabilities/default.json`
- Native commands: `commands/apk.rs`, `commands/automation.rs`, `commands/adb.rs`, `commands/adb_ext.rs`, `commands/scrcpy.rs`, `commands/host.rs`, `commands/memory.rs`, `commands/backup.rs`, `errors/mod.rs`, `events/mod.rs`, `lib.rs`, `main.rs`
- `security/mod.rs` — `CallerContext`, `check_scope_owner`, `check_global_write`, `check_application_belongs_to_project`
- `database/schema.rs` (SCHEMA_VERSION 3), `database/connection.rs`, `database/models.rs`, `database/mod.rs`
- `server.ts`, `server/nvidiaGateway.ts`, `server/security.ts`, `server/toolRegistry.ts`, `server/toolExecutor.ts`, `server/toolTypes.ts`, `server/agentPolicy.ts`, `server/memoryStore.ts`
- `src/services/nativeBridge.ts`, `src/services/contracts.ts`, `src/services/runtime.ts`, `src/services/engineeringAdapters.ts`, `src/services/agentOrchestrator.ts`
- `src/state/types.ts`, `src/state/storeLogic.ts`, `src/state/engineeringLogic.ts`, `src/state/engineeringSeed.ts`, `src/state/seedData.ts`
- Frontend views: `App.tsx`, `AutomationStudioView.tsx`, `DeviceLabView.tsx`, `ApkStudioView.tsx`, `ModelGatewayView.tsx`, `SettingsView.tsx`, etc.
- Docs: `docs/apk/*`, `docs/android/*`, `docs/security/*`, `docs/reports/apk-automation-v1.md`, `docs/reports/native-foundation-v1.md`

## 3. Toolchain verified present

| Tool | Version | Location |
|------|---------|----------|
| cargo | 1.100.1 | `~/.cargo/bin/cargo` |
| rustc | (toolchain) | — |
| node | v24.24.0 | `~/.local/node-v24.24.0/bin/node` |
| npm | 11.21.3 | — |
| adb | 1.0.41 | `~/.local/bin/adb` |
| scrcpy | 3.1 | `~/.local/bin/scrcpy` |
| jadx | 1.5.2 | `~/.local/bin/jadx` |
| apktool | 2.11.1 | `~/.local/bin/apktool` |
| java | openjdk 25.0.5.1 | `/usr/bin/java` |
| aapt2 / apksigner / d8 / dexdump | Android SDK build-tools 34.0.0 | `~/.local/android-sdk/build-tools/34.0.0/` |
| d2j-smali | present | `~/.local/bin/d2j-smali` |
| androguard | 4.1.4 | python3 site-packages |

## 4. Physical test device

| Item | Value |
|------|-------|
| Serial | `65c69a03` |
| State | `device usb:1-1` (AUTHORIZED) |
| Product/model | `A37fw` / `A37fw` |
| Manufacturer | OPPO |
| Android release | 5.1.1 |
| SDK | 22 |
| CPU ABI | arm64-v8a |
| Connected | Yes — `adb devices -l` returns the device |

## 5. Test APK fixtures

| Fixture | Path | SHA-256 | Notes |
|---------|------|---------|-------|
| Invalid fixture (plain-text manifest + fake DEX) | `/tmp/opencode/test_apk/test.apk` | `93eebf015384bdcf2893b4b42370f823cc0d658d4ba965f3798f7fc304666434` | 425 bytes; `AndroidManifest.xml` is plain text (not compiled binary XML); `classes.dex` is "fake dex.\n". **JADX and apktool both FAIL** against this (exit 1, no real output). Kept for malformed/adversarial archive security testing. |
| Real fixture (built locally, not downloaded) | `/tmp/opencode/test_apk/phantom_test.apk` | `ac01b738f1ca4f38dcb4cf9cb5bfc81b6bdcfa52657241da36817fe2d963147a` | 3774 bytes; package `com.phantom.test`, versionCode 1, versionName 1.0, minSdk 21, targetSdk 22; compiled binary manifest + real DEX + resources.arsc. **JADX and apktool both succeed** (exit 0, real output). |

The real fixture was built locally with `aapt2` + `d2j-smali` + Python `zipfile` (no network download).

## 6. Existing test results (pre-change)

| Suite | Command | Result |
|-------|---------|--------|
| Rust unit tests | `cargo test` (in `src-tauri/`) | **29 passed, 0 failed** |
| TypeScript tests | `npm test` | **45 passed, 0 failed** |
| TypeScript lint | `npm run lint` (`tsc --noEmit`) | **pass (exit 0)** |
| Rust check | `cargo check` | **pass (exit 0)**, 46 warnings (unused `hex` dep, unused structs/functions, fmt diffs) |
| Rust fmt | `cargo fmt --check` | **FAIL** — formatting diffs in `src/commands/adb_ext.rs` (allowlist formatting, fn signature wrapping, chain wrapping) |

## 7. Known gaps / confirmed defects (pre-change)

1. **Automation execution is not real.** `automation_execute` (Rust) inserts an `automation_executions` row with status `running` but never executes workflow steps, never inserts `automation_execution_steps`, and never updates status to completed/failed. The frontend polls `automation_get_execution` and sees zero steps forever. Workflow definitions live only in frontend `WorkspaceState`, not in SQLite.
2. **No approval enforcement at the native automation boundary.** `automation_execute` ignores `project_id` (`let _ = req.project_id;`) and performs no permission/approval check. A rejected/unapproved operation can execute via the Tauri invoke path. The Express `/api/nvidia/execute-tool` path DOES enforce approval, but the Tauri native path does not.
3. **scrcpy process lifecycle.** `scrcpy_start` spawns scrcpy but does not retain the `Child` handle; `scrcpy_stop` runs `kill <pid>` via a fire-and-forget `spawn` without waiting or verifying termination. Orphaned scrcpy processes are possible.
4. **`cargo fmt --check` fails** — formatting not clean.
5. **NVIDIA gateway:** no `NVIDIA_API_KEY` configured → `isConfigured() == false` → live status BLOCKED. No key in source or `.env` (correct).
6. `ApkJobRecord` struct and `CallerContext`/`check_application_belongs_to_project` are unused (warnings only).

## 8. Recovery checkpoint reference

A recoverable checkpoint commit will be created immediately after this baseline is recorded, before any implementation changes. It will be referenced in the final report.
