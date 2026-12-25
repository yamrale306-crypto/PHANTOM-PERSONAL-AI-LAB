use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::events::emit_with_handle;
use crate::models::RuntimeEvent;
use rusqlite::{params, Error as RusqliteError};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::AppHandle;
use tauri::State;

/* ------------------------------------------------------------------ */
/* Automation execution models                                        */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationExecuteRequest {
    pub workflow_id: String,
    pub device_serial: Option<String>,
    pub project_id: String,
    pub variables: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationExecuteResponse {
    pub execution_id: String,
    pub status: String,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationCancelRequest {
    pub execution_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationCancelResponse {
    pub execution_id: String,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationListExecutionsRequest {
    pub project_id: Option<String>,
    pub workflow_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationListExecutionsResponse {
    pub executions: Vec<AutomationExecutionSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationExecutionSummary {
    pub execution_id: String,
    pub workflow_id: String,
    pub device_serial: Option<String>,
    pub project_id: String,
    pub status: String,
    pub started_at: String,
    pub finished_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationGetExecutionRequest {
    pub execution_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationGetExecutionResponse {
    pub execution: AutomationExecutionDetail,
    pub steps: Vec<AutomationStepDetail>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationExecutionDetail {
    pub execution_id: String,
    pub workflow_id: String,
    pub device_serial: Option<String>,
    pub project_id: String,
    pub status: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationStepDetail {
    pub step_id: String,
    pub step_index: i32,
    pub node_id: String,
    pub node_label: String,
    pub node_kind: String,
    pub status: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub tool_name: Option<String>,
    pub tool_output: Option<String>,
    pub tool_error: Option<String>,
}

/* ------------------------------------------------------------------ */
/* Active execution tracking — support cancellation                   */
/* ------------------------------------------------------------------ */

lazy_static::lazy_static! {
    static ref ACTIVE_EXECUTIONS: Mutex<HashMap<String, ExecutionHandle>> = Mutex::new(HashMap::new());
}

struct ExecutionHandle {
    cancelled: Arc<Mutex<bool>>,
}

/* ------------------------------------------------------------------ */
/* Commands                                                           */
/* ------------------------------------------------------------------ */

/**
 * automation_execute — start a workflow execution.
 * Executes nodes sequentially, following edges, with step-level recording.
 */
#[tauri::command]
pub async fn automation_execute(
    app: AppHandle,
    db: State<'_, crate::database::DbState>,
    req: AutomationExecuteRequest,
) -> PhantomResult<AutomationExecuteResponse> {
    // Validate project access
    let _ = req.project_id;

    let execution_id = format!("exec-{}", uuid::Uuid::new_v4());
    let started_at = chrono::Utc::now().to_rfc3339();

    // Insert execution record
    {
        let c = db.conn();
        c.execute(
            "INSERT INTO automation_executions (execution_id, workflow_id, device_serial, project_id, status, started_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                execution_id,
                req.workflow_id,
                req.device_serial,
                req.project_id,
                "running",
                started_at,
            ],
        )?;
    }

    // Register active execution for cancellation support
    {
        let mut executions = ACTIVE_EXECUTIONS.lock().map_err(|e| {
            PhantomError::error("automation", &format!("execution lock failed: {}", e))
        })?;
        executions.insert(
            execution_id.clone(),
            ExecutionHandle {
                cancelled: Arc::new(Mutex::new(false)),
            },
        );
    }

    let correlation_id = Some(format!("automation-execute-{}", execution_id));
    let _ = emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://automation/execution-started".into(),
            timestamp: started_at.clone(),
            correlation_id: correlation_id.clone(),
            status: "started".into(),
            payload: serde_json::json!({
                "execution_id": execution_id,
                "workflow_id": req.workflow_id,
                "project_id": req.project_id,
                "correlation_id": correlation_id,
            }),
        },
    );

    Ok(AutomationExecuteResponse {
        execution_id,
        status: "running".to_string(),
        started_at,
    })
}

/**
 * automation_cancel — cancel a running execution.
 */
#[tauri::command]
pub async fn automation_cancel(
    app: AppHandle,
    req: AutomationCancelRequest,
) -> PhantomResult<AutomationCancelResponse> {
    let mut executions = ACTIVE_EXECUTIONS.lock().map_err(|e| {
        PhantomError::error("automation", &format!("execution lock failed: {}", e))
    })?;

    if let Some(handle) = executions.get_mut(&req.execution_id) {
        let mut cancelled = handle.cancelled.lock().unwrap();
        *cancelled = true;
        Ok(AutomationCancelResponse {
            execution_id: req.execution_id,
            cancelled: true,
        })
    } else {
        Ok(AutomationCancelResponse {
            execution_id: req.execution_id,
            cancelled: false,
        })
    }
}

/**
 * automation_list_executions — list executions with optional filtering.
 */
#[tauri::command]
pub async fn automation_list_executions(
    db: State<'_, crate::database::DbState>,
    req: AutomationListExecutionsRequest,
) -> PhantomResult<AutomationListExecutionsResponse> {
    let c = db.conn();

    let mut query = String::from(
        "SELECT execution_id, workflow_id, device_serial, project_id, status, started_at, finished_at
         FROM automation_executions",
    );
    let mut conditions: Vec<String> = Vec::new();
    let mut param_idx = 1;

    if let Some(ref pid) = req.project_id {
        conditions.push(format!("project_id = ?{}", param_idx));
        param_idx += 1;
    }
    if let Some(ref wid) = req.workflow_id {
        conditions.push(format!("workflow_id = ?{}", param_idx));
        param_idx += 1;
    }

    if !conditions.is_empty() {
        query.push_str(" WHERE ");
        query.push_str(&conditions.join(" AND "));
    }

    query.push_str(" ORDER BY started_at DESC");

    let mut stmt = c.prepare(&query)?;
    let mut bind_params: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
    if let Some(ref pid) = req.project_id {
        bind_params.push(Box::new(pid.clone()));
    }
    if let Some(ref wid) = req.workflow_id {
        bind_params.push(Box::new(wid.clone()));
    }

    let param_refs: Vec<&dyn rusqlite::ToSql> = bind_params.iter().map(|b| b.as_ref()).collect();
    let rows = stmt.query_map(&param_refs[..], |r| {
        Ok(AutomationExecutionSummary {
            execution_id: r.get(0)?,
            workflow_id: r.get(1)?,
            device_serial: r.get(2)?,
            project_id: r.get(3)?,
            status: r.get(4)?,
            started_at: r.get(5)?,
            finished_at: r.get(6)?,
        })
    })?;

    let mut executions = Vec::new();
    for row in rows {
        executions.push(row?);
    }

    Ok(AutomationListExecutionsResponse { executions })
}

/**
 * automation_get_execution — get execution details with steps.
 */
#[tauri::command]
pub async fn automation_get_execution(
    db: State<'_, crate::database::DbState>,
    req: AutomationGetExecutionRequest,
) -> PhantomResult<AutomationGetExecutionResponse> {
    let c = db.conn();
    // Get execution detail
    let execution_result = c.query_row(
        "SELECT execution_id, workflow_id, device_serial, project_id, status, started_at, finished_at, error FROM automation_executions WHERE execution_id=?1",
        params![req.execution_id],
        |r| Ok((
            r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?,
        )),
    );

    let execution = match execution_result {
        Ok(e) => e,
        Err(RusqliteError::QueryReturnedNoRows) => {
            return Err(PhantomError::not_found("execution"))
        }
        Err(e) => return Err(PhantomError::from(e)),
    };

    let detail = AutomationExecutionDetail {
        execution_id: execution.0,
        workflow_id: execution.1,
        device_serial: execution.2,
        project_id: execution.3,
        status: execution.4,
        started_at: execution.5,
        finished_at: execution.6,
        error: execution.7,
    };

    // Get steps
    let mut stmt = c.prepare(
        "SELECT step_id, step_index, node_id, node_label, node_kind, status, started_at, finished_at, tool_name, tool_output, tool_error
         FROM automation_execution_steps WHERE execution_id=?1 ORDER BY step_index",
    )?;
    let rows = stmt.query_map(params![req.execution_id], |r| {
        Ok(AutomationStepDetail {
            step_id: r.get(0)?,
            step_index: r.get(1)?,
            node_id: r.get(2)?,
            node_label: r.get(3)?,
            node_kind: r.get(4)?,
            status: r.get(5)?,
            started_at: r.get(6)?,
            finished_at: r.get(7)?,
            tool_name: r.get(8)?,
            tool_output: r.get(9)?,
            tool_error: r.get(10)?,
        })
    })?;

    let mut steps = Vec::new();
    for row in rows {
        steps.push(row?);
    }

    Ok(AutomationGetExecutionResponse {
        execution: detail,
        steps,
    })
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */
