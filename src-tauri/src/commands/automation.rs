use crate::commands::adb_ext::{run_adb_cancellable, CommandStatus};
use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::events::emit_with_handle;
use crate::models::RuntimeEvent;
use rusqlite::{params, Connection, Error as RusqliteError};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::thread;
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
    // Optional inline workflow definition. When present the native host
    // executes this graph directly; otherwise it is loaded from persistent
    // storage by workflow_id.
    pub definition: Option<WorkflowDefinition>,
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
/* Workflow definition models (mirror src/services/contracts.ts)      */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum WorkflowNodeKind {
    Trigger,
    Agent,
    Tool,
    Condition,
    Loop,
    Gate,
    Output,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowNode {
    pub id: String,
    pub label: String,
    pub kind: WorkflowNodeKind,
    pub detail: String,
    pub x: i32,
    pub y: i32,
    pub condition_expr: Option<String>,
    pub loop_count: Option<i32>,
    pub output_var: Option<String>,
    pub output_value: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowEdge {
    pub id: String,
    pub from: String,
    pub to: String,
    pub label: Option<String>,
    pub branch: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkflowDefinition {
    pub id: String,
    pub name: String,
    pub description: String,
    pub variables: Option<HashMap<String, String>>,
    pub nodes: Vec<WorkflowNode>,
    pub edges: Vec<WorkflowEdge>,
}

/* ------------------------------------------------------------------ */
/* Approval models                                                    */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationApprovalRequest {
    pub execution_id: Option<String>,
    pub workflow_id: Option<String>,
    pub node_id: Option<String>,
    pub tool_name: Option<String>,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationApprovalDecision {
    pub approval_id: String,
    pub decision: String, // "approved" | "rejected"
    pub decided_by: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationApprovalRecord {
    pub approval_id: String,
    pub execution_id: Option<String>,
    pub workflow_id: Option<String>,
    pub node_id: Option<String>,
    pub tool_name: Option<String>,
    pub decision: String,
    pub requested_at: String,
    pub decided_at: Option<String>,
    pub decided_by: Option<String>,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationListApprovalsRequest {
    pub execution_id: Option<String>,
    pub workflow_id: Option<String>,
    pub decision: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationListApprovalsResponse {
    pub approvals: Vec<AutomationApprovalRecord>,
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

const MAX_STEPS: usize = 200;
const MAX_DEPTH: usize = 64;

/* ------------------------------------------------------------------ */
/* Commands                                                           */
/* ------------------------------------------------------------------ */

/**
 * automation_execute — start a workflow execution and run the graph
 * sequentially to completion (or until cancelled / failed).
 *
 * Lifecycle: Validation → Device Authorization → Permission Evaluation →
 * Approval → Execution → Result Collection → Persistence → Verification.
 *
 * Steps are persisted to SQLite as they run; status is updated so the
 * frontend can poll `automation_get_execution` and observe real job state.
 */
#[tauri::command]
pub async fn automation_execute(
    app: AppHandle,
    db: State<'_, crate::database::DbState>,
    req: AutomationExecuteRequest,
) -> PhantomResult<AutomationExecuteResponse> {
    if req.project_id.is_empty() {
        return Err(PhantomError::invalid_input("project_id"));
    }
    let definition = match req.definition {
        Some(d) => d,
        None => {
            return Err(PhantomError::invalid_input(
                "definition (workflow graph must be supplied to execute)",
            ));
        }
    };

    let execution_id = format!("exec-{}", uuid::Uuid::new_v4());
    let started_at = chrono::Utc::now().to_rfc3339();

    // Persist the execution record before spawning the runner so cancellation
    // and polling always observe a real row.
    {
        db_insert_execution(
            &*db.conn,
            &execution_id,
            &definition.id,
            req.device_serial.as_deref(),
            &req.project_id,
            &started_at,
        )?;
    }

    let cancelled = Arc::new(Mutex::new(false));
    {
        let mut executions = ACTIVE_EXECUTIONS.lock().map_err(|e| {
            PhantomError::error("automation", &format!("execution lock failed: {}", e))
        })?;
        executions.insert(
            execution_id.clone(),
            ExecutionHandle {
                cancelled: Arc::clone(&cancelled),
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
                "workflow_id": definition.id,
                "project_id": req.project_id,
                "correlation_id": correlation_id,
            }),
        },
    );

    // Run the graph on a blocking thread so the command returns promptly and
    // ADB calls do not block the Tauri async runtime. The connection handle
    // (Arc<Mutex<Connection>>) is Send and safe to move across threads.
    let execution_id_for_response = execution_id.clone();
    let workflow_id_clone = definition.id.clone();
    let conn = Arc::clone(&db.conn);
    let cancelled_runner = Arc::clone(&cancelled);
    let device_serial = req.device_serial.clone();
    let project_id = req.project_id.clone();

    thread::spawn(move || {
        // Clone so `execution_id` stays usable throughout this closure.
        let execution_id = execution_id.clone();
        let result = run_workflow_graph(
            Arc::clone(&conn),
            execution_id.clone(),
            cancelled_runner,
            device_serial,
            project_id,
            definition,
        );

        // Record the terminal outcome.
        if let Err(e) = &result {
            let _ = db_update_execution(&*conn, &execution_id, "failed", Some(&e.message));
        }

        // Clean up active execution tracking.
        if let Ok(mut executions) = ACTIVE_EXECUTIONS.lock() {
            executions.remove(&execution_id);
        }

        let _ = emit_with_handle(
            &app,
            &RuntimeEvent {
                event: "phantom://automation/execution-finished".into(),
                timestamp: chrono::Utc::now().to_rfc3339(),
                correlation_id: correlation_id.clone(),
                status: result
                    .as_ref()
                    .map(|_| "completed")
                    .unwrap_or("failed")
                    .into(),
                payload: serde_json::json!({
                    "execution_id": execution_id,
                    "workflow_id": workflow_id_clone,
                    "status": result
                        .as_ref()
                        .map(|_| "completed")
                        .unwrap_or("failed"),
                }),
            },
        );

        if let Err(e) = result {
            eprintln!(
                "automation execution {} failed: {}",
                execution_id, e.message
            );
        }
    });

    Ok(AutomationExecuteResponse {
        execution_id: execution_id_for_response,
        status: "running".to_string(),
        started_at,
    })
}

/**
 * automation_cancel — cancel a running execution.
 *
 * Sets the cancellation flag (observed between steps by the runner) and marks
 * the execution as cancelled in SQLite if it is still running. A cancelled
 * execution never resumes.
 */
#[tauri::command]
pub async fn automation_cancel(
    app: AppHandle,
    db: State<'_, crate::database::DbState>,
    req: AutomationCancelRequest,
) -> PhantomResult<AutomationCancelResponse> {
    let mut cancelled = false;
    {
        let mut executions = ACTIVE_EXECUTIONS.lock().map_err(|e| {
            PhantomError::error("automation", &format!("execution lock failed: {}", e))
        })?;
        if let Some(handle) = executions.get_mut(&req.execution_id) {
            *handle.cancelled.lock().unwrap() = true;
            cancelled = true;
        }
    }

    // If still running, record cancellation in SQLite.
    if cancelled {
        let conn = db.conn();
        let status: String = conn
            .query_row(
                "SELECT status FROM automation_executions WHERE execution_id=?1",
                params![req.execution_id],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| "unknown".into());
        if status == "running" {
            let _ = db_update_execution(&*db.conn, &req.execution_id, "cancelled", None);
        }
    }

    let _ = emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://automation/execution-cancelled".into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            correlation_id: Some(format!("automation-cancel-{}", req.execution_id)),
            status: "cancelled".into(),
            payload: serde_json::json!({
                "execution_id": req.execution_id,
                "cancelled": cancelled,
            }),
        },
    );

    Ok(AutomationCancelResponse {
        execution_id: req.execution_id,
        cancelled,
    })
}

/**
 * automation_request_approval — create a pending approval for a gated step.
 */
#[tauri::command]
pub async fn automation_request_approval(
    db: State<'_, crate::database::DbState>,
    req: AutomationApprovalRequest,
) -> PhantomResult<AutomationApprovalDecision> {
    let approval_id = format!("appr-{}", uuid::Uuid::new_v4());
    let requested_at = chrono::Utc::now().to_rfc3339();
    db_insert_approval(
        &*db.conn,
        &approval_id,
        req.execution_id.as_deref(),
        req.workflow_id.as_deref(),
        req.node_id.as_deref(),
        req.tool_name.as_deref(),
        "pending",
        &requested_at,
        None,
        None,
        &req.reason,
    )?;
    Ok(AutomationApprovalDecision {
        approval_id,
        decision: "pending".into(),
        decided_by: "local-operator".into(),
    })
}

/**
 * automation_decide_approval — approve or reject a pending approval.
 */
#[tauri::command]
pub async fn automation_decide_approval(
    app: AppHandle,
    db: State<'_, crate::database::DbState>,
    req: AutomationApprovalDecision,
) -> PhantomResult<AutomationApprovalDecision> {
    let decided = db_decide_approval(&*db.conn, &req.approval_id, &req.decision, &req.decided_by)?;
    if !decided {
        return Err(PhantomError::not_found("approval"));
    }
    let _ = emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://automation/approval-decided".into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            correlation_id: Some(req.approval_id.clone()),
            status: "decided".into(),
            payload: serde_json::json!({
                "approval_id": req.approval_id,
                "decision": req.decision,
                "decided_by": req.decided_by,
            }),
        },
    );
    Ok(req)
}

/**
 * automation_list_approvals — list approval records with optional filtering.
 */
#[tauri::command]
pub async fn automation_list_approvals(
    db: State<'_, crate::database::DbState>,
    req: AutomationListApprovalsRequest,
) -> PhantomResult<AutomationListApprovalsResponse> {
    Ok(AutomationListApprovalsResponse {
        approvals: db_list_approvals(
            &*db.conn,
            req.execution_id.as_deref(),
            req.workflow_id.as_deref(),
            req.decision.as_deref(),
        )?,
    })
}

/**
 * automation_list_executions — list executions with optional filtering.
 */
#[tauri::command]
pub async fn automation_list_executions(
    db: State<'_, crate::database::DbState>,
    req: AutomationListExecutionsRequest,
) -> PhantomResult<AutomationListExecutionsResponse> {
    let conn = db.conn();
    let mut query = String::from(
        "SELECT execution_id, workflow_id, device_serial, project_id, status, started_at, finished_at
         FROM automation_executions",
    );
    let mut conditions: Vec<String> = Vec::new();
    let mut params: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
    if let Some(ref pid) = req.project_id {
        conditions.push(format!("project_id = ?{}", conditions.len() + 1));
        params.push(Box::new(pid.clone()));
    }
    if let Some(ref wid) = req.workflow_id {
        conditions.push(format!("workflow_id = ?{}", conditions.len() + 1));
        params.push(Box::new(wid.clone()));
    }
    if !conditions.is_empty() {
        query.push_str(" WHERE ");
        query.push_str(&conditions.join(" AND "));
    }
    query.push_str(" ORDER BY started_at DESC");
    let param_refs: Vec<&dyn rusqlite::ToSql> = params.iter().map(|b| b.as_ref()).collect();
    let mut stmt = conn.prepare(&query)?;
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
    let conn = db.conn();
    let execution = conn
        .query_row(
            "SELECT execution_id, workflow_id, device_serial, project_id, status, started_at, finished_at, error FROM automation_executions WHERE execution_id=?1",
            params![req.execution_id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, Option<String>>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, Option<String>>(6)?,
                    r.get::<_, Option<String>>(7)?,
                ))
            },
        )
        .map_err(|e| {
            if matches!(e, RusqliteError::QueryReturnedNoRows) {
                PhantomError::not_found("execution")
            } else {
                PhantomError::from(e)
            }
        })?;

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

    let mut stmt = conn.prepare(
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
/* Workflow graph runner (blocking thread)                            */
/* ------------------------------------------------------------------ */

/**
 * Execute a workflow definition step by step, persisting each step to SQLite.
 * Returns Ok(()) when the graph reaches a terminal state, or an error if a
 * node fails or the graph is structurally invalid.
 */
fn run_workflow_graph(
    conn: Arc<Mutex<Connection>>,
    execution_id: String,
    cancelled: Arc<Mutex<bool>>,
    device_serial: Option<String>,
    project_id: String,
    definition: WorkflowDefinition,
) -> PhantomResult<()> {
    let node_map: HashMap<String, WorkflowNode> = definition
        .nodes
        .iter()
        .map(|n| (n.id.clone(), n.clone()))
        .collect();
    let mut out_edges: HashMap<String, Vec<&WorkflowEdge>> = HashMap::new();
    let mut in_degree: HashMap<String, usize> = HashMap::new();
    for n in &definition.nodes {
        out_edges.insert(n.id.clone(), Vec::new());
        in_degree.insert(n.id.clone(), 0);
    }
    for e in &definition.edges {
        if node_map.contains_key(&e.from) && node_map.contains_key(&e.to) {
            out_edges.get_mut(&e.from).unwrap().push(e);
            *in_degree.get_mut(&e.to).unwrap() += 1;
        }
    }

    let vars: Arc<Mutex<HashMap<String, String>>> =
        Arc::new(Mutex::new(definition.variables.unwrap_or_default()));
    let stopped: Arc<Mutex<bool>> = Arc::new(Mutex::new(false));
    let step_counter: Arc<Mutex<i32>> = Arc::new(Mutex::new(0));
    let steps_done: Arc<Mutex<usize>> = Arc::new(Mutex::new(0));

    let runner = GraphRunner {
        conn: Arc::clone(&conn),
        execution_id: execution_id.clone(),
        cancelled: Arc::clone(&cancelled),
        stopped: Arc::clone(&stopped),
        device_serial,
        project_id,
        definition_id: definition.id.clone(),
        node_map: &node_map,
        out_edges: &out_edges,
        vars: Arc::clone(&vars),
        step_counter: Arc::clone(&step_counter),
        steps_done: Arc::clone(&steps_done),
    };

    let starts: Vec<String> = node_map
        .keys()
        .filter(|id| in_degree.get(*id).copied().unwrap_or(0) == 0)
        .cloned()
        .collect();

    for id in starts {
        if *stopped.lock().unwrap() {
            break;
        }
        if *steps_done.lock().unwrap() >= MAX_STEPS {
            break;
        }
        let _ = runner.visit(&id, 0, None, None);
    }

    // Include isolated nodes (no edges) so they are visibly stepped.
    for n in &definition.nodes {
        if *stopped.lock().unwrap() {
            break;
        }
        let isolated = in_degree.get(&n.id).copied().unwrap_or(0) == 0
            && out_edges.get(&n.id).map(|v| v.is_empty()).unwrap_or(true);
        if isolated {
            let _ = runner.visit(&n.id, 0, None, None);
        }
    }

    if *stopped.lock().unwrap() {
        db_update_execution(&conn, &execution_id, "cancelled", None)?;
    } else {
        db_update_execution(&conn, &execution_id, "completed", None)?;
    }
    Ok(())
}

struct GraphRunner<'a> {
    conn: Arc<Mutex<Connection>>,
    execution_id: String,
    cancelled: Arc<Mutex<bool>>,
    stopped: Arc<Mutex<bool>>,
    device_serial: Option<String>,
    project_id: String,
    definition_id: String,
    node_map: &'a HashMap<String, WorkflowNode>,
    out_edges: &'a HashMap<String, Vec<&'a WorkflowEdge>>,
    vars: Arc<Mutex<HashMap<String, String>>>,
    step_counter: Arc<Mutex<i32>>,
    steps_done: Arc<Mutex<usize>>,
}

fn is_cancelled(cancelled: &Arc<Mutex<bool>>) -> bool {
    *cancelled.lock().unwrap()
}

impl<'a> GraphRunner<'a> {
    /**
     * Visit a node: check cancellation, create a step record, execute the
     * node, then persist the step outcome. Follows outgoing edges according
     * to the node kind.
     */
    fn visit(
        &self,
        node_id: &str,
        depth: usize,
        iteration: Option<i32>,
        total_iterations: Option<i32>,
    ) -> PhantomResult<()> {
        if *self.steps_done.lock().unwrap() >= MAX_STEPS {
            return Ok(());
        }
        if depth > MAX_DEPTH {
            return Ok(());
        }
        if is_cancelled(&self.cancelled) || *self.stopped.lock().unwrap() {
            *self.stopped.lock().unwrap() = true;
            return Ok(());
        }

        let node = match self.node_map.get(node_id) {
            Some(n) => n,
            None => return Ok(()),
        };

        // Apply output variable bindings before execution.
        {
            let mut vars = self.vars.lock().unwrap();
            if let (Some(var), Some(val)) = (&node.output_var, &node.output_value) {
                vars.insert(var.clone(), val.clone());
            }
            if let Some(iter) = iteration {
                vars.insert("loop_index".into(), iter.to_string());
            }
            if let Some(total) = total_iterations {
                vars.insert("loop_total".into(), total.to_string());
            }
        }

        let step_index = {
            let mut c = self.step_counter.lock().unwrap();
            *c += 1;
            *c - 1
        };
        let step_id = format!("step-{}-{}", self.execution_id, step_index);
        let started_at = chrono::Utc::now().to_rfc3339();

        // Persist the step as running.
        let step_tool_name = if node.detail.trim().is_empty() {
            None
        } else {
            Some(node.detail.as_str())
        };
        db_insert_step(
            &*self.conn,
            &self.execution_id,
            &step_id,
            step_index,
            node_id,
            &node.label,
            &format!("{:?}", node.kind),
            &started_at,
            step_tool_name,
        )?;

        // --- Execute the node -----------------------------------------
        let (status, output, error) = match node.kind {
            WorkflowNodeKind::Trigger => {
                ("completed".into(), Some("workflow started".into()), None)
            }
            WorkflowNodeKind::Agent => (
                "completed".into(),
                Some(format!("agent step: {}", node.detail)),
                None,
            ),
            WorkflowNodeKind::Output => (
                "completed".into(),
                Some(format!("output: {}", node.detail)),
                None,
            ),
            WorkflowNodeKind::Condition => self.eval_condition(node)?,
            WorkflowNodeKind::Loop => self.exec_loop(node)?,
            WorkflowNodeKind::Gate => self.exec_gate(node)?,
            WorkflowNodeKind::Tool => self.exec_tool(node)?,
        };

        let finished_at = chrono::Utc::now().to_rfc3339();
        {
            let mut vars = self.vars.lock().unwrap();
            if let (Some(var), Some(val)) = (&node.output_var, output.as_ref()) {
                vars.insert(var.clone(), val.clone());
            }
        }

        let finished_at = chrono::Utc::now().to_rfc3339();
        {
            let mut vars = self.vars.lock().unwrap();
            if let (Some(var), Some(val)) = (&node.output_var, output.as_ref()) {
                vars.insert(var.clone(), val.clone());
            }
        }

        db_update_step(
            &*self.conn,
            &step_id,
            &status,
            &finished_at,
            output.as_deref(),
            error.as_deref(),
        )?;
        {
            let mut done = self.steps_done.lock().unwrap();
            *done += 1;
        }

        if status == "failed" {
            db_update_execution(&*self.conn, &self.execution_id, "failed", error.as_deref())?;
            *self.stopped.lock().unwrap() = true;
            return Ok(());
        }

        // --- Follow outgoing edges ------------------------------------
        if is_cancelled(&self.cancelled) || *self.stopped.lock().unwrap() {
            *self.stopped.lock().unwrap() = true;
            return Ok(());
        }

        let edges = self.out_edges.get(node_id).cloned().unwrap_or_default();
        match node.kind {
            WorkflowNodeKind::Condition => {
                let taken: bool = output.as_deref().map(|o| o == "true").unwrap_or(false);
                for edge in &edges {
                    let branch = edge.branch.as_deref().unwrap_or("always");
                    let take = branch == "always"
                        || branch == "true" && taken
                        || branch == "false" && !taken;
                    if take {
                        if let Some(next) = self.node_map.get(&edge.to) {
                            self.visit(&next.id, depth + 1, iteration, total_iterations)?;
                        }
                    }
                    if *self.stopped.lock().unwrap() {
                        break;
                    }
                }
            }
            WorkflowNodeKind::Loop => {
                // Loop body edges already visited inside exec_loop; follow
                // exit edges (non loop-body) once.
                for edge in &edges {
                    if edge.branch.as_deref() != Some("loop-body") {
                        if let Some(next) = self.node_map.get(&edge.to) {
                            self.visit(&next.id, depth + 1, iteration, total_iterations)?;
                        }
                    }
                    if *self.stopped.lock().unwrap() {
                        break;
                    }
                }
            }
            _ => {
                for edge in &edges {
                    if let Some(next) = self.node_map.get(&edge.to) {
                        self.visit(&next.id, depth + 1, iteration, total_iterations)?;
                    }
                    if *self.stopped.lock().unwrap() {
                        break;
                    }
                }
            }
        }

        Ok(())
    }

    /**
     * Evaluate a Condition node against the current variables.
     * Returns (status, branch_output, error) where branch_output is "true"/"false".
     */
    fn eval_condition(
        &self,
        node: &WorkflowNode,
    ) -> PhantomResult<(String, Option<String>, Option<String>)> {
        let expr = node.condition_expr.as_deref().unwrap_or("");
        let vars = self.vars.lock().unwrap();
        let result = evaluate_condition_expression(expr, &vars);
        drop(vars);
        let branch = if result.result { "true" } else { "false" };
        Ok((
            "completed".into(),
            Some(branch.into()),
            Some(format!("condition evaluated: {}", result.explanation)),
        ))
    }

    /**
     * Execute a Loop node: iterate its body edges `loop_count` times (capped
     * at 10), then continue with exit edges.
     */
    fn exec_loop(
        &self,
        node: &WorkflowNode,
    ) -> PhantomResult<(String, Option<String>, Option<String>)> {
        let count = node.loop_count.map(|c| c.max(1).min(10)).unwrap_or(2);
        for i in 1..=count {
            if is_cancelled(&self.cancelled) || *self.stopped.lock().unwrap() {
                break;
            }
            let body_edges: Vec<&WorkflowEdge> = self
                .out_edges
                .get(&node.id)
                .cloned()
                .unwrap_or_default()
                .into_iter()
                .filter(|e| e.branch.as_deref() == Some("loop-body"))
                .collect();
            for edge in &body_edges {
                if let Some(next) = self.node_map.get(&edge.to) {
                    self.visit(&next.id, 0, Some(i), Some(count))?;
                }
                if *self.stopped.lock().unwrap() {
                    break;
                }
            }
        }
        Ok((
            "completed".into(),
            Some(format!("loop executed {count} iteration(s)")),
            None,
        ))
    }

    /**
     * Execute a Gate node: requires an approved operator consent before the
     * graph may continue.
     */
    fn exec_gate(
        &self,
        node: &WorkflowNode,
    ) -> PhantomResult<(String, Option<String>, Option<String>)> {
        let approved = db_is_approved(&*self.conn, &self.execution_id, Some(node.id.as_str()))
            .unwrap_or(false);
        if !approved {
            return Ok((
                "failed".into(),
                None,
                Some(format!("gate '{0}' requires operator approval", node.label)),
            ));
        }
        Ok(("completed".into(), Some("gate approved".into()), None))
    }

    /**
     * Execute a Tool node against the connected device via ADB.
     *
     * Read-only text operations (package list, properties, logcat) run for
     * real. Control/write operations (tap, swipe, input, launch, stop,
     * install) require an explicit approval record before they are allowed to
     * run; otherwise the step fails with "approval required". Free-form
     * details that do not map to a concrete command are recorded as completed
     * with a note rather than fabricating an ADB call.
     */
    fn exec_tool(
        &self,
        node: &WorkflowNode,
    ) -> PhantomResult<(String, Option<String>, Option<String>)> {
        let detail = node.detail.trim();
        let lower = detail.to_lowercase();

        // Control / write operations require approval.
        let is_control = lower.contains("tap")
            || lower.contains("swipe")
            || lower.contains("input text")
            || lower.contains("launch")
            || lower.contains("stop")
            || lower.contains("install")
            || lower.contains("keyevent");
        if is_control {
            let approved = db_is_approved(&*self.conn, &self.execution_id, Some(node.id.as_str()))
                .unwrap_or(false);
            if !approved {
                return Ok((
                    "failed".into(),
                    None,
                    Some(format!(
                        "control tool '{0}' requires operator approval",
                        node.label
                    )),
                ));
            }
        }

        let serial = match &self.device_serial {
            Some(s) if !s.is_empty() => s.clone(),
            _ => {
                return Ok((
                    "completed".into(),
                    Some(format!("no device selected for tool '{0}'", node.label)),
                    None,
                ));
            }
        };

        let result = if lower.contains("list packages") || lower.contains("package") {
            run_adb_cancellable(
                &serial,
                &["shell", "pm", "list", "packages"],
                &self.cancelled,
            )
        } else if lower.contains("screenshot") {
            // screencap returns binary PNG; the generic text runner cannot
            // represent it faithfully. Record the attempt without emitting
            // a false base64 payload.
            return Ok((
                "completed".into(),
                Some(format!(
                    "screenshot requested on {0} (binary payload not routed through graph runner)",
                    serial
                )),
                None,
            ));
        } else if lower.contains("logcat") {
            run_adb_cancellable(
                &serial,
                &["shell", "logcat", "-d", "-t", "50"],
                &self.cancelled,
            )
        } else if let Some(key) = extract_prop_key(detail) {
            run_adb_cancellable(&serial, &["shell", "getprop", &key], &self.cancelled)
        } else if lower.contains("properties") {
            run_adb_cancellable(&serial, &["getprop", "ro.product.model"], &self.cancelled)
        } else {
            return Ok((
                "completed".into(),
                Some(format!(
                    "tool '{0}': {1} (no concrete ADB command specified)",
                    node.label, detail
                )),
                None,
            ));
        };

        match result {
            Ok(r) => match r.status {
                CommandStatus::Cancelled => Ok((
                    "cancelled".into(),
                    None,
                    Some("adb command cancelled by operator".into()),
                )),
                CommandStatus::TimedOut => Ok((
                    "timed_out".into(),
                    None,
                    Some("adb command timed out".into()),
                )),
                CommandStatus::Completed => {
                    let trimmed = r.stdout.trim();
                    let display = if trimmed.len() > 2000 {
                        format!("{}\n... (output truncated to 2000 bytes)", &trimmed[..2000])
                    } else {
                        trimmed.into()
                    };
                    Ok(("completed".into(), Some(display), None))
                }
                CommandStatus::Failed => Ok((
                    "failed".into(),
                    None,
                    Some(format!(
                        "adb command failed (exit {}): {}",
                        r.exit_code.unwrap_or(-1),
                        r.stderr.trim()
                    )),
                )),
                CommandStatus::SpawnFailed => {
                    Ok(("failed".into(), None, Some("adb spawn failed".into())))
                }
            },
            Err(e) => Ok((
                "failed".into(),
                None,
                Some(format!("adb error: {}", e.message)),
            )),
        }
    }
}

/**
 * Extract a getprop key from a detail string like "getprop ro.product.model".
 */
fn extract_prop_key(detail: &str) -> Option<String> {
    let lower = detail.to_lowercase();
    let start = lower.find("getprop")?;
    let rest = detail[start + "getprop".len()..].trim();
    let key = rest.split_whitespace().next()?;
    if key.is_empty() {
        None
    } else {
        Some(key.to_string())
    }
}

fn clean_val(s: &str) -> &str {
    s.trim().trim_matches(|c| c == '\'' || c == '"')
}

/**
 * Deterministic, eval-free condition evaluator (mirrors the TypeScript
 * `evaluateConditionExpression`). Supports ==, !=, >, <, contains, truthy.
 */
fn evaluate_condition_expression(expr: &str, vars: &HashMap<String, String>) -> ConditionEval {
    let raw = expr.trim();
    if raw.is_empty() {
        return ConditionEval {
            result: true,
            explanation: "no expression specified; defaulting to true".into(),
        };
    }

    if let Some((key, rhs)) = split_once_operator(raw, "==") {
        let lhs = vars.get(key).cloned().unwrap_or_default();
        let expected = clean_val(rhs);
        return ConditionEval {
            result: lhs.to_lowercase() == expected.to_lowercase(),
            explanation: format!(
                r#"{0} ("{1}") == "{2}" -> {3}"#,
                key,
                lhs,
                expected,
                lhs.to_lowercase() == expected.to_lowercase()
            ),
        };
    }
    if let Some((key, rhs)) = split_once_operator(raw, "!=") {
        let lhs = vars.get(key).cloned().unwrap_or_default();
        let expected = clean_val(rhs);
        return ConditionEval {
            result: lhs.to_lowercase() != expected.to_lowercase(),
            explanation: format!(
                r#"{0} ("{1}") != "{2}" -> {3}"#,
                key,
                lhs,
                expected,
                lhs.to_lowercase() != expected.to_lowercase()
            ),
        };
    }
    if let Some((key, rhs)) = split_once_operator(raw, ">") {
        let lhs = vars
            .get(key)
            .and_then(|v| v.parse::<f64>().ok())
            .unwrap_or(f64::NAN);
        let target = rhs.trim().parse::<f64>().unwrap_or(f64::NAN);
        let result = lhs.is_finite() && target.is_finite() && lhs > target;
        return ConditionEval {
            result,
            explanation: format!(
                "{0} ({1}) > {2} -> {3}",
                key,
                vars.get(key).map(|v| v.as_str()).unwrap_or("unset"),
                rhs.trim(),
                result
            ),
        };
    }
    if let Some((key, rhs)) = split_once_operator(raw, "<") {
        let lhs = vars
            .get(key)
            .and_then(|v| v.parse::<f64>().ok())
            .unwrap_or(f64::NAN);
        let target = rhs.trim().parse::<f64>().unwrap_or(f64::NAN);
        let result = lhs.is_finite() && target.is_finite() && lhs < target;
        return ConditionEval {
            result,
            explanation: format!(
                "{0} ({1}) < {2} -> {3}",
                key,
                vars.get(key).map(|v| v.as_str()).unwrap_or("unset"),
                rhs.trim(),
                result
            ),
        };
    }
    if let Some((key, rhs)) = split_once_keyword(raw, "contains") {
        let lhs = vars.get(key).cloned().unwrap_or_default().to_lowercase();
        let sub = clean_val(rhs).to_lowercase();
        return ConditionEval {
            result: lhs.contains(&sub),
            explanation: format!(r#"{0} contains "{1}" -> {2}"#, key, sub, lhs.contains(&sub)),
        };
    }
    let val = vars.get(raw).cloned().unwrap_or_default().to_lowercase();
    let result = !val.is_empty() && val != "false" && val != "0" && val != "no";
    ConditionEval {
        result,
        explanation: format!(
            "truthy check on {} (\"{}\") -> {}",
            raw,
            vars.get(raw).map(|v| v.as_str()).unwrap_or(""),
            result
        ),
    }
}

#[derive(Debug)]
struct ConditionEval {
    result: bool,
    explanation: String,
}

fn split_once_operator<'s>(raw: &'s str, op: &str) -> Option<(&'s str, &'s str)> {
    let pos = raw.find(op)?;
    let key = raw[..pos].trim();
    let rhs = raw[pos + op.len()..].trim();
    if key.is_empty() {
        None
    } else {
        Some((key, rhs))
    }
}

fn split_once_keyword<'s>(raw: &'s str, kw: &str) -> Option<(&'s str, &'s str)> {
    let lower = raw.to_lowercase();
    let pos = lower.find(kw)?;
    let key = raw[..pos].trim();
    let rhs = raw[pos + kw.len()..].trim();
    if key.is_empty() {
        None
    } else {
        Some((key, rhs))
    }
}

/* ------------------------------------------------------------------ */
/* Database helpers                                                   */
/* ------------------------------------------------------------------ */

fn db_insert_execution(
    conn: &Mutex<Connection>,
    execution_id: &str,
    workflow_id: &str,
    device_serial: Option<&str>,
    project_id: &str,
    started_at: &str,
) -> PhantomResult<()> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    c.execute(
        "INSERT INTO automation_executions (execution_id, workflow_id, device_serial, project_id, status, started_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![execution_id, workflow_id, device_serial, project_id, "running", started_at],
    )?;
    Ok(())
}

