# Native Security Boundaries

**Status:** Implemented (source); end-to-end verification pending Tauri binary build.

## Least-privilege capabilities

`src-tauri/capabilities/default.json` declares only `core:default`. No `fs-all`, no `shell-all`, no unrestricted filesystem or shell permissions are exposed to the frontend.

## What is NOT exposed

- **No general-purpose unrestricted shell executor.** Per project rules, Phantom never provides an arbitrary shell command to an AI agent or frontend.
- **No arbitrary filesystem access.** File operations are not exposed as generic capabilities.
- **No arbitrary remote websites.** CSP blocks remote content; the privileged window loads local Tauri assets only.
- **No credentials in events or command responses.** `PhantomError` returns safe codes/messages.

## Command validation

Every Rust command handler validates its input before acting:
- ADB: fixed allowlist (`devices`, `version`), argument arrays only, 10s timeout, 64 KiB output cap
- Memory: scope ownership resolved and checked before any SQL
- Backup: online backup API, checksum + integrity validation

## Error contract

`PhantomError { code, message }` — safe codes (`NOT_INSTALLED`, `NOT_CONFIGURED`, `DISCONNECTED`, `INVALID_INPUT`, `NOT_FOUND`, `ACCESS_DENIED`, `DATABASE_ERROR`, `TIMEOUT`, `ERROR`, `TIMEOUT`). No raw shell output, stack traces, or credentials leak to the frontend.

## Centralized permission evaluator

`src-tauri/src/security/mod.rs` provides `check_scope_owner()`, `check_global_write()`, `check_application_belongs_to_project()`. Security checks are **not scattered into React components**.

## Threat model

See `docs/security/threat-model.md`.
