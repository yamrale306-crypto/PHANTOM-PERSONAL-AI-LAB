# Permissions

**Status:** Implemented (source).

## Permission categories

| Category | Allowed | Requires |
|----------|---------|----------|
| Read | System info, device status, permitted logs, project memory, APK metadata | Scope ownership |
| Write | Files, APK resources, rebuild APKs, project config, memory records | Explicit permission |
| Execute | Launch external tools, run tests, install APKs, device actions, security instrumentation | Execution policy |
| Intrusive security | Authorized target scope, operator approval, logged execution, cancellation, evidence collection, result verification | Explicit authorized scope + approval |

## Evaluator

`src-tauri/src/security/mod.rs` — `check_scope_owner()`, `check_global_write()`, `check_application_belongs_to_project()`. All command handlers call these before acting.

## Memory isolation

Backend-enforced per scope (project/agent/application/session/global). Cross-scope access blocked without explicit grant. See `docs/database/memory-isolation.md`.

## ADB

Read-only `adb devices -l` via fixed allowlist. No rooting, no APK install, no permission changes, no bootloader unlock, no data wipe without explicit approval and policy.