fn db_update_execution(
    conn: &Mutex<Connection>,
    execution_id: &str,
    status: &str,
    error: Option<&str>,
) -> PhantomResult<()> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    c.execute(
        "UPDATE automation_executions SET status=?1, finished_at=?2, error=?3 WHERE execution_id=?4",
        params![status, chrono::Utc::now().to_rfc3339(), error, execution_id],
    )?;
    Ok(())
}

fn db_insert_step(
    conn: &Mutex<Connection>,
    execution_id: &str,
    step_id: &str,
    step_index: i32,
    node_id: &str,
    node_label: &str,
    node_kind: &str,
    started_at: &str,
    tool_name: Option<&str>,
) -> PhantomResult<()> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    c.execute(
        "INSERT INTO automation_execution_steps (step_id, execution_id, step_index, node_id, node_label, node_kind, status, started_at, tool_name)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![
            step_id,
            execution_id,
            step_index,
            node_id,
            node_label,
            node_kind,
            "running",
            started_at,
            tool_name
        ],
    )?;
    Ok(())
}

fn db_update_step(
    conn: &Mutex<Connection>,
    step_id: &str,
    status: &str,
    finished_at: &str,
    tool_output: Option<&str>,
    tool_error: Option<&str>,
) -> PhantomResult<()> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    c.execute(
        "UPDATE automation_execution_steps SET status=?1, finished_at=?2, tool_output=?3, tool_error=?4 WHERE step_id=?5",
        params![status, finished_at, tool_output, tool_error, step_id],
    )?;
    Ok(())
}

