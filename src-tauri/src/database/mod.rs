pub mod connection;
pub mod schema;
pub mod models;

use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use rusqlite::Connection;
use std::sync::Mutex;
use tauri::State;

/**
 * Managed SQLite connection held in Tauri state.
 *
 * The connection is opened once on startup inside the application-specific
 * Fedora data directory and shared across commands via a Mutex. All queries
 * use prepared statements; WAL mode and foreign-key enforcement are enabled
 * at open time.
 */
pub struct DbState {
    pub conn: Mutex<Connection>,
}

impl DbState {
    pub fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().expect("database mutex poisoned")
    }
}

/**
 * Tauri state accessor used by every database command.
 */
pub fn db_conn(state: State<'_, DbState>) -> PhantomResult<std::sync::MutexGuard<'_, Connection>> {
    Ok(state.conn())
}
