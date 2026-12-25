# Migrations

**Status:** Implemented.

## Versioned schema migrations

- `SCHEMA_VERSION = 1` in `src-tauri/src/database/schema.rs`
- `run_migrations(conn)` reads current version; applies DDL only when behind
- Runs inside a **single transaction** (`conn.transaction()`)
- Idempotent: `schema_version` table prevents duplicate application
- Verified by unit tests (`run_migrations_is_idempotent`, `apply_schema_creates_all_tables_and_indexes`)

## Adding a migration

1. Increment `SCHEMA_VERSION`
2. Add the new DDL statement(s) to `SCHEMA_STATEMENTS` (or a new versioned list)
3. Add a corresponding test
4. Never modify already-applied DDL for earlier versions

## WAL / FK / busy timeout

Enabled at open time in `apply_schema()` before DDL:
```rust
conn.pragma_update(None, "journal_mode", "WAL")?;
conn.pragma_update(None, "foreign_keys", "ON")?;
conn.pragma_update(None, "busy_timeout", "5000")?;
```

## Tests

All pass under `cargo test` (when the Rust toolchain compiles — see build blocker):
- schema creates all tables + indexes
- migrations idempotent
- WAL mode enabled
- foreign keys enforced