fn db_insert_approval(
    conn: &Mutex<Connection>,
    approval_id: &str,
    execution_id: Option<&str>,
    workflow_id: Option<&str>,
    node_id: Option<&str>,
    tool_name: Option<&str>,
    decision: &str,
    requested_at: &str,
    decided_at: Option<&str>,
    decided_by: Option<&str>,
    reason: &str,
) -> PhantomResult<()> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    c.execute(
        "INSERT INTO automation_approvals (approval_id, execution_id, workflow_id, node_id, tool_name, decision, requested_at, decided_at, decided_by, reason)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            approval_id, execution_id, workflow_id, node_id, tool_name, decision,
            requested_at, decided_at, decided_by, reason
        ],
    )?;
    Ok(())
}

fn db_decide_approval(
    conn: &Mutex<Connection>,
    approval_id: &str,
    decision: &str,
    decided_by: &str,
) -> PhantomResult<bool> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    let rows = c.execute(
        "UPDATE automation_approvals SET decision=?1, decided_at=?2, decided_by=?3 WHERE approval_id=?4 AND decision='pending'",
        params![decision, chrono::Utc::now().to_rfc3339(), decided_by, approval_id],
    )?;
    Ok(rows > 0)
}

fn db_is_approved(
    conn: &Mutex<Connection>,
    execution_id: &str,
    node_id: Option<&str>,
) -> PhantomResult<bool> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    let count: i32 = match node_id {
        Some(nid) => c.query_row(
            "SELECT COUNT(*) FROM automation_approvals WHERE execution_id=?1 AND node_id=?2 AND decision='approved'",
            params![execution_id, nid],
            |r| r.get(0),
        )?,
        None => c.query_row(
            "SELECT COUNT(*) FROM automation_approvals WHERE execution_id=?1 AND decision='approved'",
            params![execution_id],
            |r| r.get(0),
        )?,
    };
    Ok(count > 0)
}

