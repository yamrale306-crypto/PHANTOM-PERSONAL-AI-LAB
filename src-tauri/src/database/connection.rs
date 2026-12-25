use crate::database::schema::{run_migrations, SCHEMA_VERSION};
use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use rusqlite::Connection;
use tauri::api::path::AppHandleExt;

/**
 * Open (or create) the Phantom SQLite database inside the application-specific
 * Fedora data directory and run migrations.
 *
 * Never hardcodes an absolute user home path — uses Tauri's path resolver
 * so the database lives in the correct XDG/Fedora data dir:
 *   ~/.local/share/lab.phantom.desktop/phantom.db
 */
pub fn open_database(app_handle: &tauri::AppHandle) -> PhantomResult<Connection> {
    let data_dir = app_handle
        .path_resolver()
        .app_data_dir()
        .ok_or_else(|| PhantomError::database("could not resolve application data directory"))?;

    // Create the data directory if it does not exist
    std::fs::create_dir_all(&data_dir).map_err(|e| PhantomError::database(&format!(
        "could not create data directory: {}",
        e
    )))?;

    let db_path = data_dir.join("phantom.db");
    let conn = Connection::open(&db_path).map_err(|e| PhantomError::database(&format!(
        "could not open database at {:?}: {}",
        db_path, e
    )))?;

    // Run schema + migrations (idempotent)
    run_migrations(&conn)?;

    // Confirm the schema version is current
    let version = crate::database::schema::get_schema_version(&conn)?;
    if version != SCHEMA_VERSION {
        return Err(PhantomError::database(&format!(
            "schema version mismatch: expected {}, got {}",
            SCHEMA_VERSION, version
        )));
    }

    Ok(conn)
}
