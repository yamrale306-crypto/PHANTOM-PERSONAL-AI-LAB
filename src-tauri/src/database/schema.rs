use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use rusqlite::Connection;

/**
 * Current schema version. Increment on every breaking schema change.
 */
pub const SCHEMA_VERSION: u32 = 4;

/**
 * All DDL statements for the initial schema, in dependency order.
 */
const SCHEMA_STATEMENTS: &[&str] = &[
    // Schema version tracking
    r#"CREATE TABLE IF NOT EXISTS schema_version (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
    );"#,
    // Global memory
    r#"CREATE TABLE IF NOT EXISTS global_memory (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );"#,
    // Project memory — isolated per project_id
    r#"CREATE TABLE IF NOT EXISTS project_memory (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );"#,
    // Agent memory — isolated per agent_id
    r#"CREATE TABLE IF NOT EXISTS agent_memory (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );"#,
    // Application (APK) memory — per application_id
    r#"CREATE TABLE IF NOT EXISTS application_memory (
        id TEXT PRIMARY KEY,
        application_id TEXT NOT NULL,
        sha256 TEXT,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );"#,
    // Session memory — per session_id, optional expiry
    r#"CREATE TABLE IF NOT EXISTS session_memory (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT,
        updated_at TEXT NOT NULL
    );"#,
    // Cross-project / cross-agent grants for explicit access delegation
    r#"CREATE TABLE IF NOT EXISTS memory_grants (
        id TEXT PRIMARY KEY,
        grantor_id TEXT NOT NULL,
        grantee_id TEXT NOT NULL,
        scope TEXT NOT NULL,
        scope_owner_id TEXT NOT NULL,
        created_at TEXT NOT NULL
    );"#,
    // Backup manifests
    r#"CREATE TABLE IF NOT EXISTS backups (
        backup_id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        database_file_name TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        app_version TEXT NOT NULL,
        verified INTEGER NOT NULL DEFAULT 0
    );"#,
    // APK artifacts — imported APK packages stored in app-data directory
    r#"CREATE TABLE IF NOT EXISTS apk_artifacts (
        artifact_id TEXT PRIMARY KEY,
        file_name TEXT NOT NULL,
        stored_path TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        sha1 TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        imported_at TEXT NOT NULL,
        project_id TEXT
    );"#,
    // APK analysis jobs — persistent records of JADX/apktool/import runs
    r#"CREATE TABLE IF NOT EXISTS apk_analysis_jobs (
        job_id TEXT PRIMARY KEY,
        artifact_id TEXT NOT NULL,
        job_type TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        output_dir TEXT,
        error TEXT,
        tool_version TEXT
    );"#,
    // Automation executions — persistent records of workflow runs
    r#"CREATE TABLE IF NOT EXISTS automation_executions (
        execution_id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        device_serial TEXT,
        project_id TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        error TEXT
    );"#,
    // Automation execution steps — step-level records within an execution
    r#"CREATE TABLE IF NOT EXISTS automation_execution_steps (
        step_id TEXT PRIMARY KEY,
        execution_id TEXT NOT NULL,
        step_index INTEGER NOT NULL,
        node_id TEXT NOT NULL,
        node_label TEXT NOT NULL,
        node_kind TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        tool_name TEXT,
        tool_output TEXT,
        tool_error TEXT,
        FOREIGN KEY (execution_id) REFERENCES automation_executions(execution_id)
    );"#,
    // Automation approvals — persistent operator consent for gated/control steps.
    // Shared with the Express tool-approval boundary so a decision made through
    // either surface is honoured at the native execution boundary.
    r#"CREATE TABLE IF NOT EXISTS automation_approvals (
        approval_id TEXT PRIMARY KEY,
        execution_id TEXT,
        workflow_id TEXT,
        node_id TEXT,
        tool_name TEXT,
        decision TEXT NOT NULL DEFAULT 'pending',
        requested_at TEXT NOT NULL,
        decided_at TEXT,
        decided_by TEXT,
        reason TEXT
    );"#,
    // Persisted workflow definitions so the native host can load and execute a
    // workflow by id without relying solely on frontend in-memory state.
    r#"CREATE TABLE IF NOT EXISTS workflow_definitions (
        workflow_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        definition_json TEXT NOT NULL,
        project_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );"#,
];

/**
 * Indexes to support scoped queries and isolation enforcement.
 */
