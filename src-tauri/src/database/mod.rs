use rusqlite::Connection;
use std::sync::{Arc, Mutex};
use tauri::State;

pub mod connection;
pub mod models;
pub mod schema;

pub use connection::open_database;
pub use schema::{apply_schema, get_schema_version, run_migrations, SCHEMA_VERSION};

/**
 * Managed SQLite connection held in Tauri state.
 *
 * The connection is opened once on startup inside the application-specific
 * Fedora data directory and shared across commands via a Mutex. All queries
 * use prepared statements; WAL mode and foreign-key enforcement are enabled
 * at open time.
 */
pub struct DbState {
    pub conn: Arc<Mutex<Connection>>,
}

impl DbState {
    /**
     * Lock the connection for the duration of the returned guard.
     * The guard must not cross function boundaries.
     */
    pub fn conn(&self) -> std::sync::MutexGuard<'_, Connection> {
        self.conn.lock().expect("database mutex poisoned")
    }
}
