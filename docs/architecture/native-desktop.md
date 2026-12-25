# Native Desktop Architecture (Tauri 2)

**Status:** Implemented (source complete); binary compilation blocked on missing Fedora system dev libraries (see [Build blocker](#build-blocker)).

## Overview

PHANTOM is packaged as a Fedora-native desktop application using **Tauri 2** + **Rust**, with the existing **React 19** frontend preserved unchanged. The application is NOT rebuilt from scratch — the browser preview codebase is the frontend, and a Rust native host is added around it.

## Stack

| Layer | Technology | Role |
|-------|-----------|------|
| Shell | Tauri 2 | Native desktop window, IPC, event bridge, capability security |
| Frontend | React 19 + TypeScript + Vite | Existing UI, unchanged |
| Native language | Rust 1.100.1 | Command layer, database, ADB, events, security |
| Database | SQLite (rusqlite, bundled) | Persistent memory, WAL mode |
| AI | Google Gemini (server-side, @google/genai) | Cloud-only, Express gateway preserved |
| Packaging | `cargo tauri build` | Linux desktop package |

## Directory layout

```
PHANTOM-PERSONAL-AI-LAB/
├── src/                 # Existing React frontend (unchanged)
├── src-tauri/           # NEW: Rust native host
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/
│   │   └── default.json        # least-privilege capability set
│   └── src/
│       ├── main.rs             # app entry, generate_context
│       ├── lib.rs              # command registration + DbState
│       ├── commands/
│       │   ├── mod.rs
│       │   ├── host.rs         # get_host_status, capabilities, tools
│       │   ├── adb.rs          # get_adb_discovery (read-only allowlist)
│       │   ├── memory.rs       # SQLite CRUD + isolation
│       │   ├── backup.rs       # online backup, checksums, restore
│       │   └── events.rs       # typed event emission
│       ├── database/
│       │   ├── mod.rs          # DbState + connection
│       │   ├── connection.rs   # open_database + migrations
│       │   ├── schema.rs       # DDL, WAL, FK, indexes, versioning
│       │   └── models.rs       # internal row types
│       ├── security/
│       │   └── mod.rs          # centralized permission evaluator
│       ├── models/
│       │   └── mod.rs          # typed request/response contracts
│       └── errors/
│           └── mod.rs          # PhantomError (no credential leakage)
├── server/               # Existing Express AI gateway (preserved)
├── package.json          # tauri:dev / tauri:build scripts added
└── docs/
```

## Runtime selection

Two clearly separated runtimes:

```
Browser Runtime                  Native Tauri Runtime
└── browser-safe adapters        └── Rust commands + native services
```

Runtime selection uses the official Tauri v2 API (`window.__TAURI__` detection via `isTauriAvailable()` in `src/services/nativeBridge.ts`):
- **Browser:** `browserPhantomRuntime` — native bridges honestly report `disconnected`; no native operations exposed.
- **Tauri:** `buildTauriRuntime()` — routes through typed `invoke()` commands to Rust.

Native operations are never available to ordinary browser execution. The frontend selects the correct runtime in `WorkspaceContext` on mount.

## Window / desktop configuration (`tauri.conf.json`)

- **Window title:** `PHANTOM — Your Personal AI Lab`
- **Identifier:** `lab.phantom.desktop`
- **Dimensions:** 1024×768 minimum 900×600, resizable, centered
- **Linux paths:** database stored in the Tauri app-data dir (`~/.local/share/lab.phantom.desktop/phantom.db`) — no hardcoded home path
- **CSP:** `default-src 'self' tauri:; script-src 'self' 'unsafe-inline' tauri:; ...` — no arbitrary remote websites in the privileged window
- **Capability:** `capabilities/default.json` — only `core:default` (least privilege); no filesystem or shell permissions exposed to frontend

## Security boundary

- Capability-scoped permissions restricted to the main window
- No unrestricted filesystem access (`fs-all` not requested)
- No generic unrestricted shell execution (`shell-all` not requested)
- All command inputs validated in Rust
- `PhantomError` returns safe codes/messages — never raw shell output, stack traces, or credentials
- Centralized `security/mod.rs` permission evaluator; checks are not scattered into React

## Commands

Added to `package.json` (existing scripts preserved):

```bash
npm run tauri:dev   # tauri dev (Vite dev + Rust host)
npm run tauri:build # tauri build (Vite prod build + Rust binary)
```

## Build blocker

Tauri 2 on Linux requires system development libraries that are **not installed** in this environment, and this session does **not** have passwordless `sudo`. Per project rules, system packages are not installed without explicit approval.

Missing packages (Fedora):
```bash
sudo dnf install -y glib2-devel webkit2gtk3-devel librsvg2-devel libappindicator3-devel openssl-devel
```

Approved build tools already present: `gcc`, `make`, `pkg-config`, `openssl`, `curl`, `rustc 1.100.1`, `cargo`.

Once approved, run from the repo root:
```bash
cd /home/Deva/Desktop/Phantom
npm install            # (already done)
npm run tauri:build    # compiles Rust + packages the app
```

## Verification status

| Item | Status |
|------|--------|
| Rust command source written | ✅ Complete |
| TypeScript native bridge + runtime selection | ✅ Complete, lint-clean |
| Existing React browser preview | ✅ Unchanged, build passes |
| Existing tests (29) | ✅ Pass |
| Tauri binary compilation | ⚠️ Blocked (missing system dev libs) |
| Physical OPPO device test | ⚠️ No device attached (adb shows empty) |