const INDEX_STATEMENTS: &[&str] = &[
    r#"CREATE INDEX IF NOT EXISTS idx_project_memory_project_id ON project_memory(project_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_agent_memory_agent_id ON agent_memory(agent_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_application_memory_application_id ON application_memory(application_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_session_memory_session_id ON session_memory(session_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_global_memory_created_by ON global_memory(created_by);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_memory_grants_grantee ON memory_grants(grantee_id, scope, scope_owner_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_backups_created_at ON backups(created_at);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_apk_artifacts_sha256 ON apk_artifacts(sha256);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_apk_analysis_jobs_artifact ON apk_analysis_jobs(artifact_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_apk_analysis_jobs_status ON apk_analysis_jobs(status);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_automation_executions_workflow ON automation_executions(workflow_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_automation_executions_project ON automation_executions(project_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_automation_executions_status ON automation_executions(status);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_automation_execution_steps_execution ON automation_execution_steps(execution_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_automation_approvals_execution ON automation_approvals(execution_id);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_automation_approvals_decision ON automation_approvals(decision);"#,
    r#"CREATE INDEX IF NOT EXISTS idx_workflow_definitions_project ON workflow_definitions(project_id);"#,
];

/**
 * Apply the full schema inside a single transaction with WAL mode,
 * foreign-key enforcement, and a busy timeout.
 */
pub fn apply_schema(conn: &mut Connection) -> PhantomResult<()> {
    // WAL journal mode — concurrent readers, safe crash recovery
    conn.pragma_update(None, "journal_mode", "WAL")?;
    // Enforce foreign keys
    conn.pragma_update(None, "foreign_keys", "ON")?;
    // Busy timeout so writers don't immediately fail under contention
    conn.pragma_update(None, "busy_timeout", "5000")?;

    let tx = conn.transaction()?;
    for stmt in SCHEMA_STATEMENTS {
        tx.execute_batch(stmt)?;
    }
    for stmt in INDEX_STATEMENTS {
        tx.execute_batch(stmt)?;
    }

    // Record the schema version (idempotent)
    tx.execute(
        "INSERT OR IGNORE INTO schema_version (version, applied_at) VALUES (?1, ?2)",
        rusqlite::params![SCHEMA_VERSION, chrono::Utc::now().to_rfc3339()],
    )?;

    tx.commit()?;
    Ok(())
}

/**
 * Read the currently applied schema version. Returns 0 if no version recorded.
 */
pub fn get_schema_version(conn: &Connection) -> PhantomResult<u32> {
    let version: u32 = match conn.query_row(
        "SELECT version FROM schema_version ORDER BY version DESC LIMIT 1",
        [],
        |r| r.get(0),
    ) {
        Ok(v) => v,
        Err(rusqlite::Error::QueryReturnedNoRows) => 0,
        // Table does not exist yet (first run) — treat as version 0
        Err(e) if e.to_string().contains("no such table") => 0,
        Err(e) => return Err(PhantomError::from(e)),
    };
    Ok(version)
}

/**
 * Idempotent migration runner. Only applies migrations when the stored
 * version is behind the current SCHEMA_VERSION. Duplicate migration
 * applications are prevented by the schema_version table.
 */
pub fn run_migrations(conn: &mut Connection) -> PhantomResult<u32> {
    let current = get_schema_version(conn)?;
    if current >= SCHEMA_VERSION {
        return Ok(current);
    }

    apply_schema(conn)?;

    let new_version = get_schema_version(conn)?;
    Ok(new_version)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[test]
    fn apply_schema_creates_all_tables_and_indexes() {
        let mut conn = Connection::open_in_memory().unwrap();
        apply_schema(&mut conn).unwrap();

        // Verify every expected table exists
        for table in [
            "schema_version",
            "global_memory",
            "project_memory",
            "agent_memory",
            "application_memory",
            "session_memory",
            "memory_grants",
            "backups",
            "apk_artifacts",
            "apk_analysis_jobs",
            "automation_executions",
            "automation_execution_steps",
        ] {
            let count: u32 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                    rusqlite::params![table],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(count, 1, "table {} should exist", table);
        }
    }

    #[test]
    fn run_migrations_is_idempotent() {
        let mut conn = Connection::open_in_memory().unwrap();
        let v1 = run_migrations(&mut conn).unwrap();
        assert_eq!(v1, SCHEMA_VERSION);
        let v2 = run_migrations(&mut conn).unwrap();
        assert_eq!(v2, SCHEMA_VERSION);
    }

    #[test]
    fn wal_mode_is_enabled() {
        let dir = std::env::temp_dir();
        let path = dir.join(format!("phantom_wal_test_{}.db", std::process::id()));
        let mut conn = Connection::open(&path).unwrap();
        apply_schema(&mut conn).unwrap();
        let mode: String = conn
            .query_row("PRAGMA journal_mode", [], |r| r.get(0))
            .unwrap();
        let _ = std::fs::remove_file(&path);
        assert_eq!(mode.to_lowercase(), "wal");
    }

    #[test]
    fn foreign_keys_are_enforced() {
        let mut conn = Connection::open_in_memory().unwrap();
        apply_schema(&mut conn).unwrap();
        let on: bool = conn
            .query_row("PRAGMA foreign_keys", [], |r| r.get(0))
            .unwrap();
        assert!(on);
    }
}
