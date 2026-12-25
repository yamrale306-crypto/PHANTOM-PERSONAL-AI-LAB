use crate::database::DbState;
use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::events::emit_with_handle;
use crate::models::{
    CallerContext, CreateMemoryInput, MemoryListResponse, MemoryRecord, UpdateMemoryInput,
};
use crate::security::{check_global_write, check_scope_owner, AccessMode};
use chrono::Utc;
use rusqlite::params;
use tauri::AppHandle;
use tauri::State;

const DEFAULT_PAGE_LIMIT: usize = 50;
const MAX_PAGE_LIMIT: usize = 200;

/**
 * Escape a string for use as a SQL literal (single quotes doubled).
 * All inputs are length-validated before reaching this function.
 */
fn sql_literal(s: &str) -> String {
    format!("'{}'", s.replace("'", "''"))
}

/**
 * Validate a memory scope string and map it to the SQL table name.
 */
fn scope_to_table(scope: &str) -> PhantomResult<&'static str> {
    match scope {
        "global" => Ok("global_memory"),
        "project" => Ok("project_memory"),
        "agent" => Ok("agent_memory"),
        "application" => Ok("application_memory"),
        "session" => Ok("session_memory"),
        _ => Err(PhantomError::invalid_input("scope")),
    }
}

/**
 * Resolve the authorized scope owner for a read/write operation, enforcing
 * backend isolation. Returns the owner_id that queries must use.
 */
