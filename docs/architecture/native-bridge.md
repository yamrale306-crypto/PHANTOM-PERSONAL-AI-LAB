# Native Bridge

**Status:** Implemented (TypeScript adapters + Rust command source); Rust binary compilation blocked on missing system dev libraries.

## Design

The Phantom Native Host Bridge exposes **safe, typed native operations** to the React application through Tauri `invoke()`. It is the foundation for future Fedora and Android integrations.

```
React Frontend
      |
      v
Phantom Native Runtime (nativeBridge.ts)
      |
      v
Tauri IPC (invoke)
      |
      v
Rust Command Layer
      |
      +-- Host Information
      +-- Database (SQLite)
      +-- ADB (read-only allowlist)
      +-- Tool Health
      +-- Events
      +-- Security Policy
```

## Typed commands

All commands are defined in `src-tauri/src/commands/` with typed request/response models in `src-tauri/src/models/mod.rs` and mirrored TypeScript interfaces in `src/services/nativeBridge.ts`.

| Command | Purpose | Source of truth |
|---------|---------|-----------------|
| `get_host_status` | OS info + tool health | Rust `host.rs` |
| `get_host_capabilities` | Boolean capability summary | Rust `host.rs` |
| `get_native_runtime_info` | Runtime boundary description | Rust `host.rs` |
| `get_application_version` | Version for display | Rust `host.rs` |
| `get_tool_health` | Individual tool probe | Rust `host.rs` |
| `get_adb_discovery` | Read-only `adb devices -l` | Rust `adb.rs` |
| `create_memory_entry` | SQLite memory create | Rust `memory.rs` |
| `get_memory_entry` | SQLite memory read (isolated) | Rust `memory.rs` |
| `list_memory` | List + paginate (isolated) | Rust `memory.rs` |
| `update_memory_entry` | SQLite memory update (isolated) | Rust `memory.rs` |
| `delete_memory_entry` | SQLite memory delete (isolated) | Rust `memory.rs` |
| `search_memory` | Search across scopes (isolated) | Rust `memory.rs` |
| `create_backup` | SQLite online backup + SHA-256 | Rust `backup.rs` |
| `list_backups` | List backup manifests | Rust `backup.rs` |
| `verify_backup` | Checksum + integrity validation | Rust `backup.rs` |

## Security rules

- **Fixed command allowlist:** ADB only allows `devices` and `version` subcommands.
- **Argument arrays, never shell concatenation:** `std::process::Command` with explicit `.arg()` calls.
- **No arbitrary shell input:** There is no general-purpose shell/exec command. Per project rules, a general-purpose unrestricted shell command is never provided to an AI agent.
- **Timeouts:** ADB commands have a 10-second timeout with process kill on expiry.
- **Output limits:** ADB output capped at 64 KiB.
- **Input validation:** Every command input validated in Rust before execution.

## Tool health states

Each probe distinguishes: `connected`, `available`, `not-installed`, `not-configured`, `disconnected`, `error`. No imaginary device connections are displayed.

## Frontend adapter

`src/services/nativeBridge.ts` exports `invoke()` wrappers and helpers:
- `adaptToolHealth()` → `BridgeHealth[]` for Device Lab / Settings
- `adaptAdbDevices()` → `AdbDeviceDescriptor[]`
- `subscribeToPhantomEvents()` for native event subscription
- `isTauriAvailable()` for runtime gating