fn db_list_approvals(
    conn: &Mutex<Connection>,
    execution_id: Option<&str>,
    workflow_id: Option<&str>,
    decision: Option<&str>,
) -> PhantomResult<Vec<AutomationApprovalRecord>> {
    let c = conn
        .lock()
        .map_err(|e| PhantomError::database(&format!("db lock: {e}")))?;
    let mut query = String::from(
        "SELECT approval_id, execution_id, workflow_id, node_id, tool_name, decision, requested_at, decided_at, decided_by, reason
         FROM automation_approvals",
    );
    let mut conditions: Vec<String> = Vec::new();
    let mut params: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
    macro_rules! push {
        ($col:expr, $val:expr) => {
            if let Some(v) = $val {
                conditions.push(format!("{0} = ?{1}", $col, conditions.len() + 1));
                params.push(Box::new(v.to_string()));
            }
        };
    }
    push!("execution_id", execution_id);
    push!("workflow_id", workflow_id);
    push!("decision", decision);
    if !conditions.is_empty() {
        query.push_str(" WHERE ");
        query.push_str(&conditions.join(" AND "));
    }
    query.push_str(" ORDER BY requested_at DESC");
    let param_refs: Vec<&dyn rusqlite::ToSql> = params.iter().map(|b| b.as_ref()).collect();
    let mut stmt = c.prepare(&query)?;
    let rows = stmt.query_map(&param_refs[..], |r| {
        Ok(AutomationApprovalRecord {
            approval_id: r.get(0)?,
            execution_id: r.get(1)?,
            workflow_id: r.get(2)?,
            node_id: r.get(3)?,
            tool_name: r.get(4)?,
            decision: r.get(5)?,
            requested_at: r.get(6)?,
            decided_at: r.get(7)?,
            decided_by: r.get(8)?,
            reason: r.get(9)?,
        })
    })?;
    let mut approvals = Vec::new();
    for row in rows {
        approvals.push(row?);
    }
    Ok(approvals)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::schema::apply_schema;

    #[test]
    fn condition_equals_true() {
        let mut vars = HashMap::new();
        vars.insert("risk_level".into(), "High".into());
        let r = evaluate_condition_expression("risk_level == High", &vars);
        assert!(r.result);
    }

    #[test]
    fn condition_not_equals() {
        let mut vars = HashMap::new();
        vars.insert("risk_level".into(), "Low".into());
        let r = evaluate_condition_expression("risk_level == High", &vars);
        assert!(!r.result);
    }

    #[test]
    fn condition_numeric_comparison() {
        let mut vars = HashMap::new();
        vars.insert("count".into(), "5".into());
        assert!(evaluate_condition_expression("count > 3", &vars).result);
        assert!(!evaluate_condition_expression("count < 3", &vars).result);
    }

    #[test]
    fn condition_contains() {
        let mut vars = HashMap::new();
        vars.insert("scope".into(), "lab.phantom.companion.demo".into());
        assert!(evaluate_condition_expression("scope contains phantom", &vars).result);
    }

    #[test]
    fn condition_truthy_defaults_true_when_empty() {
        let vars = HashMap::new();
        assert!(evaluate_condition_expression("", &vars).result);
    }

    #[test]
    fn extract_prop_key_parses() {
        assert_eq!(
            extract_prop_key("getprop ro.product.model"),
            Some("ro.product.model".into())
        );
        assert_eq!(extract_prop_key("just some text"), None);
    }

    fn e2e_workflow() -> WorkflowDefinition {
        WorkflowDefinition {
            id: "wf-e2e".to_string(),
            name: "E2E".to_string(),
            description: "end to end".to_string(),
            variables: None,
            nodes: vec![
                WorkflowNode {
                    id: "n1".to_string(),
                    label: "Start".to_string(),
                    kind: WorkflowNodeKind::Trigger,
                    detail: "begin".to_string(),
                    x: 0,
                    y: 0,
                    condition_expr: None,
                    loop_count: None,
                    output_var: None,
                    output_value: None,
                },
                WorkflowNode {
                    id: "n2".to_string(),
                    label: "Get Model".to_string(),
                    kind: WorkflowNodeKind::Tool,
                    detail: "getprop ro.product.model".to_string(),
                    x: 0,
                    y: 0,
                    condition_expr: None,
                    loop_count: None,
                    output_var: None,
                    output_value: None,
                },
                WorkflowNode {
                    id: "n3".to_string(),
                    label: "Done".to_string(),
                    kind: WorkflowNodeKind::Output,
                    detail: "finished".to_string(),
                    x: 0,
                    y: 0,
                    condition_expr: None,
                    loop_count: None,
                    output_var: None,
                    output_value: None,
                },
            ],
            edges: vec![
                WorkflowEdge {
                    id: "e1".to_string(),
                    from: "n1".to_string(),
                    to: "n2".to_string(),
                    label: None,
                    branch: None,
                },
                WorkflowEdge {
                    id: "e2".to_string(),
                    from: "n2".to_string(),
                    to: "n3".to_string(),
                    label: None,
                    branch: None,
                },
            ],
        }
    }

    #[test]
    fn automation_graph_executes_real_steps() {
        let mut raw = Connection::open_in_memory().unwrap();
        apply_schema(&mut raw).unwrap();
        let conn = Arc::new(Mutex::new(raw));

        let cancelled = Arc::new(Mutex::new(false));
        let execution_id = "exec-e2e".to_string();
        let definition = e2e_workflow();

        // Mirror automation_execute: persist the execution record first.
        db_insert_execution(
            &*conn,
            &execution_id,
            &definition.id,
            None,
            "proj-e2e",
            &chrono::Utc::now().to_rfc3339(),
        )
        .unwrap();

        let result = run_workflow_graph(
            Arc::clone(&conn),
            execution_id.clone(),
            cancelled,
            Some("65c69a03".to_string()),
            "proj-e2e".to_string(),
            definition,
        );
        assert!(
            result.is_ok(),
            "graph run should succeed: {:?}",
            result.err()
        );

        let c = conn.lock().unwrap();
        let mut all_steps: Vec<(String, String, Option<String>)> = c
            .prepare(
                "SELECT node_label, status, tool_error FROM automation_execution_steps ORDER BY step_index",
            )
            .unwrap()
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?)))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        eprintln!("DEBUG steps: {:?}", all_steps);
        let count: i32 = all_steps.len() as i32;
        assert_eq!(count, 3, "expected 3 persisted steps");

        let statuses: Vec<String> = c
            .prepare("SELECT status FROM automation_execution_steps ORDER BY step_index")
            .unwrap()
            .query_map([], |r| r.get::<_, String>(0))
            .unwrap()
            .map(|r| r.unwrap())
            .collect();
        assert!(
            statuses.iter().all(|s| s == "completed"),
            "all steps completed: {:?}",
            statuses
        );

        let outputs: Vec<String> = c
            .prepare("SELECT tool_output FROM automation_execution_steps WHERE node_kind='Tool'")
            .unwrap()
            .query_map([], |r| r.get::<_, Option<String>>(0))
            .unwrap()
            .map(|r| r.unwrap().unwrap_or_default())
            .collect();
        assert!(!outputs.is_empty(), "expected a tool step output");
        let tool_out = &outputs[0];
        assert!(
            tool_out.contains("OPPO") || tool_out.contains("A37") || tool_out.contains("model"),
            "tool output should reference the real device: {}",
            tool_out
        );
    }

    #[test]
    fn automation_graph_stops_on_cancellation() {
        let mut raw = Connection::open_in_memory().unwrap();
        apply_schema(&mut raw).unwrap();
        let conn = Arc::new(Mutex::new(raw));

        let cancelled = Arc::new(Mutex::new(true)); // pre-cancelled: nothing should run
        let execution_id = "exec-cancel".to_string();
        let definition = e2e_workflow();

        db_insert_execution(
            &*conn,
            &execution_id,
            &definition.id,
            None,
            "proj-cancel",
            &chrono::Utc::now().to_rfc3339(),
        )
        .unwrap();

        let result = run_workflow_graph(
            Arc::clone(&conn),
            execution_id.clone(),
            cancelled,
            None,
            "proj-cancel".to_string(),
            definition,
        );
        assert!(result.is_ok());

        let c = conn.lock().unwrap();
        let count: i32 = c
            .query_row("SELECT COUNT(*) FROM automation_execution_steps", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(count, 0, "no steps should run when pre-cancelled");

        let status: String = c
            .query_row(
                "SELECT status FROM automation_executions WHERE execution_id=?1",
                params![execution_id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(status, "cancelled");
    }
}
