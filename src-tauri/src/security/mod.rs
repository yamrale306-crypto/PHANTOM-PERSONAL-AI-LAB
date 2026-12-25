use serde::Deserialize;

/**
 * Centralized permission evaluator for Phantom native commands.
 *
 * Every command handler must call the relevant check here before performing
 * a read, write, or execute operation. Security checks are never scattered
 * into frontend components.
 */

#[derive(Debug, Clone, Deserialize)]
pub struct CallerContext {
    pub operator_id: String,
    pub project_id: Option<String>,
    pub agent_id: Option<String>,
    pub application_id: Option<String>,
    pub session_id: Option<String>,
    pub allowed_project_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq)]
pub enum AccessMode {
    Read,
    Write,
}

/**
 * Result of a permission check.
 */
pub struct PermissionDecision {
    pub allowed: bool,
    pub reason: String,
}

/**
 * Validate that the caller's identifier matches the requested scope owner.
 * Used for project, agent, application, and session isolation.
 */
pub fn check_scope_owner(
    scope: &str,
    requested_owner: Option<&str>,
    caller_id: Option<&str>,
    allowed_ids: Option<&[String]>,
    mode: AccessMode,
) -> PermissionDecision {
    let target = requested_owner.or(caller_id).unwrap_or("");

    if target.is_empty() {
        return PermissionDecision {
            allowed: false,
            reason: format!("No {:?} identifier available for {} scope.", mode, scope),
        };
    }

    // Direct caller match
    if let Some(cid) = caller_id {
        if cid == target {
            return PermissionDecision {
                allowed: true,
                reason: format!("Caller owns {} scope {}.", scope, target),
            };
        }
    }

    // Allowed-projects grant (project scope only)
    if scope == "project" {
        if let Some(allowed) = allowed_ids {
            if allowed.contains(&target.to_string()) {
                return PermissionDecision {
                    allowed: true,
                    reason: format!("Caller granted access to project {}.", target),
                };
            }
        }
    }

    PermissionDecision {
        allowed: false,
        reason: format!(
            "Cross-{} access blocked: caller {:?} not authorized for {}.",
            scope, caller_id, target
        ),
    }
}

/**
 * Validate global-memory write permission.
 */
pub fn check_global_write(allow_global_write: bool) -> PermissionDecision {
    if allow_global_write {
        return PermissionDecision {
            allowed: true,
            reason: "Global memory write permitted.".into(),
        };
    }
    PermissionDecision {
        allowed: false,
        reason: "Caller is not permitted to modify global memory.".into(),
    }
}

/**
 * Validate that an application memory record belongs to a registered project.
 * The `application_project` is the project the application is registered under.
 */
pub fn check_application_belongs_to_project(
    application_id: &str,
    caller_project: Option<&str>,
    application_project: Option<&str>,
) -> PermissionDecision {
    let target_project = application_project.or(caller_project).unwrap_or("");
    if target_project.is_empty() {
        return PermissionDecision {
            allowed: false,
            reason: format!(
                "Application {} is not registered to any project.",
                application_id
            ),
        };
    }
    if let Some(cp) = caller_project {
        if cp == target_project {
            return PermissionDecision {
                allowed: true,
                reason: format!(
                    "Application {} belongs to caller project {}.",
                    application_id, target_project
                ),
            };
        }
    }
    PermissionDecision {
        allowed: false,
        reason: format!(
            "Application {} belongs to project {}; caller project {:?} cannot access it.",
            application_id, target_project, caller_project
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_isolation_blocks_caller_from_other_project() {
        let decision = check_scope_owner(
            "project",
            Some("proj-a"),
            Some("proj-b"),
            None,
            AccessMode::Read,
        );
        assert!(!decision.allowed);
    }

    #[test]
    fn project_allows_same_project_caller() {
        let decision = check_scope_owner(
            "project",
            Some("proj-a"),
            Some("proj-a"),
            None,
            AccessMode::Read,
        );
        assert!(decision.allowed);
    }

    #[test]
    fn allowed_project_ids_grant_access() {
        let decision = check_scope_owner(
            "project",
            Some("proj-a"),
            Some("agent-x"),
            Some(&["proj-a".into(), "proj-b".into()]),
            AccessMode::Read,
        );
        assert!(decision.allowed);
    }

    #[test]
    fn global_write_denied_without_allow() {
        let decision = check_global_write(false);
        assert!(!decision.allowed);
    }

    #[test]
    fn global_write_allowed_with_allow() {
        let decision = check_global_write(true);
        assert!(decision.allowed);
    }
}
