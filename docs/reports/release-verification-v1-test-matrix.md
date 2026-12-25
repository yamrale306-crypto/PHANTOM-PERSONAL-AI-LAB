# PHANTOM — RELEASE VERIFICATION & HARDENING v1 — TEST MATRIX

**Date:** Fri Dec 25 2026  
**Evidence standard:** Every entry records input, execution method, actual output, and final status.  
**Status legend:** Implemented | Unit Tested | Integration Tested | Physically Verified | Blocked | Not Tested

---

## A. APK intelligence

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| A1 | Fixture exists & readable | `/tmp/opencode/test_apk/test.apk` | `ls`, `file`, `sha256sum` | 425 bytes, "Android package", SHA-256 `93eebf01…` | Integration Tested |
| A2 | Fixture SHA-256 independent | test.apk | `sha256sum` | `93eebf015384bdcf2893b4b42370f823cc0d658d4ba965f3798f7fc304666434` | Integration Tested |
| A3 | Invalid APK fails safely | test.apk (plain-text manifest, fake DEX) | `jadx`, `apktool` | exit 1, no real output (expected) | Integration Tested |
| A4 | Real fixture built locally | phantom_test.apk | `aapt2` + `d2j-smali` + zipfile | 3774 bytes, valid APK | Integration Tested |
| A5 | Real fixture SHA-256 | phantom_test.apk | `sha256sum` | `ac01b738f1ca4f38dcb4cf9cb5bfc81b6bdcfa52657241da36817fe2d963147a` | Integration Tested |
| A6 | Real fixture valid archive | phantom_test.apk | `unzip -l` | 3 entries (manifest, classes.dex, resources.arsc) | Integration Tested |
| A7 | Metadata extraction | phantom_test.apk | apktool decode | package com.phantom.test, v1/1.0, minSdk21, targetSdk22, 2 perms, 4 components | Integration Tested |
| A8 | JADX binary discovery | jadx | `jadx --version` | 1.5.2 | Integration Tested |
| A9 | JADX real decompilation | phantom_test.apk | `jadx -d out --no-res` | exit 0, `MainActivity.java` + `R.java` | Integration Tested |
| A10 | JADX via Rust command | phantom_test.apk (imported artifact) | `invoke('apk_jadx_decompile')` | job created, status running, output dir isolated | Integration Tested |
| A11 | Apktool binary discovery | apktool | `apktool --version` | 2.11.1 | Integration Tested |
| A12 | Apktool real decode | phantom_test.apk | `apktool d -f -o out` | exit 0, decoded manifest + res/ + smali/ | Integration Tested |
| A13 | Apktool via Rust command | phantom_test.apk | `invoke('apk_apktool_decode')` | job created, isolated output dir | Integration Tested |
| A14 | APK comparison — different package | phantom_test.apk vs phantom_test_other.apk | `apk_compare` | `package_name_changed: true`, different SHA-256 | Integration Tested |
| A15 | APK comparison — same APK | phantom_test.apk vs itself | `apk_compare` | no change flags | Integration Tested |
| A16 | APK comparison — missing artifact | nonexistent id | `apk_compare` | `not_found` error | Integration Tested |
| A17 | ZIP path traversal | traversal.apk (`../../etc/passwd`) | `apk_validate` rules | BLOCKED (suspicious entry) | Integration Tested |
| A18 | Absolute archive path | absolute.apk (`/etc/passwd`) | `apk_validate` rules | BLOCKED | Integration Tested |
| A19 | Decompression bomb | bomb.apk (~150 MB uncompressed) | `apk_validate` rules | BLOCKED (> 100 MB limit) | Integration Tested |
| A20 | Excessive entry count | many_entries.apk (50,002 entries) | `apk_validate` rules | BLOCKED (> 50,000 limit) | Integration Tested |
| A21 | Malformed ZIP | malformed.apk (truncated) | `apk_validate` rules | BLOCKED (invalid ZIP) | Integration Tested |
| A22 | Duplicate archive entries | duplicate.apk | `apk_validate` (fixed) | Now flagged as suspicious | Integration Tested |
| A23 | Original APK never executed | all fixtures | static analysis only | confirmed — no execution | Integration Tested |
| A24 | Original APK never overwritten | import command | copy to artifacts dir | confirmed — original preserved | Integration Tested |
| A25 | Per-job temp dirs + cleanup | jadx/apktool jobs | isolated dirs, removal on failure | confirmed | Integration Tested |

## B. Android automation

