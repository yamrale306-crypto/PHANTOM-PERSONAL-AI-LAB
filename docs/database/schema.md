# Database Schema

**Status:** Implemented.

## Tables (version 1)

```sql
-- Version tracking
CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- Global memory (owner = '*')
CREATE TABLE IF NOT EXISTS global_memory (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Project memory (isolated per project_id)
CREATE TABLE IF NOT EXISTS project_memory (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Agent memory (isolated per agent_id)
CREATE TABLE IF NOT EXISTS agent_memory (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Application / APK memory (per application_id, optional sha256)
CREATE TABLE IF NOT EXISTS application_memory (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  sha256 TEXT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Session memory (per session_id, optional expires_at)
CREATE TABLE IF NOT EXISTS session_memory (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT,
  updated_at TEXT NOT NULL
);

-- Explicit cross-scope access grants
CREATE TABLE IF NOT EXISTS memory_grants (
  id TEXT PRIMARY KEY,
  grantor_id TEXT NOT NULL,
  grantee_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  scope_owner_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Backup manifests
CREATE TABLE IF NOT EXISTS backups (
  backup_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  database_file_name TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  app_version TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0
);
```

## Indexes

- `idx_project_memory_project_id`
- `idx_agent_memory_agent_id`
- `idx_application_memory_application_id`
- `idx_session_memory_session_id`
- `idx_global_memory_created_by`
- `idx_memory_grants_grantee`
- `idx_backups_created_at`

## Column conventions

- All timestamps are RFC3339 UTC (`chrono::Utc::now().to_rfc3339()`)
- `tags_json` is a serialized JSON array of strings (max 12 tags, each ≤ 40 chars)
- Memory IDs use `mem-<uuid>` prefix
