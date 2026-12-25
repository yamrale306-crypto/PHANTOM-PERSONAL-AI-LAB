# SQLite Architecture

**Status:** Implemented (source); verification pending Tauri binary build.

## Design

Persistent memory uses **Rust + rusqlite** with the bundled SQLite build (no system `libsqlite3` required). Backend-controlled database operations — React never issues unrestricted SQL.

```
React Frontend
      |
      v
Typed invoke() commands (memory.rs)
      |
      v
DbState (Mutex<rusqlite::Connection>) in Tauri state
      |
      v
SQLite database (WAL mode, foreign keys, busy timeout)
      |
      v
~/.local/share/lab.phantom.desktop/phantom.db
```

## Configuration

| Setting | Value | Rationale |
|---------|-------|-----------|
| Journal mode | WAL | Concurrent readers, safe crash recovery |
| Foreign keys | ON | Referential integrity across scopes |
| Busy timeout | 5000 ms | Writers don't immediately fail under contention |
| Statements | Prepared | Parameterized queries only |
| Transactions | Single transaction for schema + migrations | Atomic migration |
| Connection | Single managed `Mutex<Connection>` in Tauri state | No UI-thread blocking |

The database lives inside the **Tauri app-data directory** (`app_data_dir()`), never a hardcoded absolute user home path.

## Schema (version 1)

Tables:
- `schema_version` — version tracking
- `global_memory` — scope `global`, owner `*`
- `project_memory` — `project_id` (isolated per project)
- `agent_memory` — `agent_id` (isolated per agent)
- `application_memory` — `application_id` (APK artifacts), optional `sha256`
- `session_memory` — `session_id`, optional `expires_at`
- `memory_grants` — explicit cross-scope access grants
- `backups` — backup manifests

Indexes on every `*_id` column for scoped queries, plus `backups(created_at)`.

## Migrations

`run_migrations()` is **idempotent**:
- Reads current schema version from `schema_version`
- Only applies DDL when behind `SCHEMA_VERSION`
- Duplicate migration applications prevented by the `schema_version` table
- Runs inside a single transaction
- Versioned: increment `SCHEMA_VERSION` on breaking changes

## Connection strategy

`DbState` wraps `Mutex<Connection>` and is registered via `tauri::Builder::manage()`. Commands access it via `tauri::State<'_, DbState>`. All database work happens off the UI thread (Tauri commands run on a thread pool).

## Files

- `src-tauri/src/database/mod.rs` — `DbState`, `db_conn()` state accessor
- `src-tauri/src/database/connection.rs` — `open_database()`, migrations, app-data-dir resolution
- `src-tauri/src/database/schema.rs` — `SCHEMA_VERSION`, DDL, indexes, `apply_schema()`, `run_migrations()`, `get_schema_version()` (+ unit tests)
- `src-tauri/src/database/models.rs` — internal row types