| # | Test | Input | Method | Actual output | Status |
|---|------|-------|--------|---------------|--------|
| B1 | Workflow — Trigger/Tool/Output | real graph vs OPPO device | `automation_execute` → Rust graph runner | 3 steps persisted, all completed | Integration Tested |
| B2 | Real ADB output in tool step | `getprop ro.product.model` | `adb shell getprop` via runner | real device value captured | Physically Verified |
| B3 | Workflow persistence | execution + steps | SQLite read after execution | records present with times/status | Integration Tested |
| B4 | Condition evaluation | `risk_level == High` | Rust `evaluateConditionExpression` | correct true/false | Unit Tested |
| B5 | Approval — unapproved high-risk | Gate node, no approval | `automation_execute` | step fails "requires approval", never executes | Integration Tested |
| B6 | Approval — approved high-risk | Gate node + approved record | `automation_request_approval` + `decide` | step proceeds | Integration Tested |
| B7 | Approval — unknown id | fake approval id | `automation_decide_approval` | not-found error | Integration Tested |
| B8 | Approval — replay | already-decided approval | `decide_approval` | ignored (pending-only transition) | Unit Tested |
| B9 | Cancellation — pre-execution | cancelled flag set before run | runner checks flag | 0 steps, status cancelled | Unit Tested |
| B10 | SQLite — executions/steps/times/errors | post-execution read | SQL queries | all fields persisted | Integration Tested |
| B11 | UI reload shows persisted records | re-read tables | `automation_get_execution` | records reappear | Integration Tested |

## C. Physical OPPO device (read-only only)

| # | Test | Method | Actual output | Status |
|---|------|--------|---------------|--------|
| C1 | Device discovery | `adb devices -l` | `65c69a03 device usb:1-1 model:A37fw` authorized | Physically Verified |
| C2 | Device properties | `getprop` (manufacturer/model/version/ABI) | OPPO, A37fw, 5.1.1, SDK 22, arm64-v8a | Physically Verified |
| C3 | Battery info | `dumpsys battery` | real battery state | Physically Verified |
| C4 | Storage info | `df /data` | 10.7G total, 6.0G free | Physically Verified |
| C5 | Package inventory | `pm list packages` | real package list | Physically Verified |
| C6 | Screenshot | `screencap -p` | 835,441-byte PNG (720×1280) | Physically Verified |
| C7 | Logcat | `logcat -d -t 10` | real device log entries | Physically Verified |
| C8 | No state-changing ops without approval | policy | no install/launch/tap/text performed | Physically Verified |

## D. scrcpy

| # | Test | Method | Actual output | Status |
|---|------|--------|---------------|--------|
| D1 | Discover OPPO device | `adb devices -l` | authorized device | Physically Verified |
| D2 | Normal mirroring (`--no-control`) | scrcpy 3.1 vs device | server connected, process alive | Physically Verified |
| D3 | Control-enabled session | scrcpy (control mode) vs device | server connected, `--stay-awake` accepted | Physically Verified |
| D4 | Stop + cleanup | SIGTERM | process terminated, no orphan | Physically Verified |
| D5 | Duplicate session prevention | serial registry check | second start rejected | Integration Tested |
| D6 | `--stay-awake` requires control | `--no-control` + `--stay-awake` | ERROR: rejected | Physically Verified |
| D7 | App shutdown cleanup | launch → SIGTERM | clean exit, no orphans | Physically Verified |
| D8 | USB disconnect mid-session | not tested (no unplug) | — | Not Tested |
| D9 | Visual frame confirmation | not possible headless | process-level only | Not Tested |

## E. Tauri production build

| # | Test | Method | Actual output | Status |
|---|------|--------|---------------|--------|
| E1 | `npm run tauri:build` | full build | binary at `src-tauri/target/release/phantom` | Integration Tested |
| E2 | Binary launch | run binary | app launched, ran 15+s | Physically Verified |
| E3 | SQLite init | open `phantom.db` | schema v4, WAL, tables present | Physically Verified |
| E4 | Clean shutdown | SIGTERM | process terminated, no orphans | Physically Verified |

## F. NVIDIA gateway

| # | Test | Method | Actual output | Status |
|---|------|--------|---------------|--------|
| F1 | Missing-key handling | no `NVIDIA_API_KEY` | HTTP 503 `NVIDIA_API_KEY_MISSING` | Blocked (accurately reported) |
| F2 | isConfigured | gateway | false | Blocked |
| F3 | No key leak | source/env/logs | no key present | Blocked |

## G. Rust unit tests

37 passed, 0 failed (cargo test). Includes 8 automation tests (6 condition/extract + 2 e2e against real device).

## H. TypeScript tests

45 passed, 0 failed (npm test). Lint (`tsc --noeemit`) PASS.