fn resolve_owner(
    scope: &str,
    requested_owner: Option<&str>,
    caller: &CallerContext,
    mode: AccessMode,
) -> PhantomResult<String> {
    let decision = match scope {
        "global" => {
            if mode == AccessMode::Write {
                check_global_write(caller.allow_global_write)
            } else {
                crate::security::PermissionDecision {
                    allowed: true,
                    reason: "Global memory read permitted.".into(),
                }
            }
        }
        "project" => {
            let target = requested_owner
                .or(caller.project_id.as_deref())
                .unwrap_or("");
            check_scope_owner(
                "project",
                if target.is_empty() {
                    None
                } else {
                    Some(target)
                },
                caller.project_id.as_deref(),
                caller.allowed_project_ids.as_deref(),
                mode,
            )
        }
        "agent" => {
            let target = requested_owner.or(caller.agent_id.as_deref()).unwrap_or("");
            check_scope_owner(
                "agent",
                if target.is_empty() {
                    None
                } else {
                    Some(target)
                },
                caller.agent_id.as_deref(),
                None,
                mode,
            )
        }
        "application" => {
            let target = requested_owner
                .or(caller.application_id.as_deref())
                .unwrap_or("");
            check_scope_owner(
                "application",
                if target.is_empty() {
                    None
                } else {
                    Some(target)
                },
                caller.application_id.as_deref(),
                None,
                mode,
            )
        }
        "session" => {
            let target = requested_owner
                .or(caller.session_id.as_deref())
                .unwrap_or("");
            check_scope_owner(
                "session",
                if target.is_empty() {
                    None
                } else {
                    Some(target)
                },
                caller.session_id.as_deref(),
                None,
                mode,
            )
        }
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    if !decision.allowed {
        return Err(PhantomError::access_denied(&decision.reason));
    }

    let requested = requested_owner.map(|s| s.to_string());
    let owner_id = match scope {
        "global" => "*".to_string(),
        "project" => requested
            .or(caller.project_id.as_deref().map(|s| s.to_string()))
            .ok_or_else(|| PhantomError::invalid_input("scope_owner_id"))?,
        "agent" => requested
            .or(caller.agent_id.as_deref().map(|s| s.to_string()))
            .ok_or_else(|| PhantomError::invalid_input("scope_owner_id"))?,
        "application" => requested
            .or(caller.application_id.as_deref().map(|s| s.to_string()))
            .ok_or_else(|| PhantomError::invalid_input("scope_owner_id"))?,
        "session" => requested
            .or(caller.session_id.as_deref().map(|s| s.to_string()))
            .ok_or_else(|| PhantomError::invalid_input("scope_owner_id"))?,
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    Ok(owner_id)
}

/**
 * Convert a database row to a public MemoryRecord.
 */
fn row_to_record(
    id: String,
    scope: String,
    scope_owner_id: String,
    title: String,
    content: String,
    tags_json: String,
    created_by: String,
    created_at: String,
    updated_at: String,
) -> MemoryRecord {
    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
    MemoryRecord {
        id,
        scope,
        scope_owner_id,
        title,
        content,
        tags,
        created_at,
        updated_at,
        created_by,
    }
}

/**
 * create_memory_entry — insert a validated memory record.
 */
#[tauri::command]
pub async fn create_memory_entry(
    app: AppHandle,
    state: State<'_, DbState>,
    input: CreateMemoryInput,
    caller: CallerContext,
) -> PhantomResult<MemoryRecord> {
    if input.title.trim().is_empty() {
        return Err(PhantomError::invalid_input("title"));
    }
    if input.content.trim().is_empty() {
        return Err(PhantomError::invalid_input("content"));
    }
    if input.title.len() > 160 {
        return Err(PhantomError::invalid_input("title"));
    }
    if input.content.len() > 8000 {
        return Err(PhantomError::invalid_input("content"));
    }

    let table = scope_to_table(&input.scope)?;
    let owner_id = resolve_owner(
        &input.scope,
        input.scope_owner_id.as_deref(),
        &caller,
        AccessMode::Write,
    )?;

    let id = format!("mem-{}", uuid::Uuid::new_v4());
    let now = Utc::now().to_rfc3339();
    let tags = input.tags.unwrap_or_default();
    let tags_json = serde_json::to_string(&tags).unwrap_or_else(|_| "[]".to_string());

    let c = state.conn();
    let scope_owner_col = match input.scope.as_str() {
        "global" => "created_by",
        "project" => "project_id",
        "agent" => "agent_id",
        "application" => "application_id",
        "session" => "session_id",
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    let sql = format!(
        "INSERT INTO {} (id, {}, title, content, tags_json, created_by, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        table, scope_owner_col
    );

    c.execute(
        &sql,
        params![
            id,
            owner_id,
            input.title.trim(),
            input.content.trim(),
            tags_json,
            caller.operator_id,
            now,
            now,
        ],
    )?;

    let record = row_to_record(
        id.clone(),
        input.scope.clone(),
        owner_id.clone(),
        input.title.trim().to_string(),
        input.content.trim().to_string(),
        tags_json,
        caller.operator_id.clone(),
        now.clone(),
        now.clone(),
    );

    let _ = emit_with_handle(
        &app,
        &crate::events::RuntimeEvent {
            event: "phantom://memory/created".into(),
            timestamp: now.clone(),
            correlation_id: Some(id.clone()),
            status: "created".into(),
            payload: serde_json::json!({
                "id": id,
                "scope": input.scope,
                "scope_owner_id": owner_id,
            }),
        },
    );

    Ok(record)
}

/**
 * get_memory_entry — retrieve a single memory record by ID, enforcing scope
 * ownership on the record's actual scope/owner.
 */
#[tauri::command]
pub async fn get_memory_entry(
    app: AppHandle,
    state: State<'_, DbState>,
    id: String,
    caller: CallerContext,
) -> PhantomResult<MemoryRecord> {
    if id.is_empty() {
        return Err(PhantomError::invalid_input("id"));
    }

    let c = state.conn();
    let scopes = [
        ("global_memory", "created_by", "global"),
        ("project_memory", "project_id", "project"),
        ("agent_memory", "agent_id", "agent"),
        ("application_memory", "application_id", "application"),
        ("session_memory", "session_id", "session"),
    ];

    let mut found = None;
    for (table, owner_col, scope_name) in &scopes {
        let row: Option<(String, String, String, String, String, String, String, String)> =
            c.query_row(
                &format!(
                    "SELECT id, {}, title, content, tags_json, created_by, created_at, updated_at FROM {} WHERE id=?1",
                    owner_col, table
                ),
                params![id],
                |r| Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                )),
            )
            .ok();
        if let Some(r) = row {
            found = Some((scope_name.to_string(), r.1.clone(), r));
            break;
        }
    }

    let (scope_name, owner_id, row) = match found {
        Some(f) => f,
        None => return Err(PhantomError::not_found("memory entry")),
    };

    let decision = match scope_name.as_str() {
        "global" => crate::security::PermissionDecision {
            allowed: true,
            reason: "Global memory read permitted.".into(),
        },
        "project" => check_scope_owner(
            "project",
            Some(&owner_id),
            caller.project_id.as_deref(),
            caller.allowed_project_ids.as_deref(),
            AccessMode::Read,
        ),
        "agent" => check_scope_owner(
            "agent",
            Some(&owner_id),
            caller.agent_id.as_deref(),
            None,
            AccessMode::Read,
        ),
        "application" => check_scope_owner(
            "application",
            Some(&owner_id),
            caller.application_id.as_deref(),
            None,
            AccessMode::Read,
        ),
        "session" => check_scope_owner(
            "session",
            Some(&owner_id),
            caller.session_id.as_deref(),
            None,
            AccessMode::Read,
        ),
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    if !decision.allowed {
        return Err(PhantomError::access_denied(&decision.reason));
    }

    let _ = emit_with_handle(
        &app,
        &crate::events::RuntimeEvent {
            event: "phantom://memory/read".into(),
            timestamp: Utc::now().to_rfc3339(),
            correlation_id: Some(id.clone()),
            status: "read".into(),
            payload: serde_json::json!({ "id": id, "scope": scope_name }),
        },
    );

    Ok(row_to_record(
        row.0, scope_name, owner_id, row.2, row.3, row.4, row.5, row.6, row.7,
    ))
}

/**
 * list_memory — list memory records for a scope/owner with pagination,
 * enforcing backend isolation.
 */
#[tauri::command]
pub async fn list_memory(
    app: AppHandle,
    state: State<'_, DbState>,
    scope: String,
    scope_owner_id: Option<String>,
    caller: CallerContext,
    limit: Option<usize>,
    offset: Option<usize>,
) -> PhantomResult<MemoryListResponse> {
    let table = scope_to_table(&scope)?;
    let owner_id = resolve_owner(&scope, scope_owner_id.as_deref(), &caller, AccessMode::Read)?;

    let limit = limit.unwrap_or(DEFAULT_PAGE_LIMIT).min(MAX_PAGE_LIMIT);
    let offset = offset.unwrap_or(0);

    let owner_col = match scope.as_str() {
        "global" => "created_by",
        "project" => "project_id",
        "agent" => "agent_id",
        "application" => "application_id",
        "session" => "session_id",
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    let c = state.conn();
    let mut records: Vec<MemoryRecord> = Vec::new();

    let mut stmt = c.prepare(&format!(
        "SELECT id, title, content, tags_json, created_by, created_at, updated_at FROM {} WHERE {} = ?1 ORDER BY updated_at DESC LIMIT ?2 OFFSET ?3",
        table, owner_col
    ))?;

    let rows = stmt.query_map(params![owner_id, limit as i64, offset as i64], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })?;

    for row in rows {
        let (id, title, content, tags_json, created_by, created_at, updated_at) = row?;
        records.push(row_to_record(
            id,
            scope.clone(),
            owner_id.clone(),
            title,
            content,
            tags_json,
            created_by,
            created_at,
            updated_at,
        ));
    }

    let total: i64 = c.query_row(
        &format!("SELECT COUNT(*) FROM {} WHERE {} = ?1", table, owner_col),
        params![owner_id],
        |r| r.get(0),
    )?;

    let _ = emit_with_handle(
        &app,
        &crate::events::RuntimeEvent {
            event: "phantom://memory/listed".into(),
            timestamp: Utc::now().to_rfc3339(),
            correlation_id: None,
            status: "listed".into(),
            payload: serde_json::json!({ "scope": scope, "scope_owner_id": owner_id }),
        },
    );

    Ok(MemoryListResponse {
        records,
        total: total as usize,
        scope,
        scope_owner_id: owner_id,
    })
}

/**
 * update_memory_entry — update title/content/tags, enforcing ownership.
 */
#[tauri::command]
pub async fn update_memory_entry(
    app: AppHandle,
    state: State<'_, DbState>,
    id: String,
    input: UpdateMemoryInput,
    caller: CallerContext,
) -> PhantomResult<MemoryRecord> {
    if id.is_empty() {
        return Err(PhantomError::invalid_input("id"));
    }

    let c = state.conn();
    let scopes = [
        ("global_memory", "created_by", "global"),
        ("project_memory", "project_id", "project"),
        ("agent_memory", "agent_id", "agent"),
        ("application_memory", "application_id", "application"),
        ("session_memory", "session_id", "session"),
    ];
    let mut found = None;
    for (table, col, scope_name) in &scopes {
        let row: Option<(String, String, String, String, String, String, String, String)> =
            c.query_row(
                &format!(
                    "SELECT id, {}, title, content, tags_json, created_by, created_at, updated_at FROM {} WHERE id=?1",
                    col, table
                ),
                params![id],
                |r| Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                )),
            )
            .ok();
        if let Some(r) = row {
            found = Some((scope_name.to_string(), r.1.clone(), r));
            break;
        }
    }
    let (scope_name, owner_id, row) = match found {
        Some(f) => f,
        None => return Err(PhantomError::not_found("memory entry")),
    };

    let decision = match scope_name.as_str() {
        "global" => check_global_write(caller.allow_global_write),
        "project" => check_scope_owner(
            "project",
            Some(&owner_id),
            caller.project_id.as_deref(),
            caller.allowed_project_ids.as_deref(),
            AccessMode::Write,
        ),
        "agent" => check_scope_owner(
            "agent",
            Some(&owner_id),
            caller.agent_id.as_deref(),
            None,
            AccessMode::Write,
        ),
        "application" => check_scope_owner(
            "application",
            Some(&owner_id),
            caller.application_id.as_deref(),
            None,
            AccessMode::Write,
        ),
        "session" => check_scope_owner(
            "session",
            Some(&owner_id),
            caller.session_id.as_deref(),
            None,
            AccessMode::Write,
        ),
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    if !decision.allowed {
        return Err(PhantomError::access_denied(&decision.reason));
    }

    let table = match scope_name.as_str() {
        "global" => "global_memory",
        "project" => "project_memory",
        "agent" => "agent_memory",
        "application" => "application_memory",
        "session" => "session_memory",
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    let now = Utc::now().to_rfc3339();

    // Compute final values (new or existing), then escape for SQL literal
    let title = input
        .title
        .map(|t| {
            let t = t.trim();
            if t.is_empty() || t.len() > 160 {
                return Err(PhantomError::invalid_input("title"));
            }
            Ok(t.to_string())
        })
        .transpose()?
        .unwrap_or(row.2);
    let content = input
        .content
        .map(|c| {
            let c = c.trim();
            if c.is_empty() || c.len() > 8000 {
                return Err(PhantomError::invalid_input("content"));
            }
            Ok(c.to_string())
        })
        .transpose()?
        .unwrap_or(row.3);
    let tags_json = match &input.tags {
        Some(tags) => serde_json::to_string(tags).unwrap_or_else(|_| "[]".to_string()),
        None => row.4.clone(),
    };

    let owner_id_lit = sql_literal(&owner_id);
    let id_lit = sql_literal(&id);
    let title_lit = sql_literal(&title);
    let content_lit = sql_literal(&content);
    let tags_json_lit = sql_literal(&tags_json);

    let sql = format!(
        "UPDATE {} SET title={}, content={}, tags_json={}, updated_at={} WHERE id={}",
        table,
        title_lit,
        content_lit,
        tags_json_lit,
        sql_literal(&now),
        id_lit
    );

    let changed = c.execute(&sql, [])?;
    if changed == 0 {
        return Err(PhantomError::not_found("memory entry"));
    }

    let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();

    let _ = emit_with_handle(
        &app,
        &crate::events::RuntimeEvent {
            event: "phantom://memory/updated".into(),
            timestamp: now.clone(),
            correlation_id: Some(id.clone()),
            status: "updated".into(),
            payload: serde_json::json!({ "id": id, "scope": scope_name }),
        },
    );

    Ok(MemoryRecord {
        id,
        scope: scope_name,
        scope_owner_id: owner_id,
        title,
        content,
        tags,
        created_at: row.6,
        updated_at: now,
        created_by: row.5,
    })
}

/**
 * delete_memory_entry — delete a memory record, enforcing ownership.
 */
#[tauri::command]
pub async fn delete_memory_entry(
    app: AppHandle,
    state: State<'_, DbState>,
    id: String,
    caller: CallerContext,
) -> PhantomResult<bool> {
    if id.is_empty() {
        return Err(PhantomError::invalid_input("id"));
    }

    let c = state.conn();
    let scopes = [
        ("global_memory", "created_by", "global"),
        ("project_memory", "project_id", "project"),
        ("agent_memory", "agent_id", "agent"),
        ("application_memory", "application_id", "application"),
        ("session_memory", "session_id", "session"),
    ];
    let mut found = None;
    for (table, col, scope_name) in &scopes {
        let exists: Option<bool> = c
            .query_row(
                &format!("SELECT 1 FROM {} WHERE id=?1 LIMIT 1", table),
                params![id],
                |_| Ok(true),
            )
            .ok()
            .map(|_| true);
        if exists == Some(true) {
            let row: Option<String> = c
                .query_row(
                    &format!("SELECT {} FROM {} WHERE id=?1", col, table),
                    params![id],
                    |r| r.get(0),
                )
                .ok();
            if let Some(owner) = row {
                found = Some((scope_name.to_string(), owner));
            }
            break;
        }
    }
    let (scope_name, owner_id) = match found {
        Some(f) => f,
        None => return Ok(false),
    };

    let decision = match scope_name.as_str() {
        "global" => check_global_write(caller.allow_global_write),
        "project" => check_scope_owner(
            "project",
            Some(&owner_id),
            caller.project_id.as_deref(),
            caller.allowed_project_ids.as_deref(),
            AccessMode::Write,
        ),
        "agent" => check_scope_owner(
            "agent",
            Some(&owner_id),
            caller.agent_id.as_deref(),
            None,
            AccessMode::Write,
        ),
        "application" => check_scope_owner(
            "application",
            Some(&owner_id),
            caller.application_id.as_deref(),
            None,
            AccessMode::Write,
        ),
        "session" => check_scope_owner(
            "session",
            Some(&owner_id),
            caller.session_id.as_deref(),
            None,
            AccessMode::Write,
        ),
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    if !decision.allowed {
        return Err(PhantomError::access_denied(&decision.reason));
    }

    let table = match scope_name.as_str() {
        "global" => "global_memory",
        "project" => "project_memory",
        "agent" => "agent_memory",
        "application" => "application_memory",
        "session" => "session_memory",
        _ => return Err(PhantomError::invalid_input("scope")),
    };

    let id_lit = sql_literal(&id);
    let changed = c
        .execute(&format!("DELETE FROM {} WHERE id={}", table, id_lit), [])
        .map_err(|e| PhantomError::database(&format!("delete failed: {}", e)))?;
    let _ = emit_with_handle(
        &app,
        &crate::events::RuntimeEvent {
            event: "phantom://memory/deleted".into(),
            timestamp: Utc::now().to_rfc3339(),
            correlation_id: Some(id.clone()),
            status: "deleted".into(),
            payload: serde_json::json!({}),
        },
    );
    Ok(changed > 0)
}

/**
 * search_memory — search memory records by query/tags across scopes,
 * with pagination and isolation filtering.
 */
#[tauri::command]
pub async fn search_memory(
    app: AppHandle,
    state: State<'_, DbState>,
    search: crate::models::MemorySearchInput,
    caller: CallerContext,
) -> PhantomResult<MemoryListResponse> {
    let limit = search
        .limit
        .unwrap_or(DEFAULT_PAGE_LIMIT)
        .min(MAX_PAGE_LIMIT);
    let offset = search.offset.unwrap_or(0);

    let mut all_records: Vec<MemoryRecord> = Vec::new();

    let scopes_to_search: Vec<(&str, &str, Option<&str>)> = if let Some(scope) = &search.scope {
        vec![(
            scope,
            scope_to_table(scope)?,
            search.scope_owner_id.as_deref(),
        )]
    } else {
        vec![
            ("global", "global_memory", None),
            ("project", "project_memory", caller.project_id.as_deref()),
            ("agent", "agent_memory", caller.agent_id.as_deref()),
            (
                "application",
                "application_memory",
                caller.application_id.as_deref(),
            ),
            ("session", "session_memory", caller.session_id.as_deref()),
        ]
    };

    let c = state.conn();
    for (scope_name, table, forced_owner) in scopes_to_search {
        let owner_id = match scope_name {
            "global" => "*".to_string(),
            _ => forced_owner
                .ok_or_else(|| PhantomError::invalid_input("scope_owner_id"))?
                .to_string(),
        };

        let allowed = match scope_name {
            "global" => true,
            "project" => {
                check_scope_owner(
                    "project",
                    Some(&owner_id),
                    caller.project_id.as_deref(),
                    caller.allowed_project_ids.as_deref(),
                    AccessMode::Read,
                )
                .allowed
            }
            "agent" => {
                check_scope_owner(
                    "agent",
                    Some(&owner_id),
                    caller.agent_id.as_deref(),
                    None,
                    AccessMode::Read,
                )
                .allowed
            }
            "application" => {
                check_scope_owner(
                    "application",
                    Some(&owner_id),
                    caller.application_id.as_deref(),
                    None,
                    AccessMode::Read,
                )
                .allowed
            }
            "session" => {
                check_scope_owner(
                    "session",
                    Some(&owner_id),
                    caller.session_id.as_deref(),
                    None,
                    AccessMode::Read,
                )
                .allowed
            }
            _ => false,
        };
        if !allowed {
            continue;
        }

        let owner_col = match scope_name {
            "global" => "created_by",
            "project" => "project_id",
            "agent" => "agent_id",
            "application" => "application_id",
            "session" => "session_id",
            _ => continue,
        };

        // Build WHERE clause with escaped literals
        let owner_lit = sql_literal(&owner_id);
        let mut where_clause = format!("{} = {}", owner_col, owner_lit);

        if let Some(q) = &search.query {
            if !q.is_empty() {
                let q_lit = sql_literal(&format!("%{}%", q));
                where_clause.push_str(&format!(
                    " AND (title LIKE {} OR content LIKE {})",
                    q_lit, q_lit
                ));
            }
        }

        if let Some(tags) = &search.tags {
            if !tags.is_empty() {
                for tag in tags {
                    let tag_lit = sql_literal(&format!("%\"{}\"%", tag));
                    where_clause.push_str(&format!(" AND tags_json LIKE {}", tag_lit));
                }
            }
        }

        let sql = format!(
            "SELECT id, title, content, tags_json, created_by, created_at, updated_at FROM {} WHERE {} ORDER BY updated_at DESC LIMIT {} OFFSET {}",
            table, where_clause, limit, offset
        );

        let mut stmt = c.prepare(&sql)?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
            ))
        })?;

        for row in rows {
            let (id, title, content, tags_json, created_by, created_at, updated_at) = row?;
            all_records.push(row_to_record(
                id,
                scope_name.to_string(),
                owner_id.clone(),
                title,
                content,
                tags_json,
                created_by,
                created_at,
                updated_at,
            ));
        }
    }

    all_records.sort_by(|a, b| b.updated_at.cmp(&a.updated_at));
    let total = all_records.len();
    let page: Vec<MemoryRecord> = all_records.into_iter().skip(offset).take(limit).collect();

    let _ = emit_with_handle(
        &app,
        &crate::events::RuntimeEvent {
            event: "phantom://memory/searched".into(),
            timestamp: Utc::now().to_rfc3339(),
            correlation_id: None,
            status: "searched".into(),
            payload: serde_json::json!({ "scope": search.scope, "total": total }),
        },
    );

    Ok(MemoryListResponse {
        records: page,
        total,
        scope: search.scope.unwrap_or_else(|| "all".into()),
        scope_owner_id: caller.project_id.unwrap_or_default(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::schema::apply_schema;
    use rusqlite::Connection;

    fn test_conn() -> Connection {
        let mut conn = Connection::open_in_memory().unwrap();
        apply_schema(&mut conn).unwrap();
        conn
    }

    #[test]
    fn scope_to_table_maps_all_scopes() {
        assert_eq!(scope_to_table("global").unwrap(), "global_memory");
        assert_eq!(scope_to_table("project").unwrap(), "project_memory");
        assert_eq!(scope_to_table("agent").unwrap(), "agent_memory");
        assert_eq!(scope_to_table("application").unwrap(), "application_memory");
        assert_eq!(scope_to_table("session").unwrap(), "session_memory");
        assert!(scope_to_table("bogus").is_err());
    }

    #[test]
    fn resolve_owner_blocks_cross_project() {
        let caller = CallerContext {
            operator_id: "op".into(),
            project_id: Some("proj-b".into()),
            agent_id: None,
            application_id: None,
            session_id: None,
            allowed_project_ids: None,
            allow_global_write: false,
        };
        let result = resolve_owner("project", Some("proj-a"), &caller, AccessMode::Read);
        assert!(result.is_err());
    }

    #[test]
    fn resolve_owner_allows_same_project() {
        let caller = CallerContext {
            operator_id: "op".into(),
            project_id: Some("proj-a".into()),
            agent_id: None,
            application_id: None,
            session_id: None,
            allowed_project_ids: None,
            allow_global_write: false,
        };
        let result = resolve_owner("project", Some("proj-a"), &caller, AccessMode::Read);
        assert_eq!(result.unwrap(), "proj-a");
    }

    #[test]
    fn resolve_owner_allows_granted_project() {
        let caller = CallerContext {
            operator_id: "op".into(),
            project_id: Some("proj-b".into()),
            agent_id: None,
            application_id: None,
            session_id: None,
            allowed_project_ids: Some(vec!["proj-a".into(), "proj-b".into()]),
            allow_global_write: false,
        };
        let result = resolve_owner("project", Some("proj-a"), &caller, AccessMode::Read);
        assert_eq!(result.unwrap(), "proj-a");
    }
}
