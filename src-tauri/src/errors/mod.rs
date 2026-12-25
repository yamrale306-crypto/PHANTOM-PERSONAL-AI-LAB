use serde::Serialize;

/**
 * Typed error returned by every Phantom Rust command.
 *
 * Frontend consumers match on `code` and display `message` to the operator.
 * No raw shell output, stack traces, or credentials are ever leaked here.
 */
#[derive(Debug, Clone, Serialize)]
pub struct PhantomError {
    pub code: String,
    pub message: String,
}

impl PhantomError {
    pub fn not_installed(tool: &str) -> Self {
        Self {
            code: "NOT_INSTALLED".into(),
            message: format!("{} is not installed on this Fedora host.", tool),
        }
    }

    pub fn not_configured(tool: &str) -> Self {
        Self {
            code: "NOT_CONFIGURED".into(),
            message: format!("{} is present but not configured.", tool),
        }
    }

    pub fn disconnected(tool: &str) -> Self {
        Self {
            code: "DISCONNECTED".into(),
            message: format!("{} is not currently connected.", tool),
        }
    }

    pub fn error(tool: &str, detail: &str) -> Self {
        Self {
            code: "ERROR".into(),
            message: format!("{}: {}", tool, detail),
        }
    }

    pub fn invalid_input(field: &str) -> Self {
        Self {
            code: "INVALID_INPUT".into(),
            message: format!("Invalid input for field: {}", field),
        }
    }

    pub fn not_found(entity: &str) -> Self {
        Self {
            code: "NOT_FOUND".into(),
            message: format!("{} not found.", entity),
        }
    }

    pub fn access_denied(action: &str) -> Self {
        Self {
            code: "ACCESS_DENIED".into(),
            message: format!("Access denied: {}", action),
        }
    }

    pub fn database(detail: &str) -> Self {
        Self {
            code: "DATABASE_ERROR".into(),
            message: format!("Database operation failed: {}", detail),
        }
    }

    pub fn timeout(op: &str) -> Self {
        Self {
            code: "TIMEOUT".into(),
            message: format!("Operation timed out: {}", op),
        }
    }
}

impl std::fmt::Display for PhantomError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} — {}", self.code, self.message)
    }
}

impl std::error::Error for PhantomError {}

impl From<rusqlite::Error> for PhantomError {
    fn from(err: rusqlite::Error) -> Self {
        Self::database(&err.to_string())
    }
}

impl From<std::io::Error> for PhantomError {
    fn from(err: std::io::Error) -> Self {
        Self::error("I/O", err.to_string().as_str())
    }
}

pub type PhantomResult<T> = Result<T, PhantomError>;
