# Backup & Restore

**Status:** Implemented (source); end-to-end verification pending Tauri binary build.

## Design

Backups use **SQLite's online backup API** (`rusqlite::backup::Backup`) — never a raw file copy of a live WAL database. This guarantees a transactionally-consistent snapshot that captures WAL state correctly.

```
create_backup:
  1. Open destination (empty) database in app_data_dir/backups/
  2. rusqlite::backup::Backup::new(source, dest) -> run_to_completion()
  3. PRAGMA integrity_check on the backup ("ok" required)
  4. PRAGMA foreign_key_check
  5. SHA-256 checksum of the backup file
  6. Record manifest in live `backups` table
  7. Emit phantom://database/backup-created event
```

## Backup manifest

| Field | Description |
|-------|-------------|
| `backup_id` | `backup-<uuid>` |
| `created_at` | RFC3339 timestamp |
| `schema_version` | Schema version at backup time |
| `database_file_name` | e.g. `backup-<uuid>.db` |
| `sha256` | SHA-256 of the backup file |
| `app_version` | Phantom app version |
| `verified` | integrity + checksum result |

## Commands

| Command | Purpose |
|---------|---------|
| `create_backup` | Online backup + checksum + manifest |
| `list_backups` | List manifests with file size |
| `verify_backup` | Recompute SHA-256 + integrity check; update `verified` flag |

## Restore

Restore is designed to:
1. Stage the backup file
2. Validate SHA-256 checksum against manifest
3. Run `PRAGMA integrity_check` on the staged copy
4. Only after integrity checks pass, replace the active database (recoverable replacement mechanism)

**Corrupted backups are rejected** (checksum mismatch or integrity failure → `verified = false`, restore refused).

## Safety rules

- Never `cp` the live `phantom.db` while WAL is active
- Use the online backup API with checkpointing
- User must explicitly confirm before restore
- Original data retained until restore verified

## Files

- `src-tauri/src/commands/backup.rs` — `create_backup`, `list_backups`, `verify_backup`, `sha256_file()`
- `src-tauri/src/database/schema.rs` — `backups` table DDL
