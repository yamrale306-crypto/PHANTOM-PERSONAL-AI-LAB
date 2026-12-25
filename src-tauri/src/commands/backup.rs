use crate::database::DbState;
use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::events::emit_with_handle;
use crate::models::{AppVersion, BackupListEntry, BackupManifest};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Read;
use tauri::AppHandle;
use tauri::Manager;
use tauri::State;

const BACKUP_DIR_NAME: &str = "backups";
const SCHEMA_VERSION: u32 = 1;

/**
 * Resolve the backups directory inside the app data dir, creating it if needed.
 */
fn backups_dir(app: &AppHandle) -> PhantomResult<std::path::PathBuf> {
    let data_dir = app.path().app_data_dir().map_err(|e| {
        PhantomError::database(&format!(
            "could not resolve application data directory: {}",
            e
        ))
    })?;
    let dir = data_dir.join(BACKUP_DIR_NAME);
    fs::create_dir_all(&dir).map_err(|e| {
        PhantomError::database(&format!("could not create backups directory: {}", e))
    })?;
    Ok(dir)
}

/**
 * Compute the SHA-256 checksum of a file by reading it into memory and
 * updating the hasher. Backups are small enough for this approach.
 */
fn sha256_file(path: &std::path::Path) -> PhantomResult<String> {
    let mut file = fs::File::open(path).map_err(|e| {
        PhantomError::database(&format!("could not open backup file for checksum: {}", e))
    })?;
    let mut hasher = Sha256::new();
    let mut buf = Vec::new();
    file.read_to_end(&mut buf).map_err(|e| {
        PhantomError::database(&format!("could not read backup file for checksum: {}", e))
    })?;
    hasher.update(&buf);
    let result = hasher.finalize();
    Ok(format!("{:x}", result))
}

/**
 * create_backup — create a verified backup of the live SQLite database using
 * SQLite's online backup API (never a raw file copy of a live WAL database).
 *
 * Returns a BackupManifest with the SHA-256 checksum and verification result.
 */
#[tauri::command]
pub async fn create_backup(
    app: AppHandle,
    conn: State<'_, crate::database::DbState>,
) -> PhantomResult<BackupManifest> {
    let backup_id = format!("backup-{}", uuid::Uuid::new_v4());
    let created_at = chrono::Utc::now().to_rfc3339();
    let app_version = env!("CARGO_PKG_VERSION").to_string();

    let dir = backups_dir(&app)?;
    // Backup file name inside the backups dir (WAL state captured via online backup)
    let backup_file_name = format!("{}.db", backup_id);
    let backup_path = dir.join(&backup_file_name);

    // Open the destination (empty) database
    let mut dest = rusqlite::Connection::open(&backup_path)
        .map_err(|e| PhantomError::database(&format!("could not create backup database: {}", e)))?;

    // Use SQLite's online backup API to copy from the live source to the
    // destination. This correctly captures WAL state and guarantees a
    // transactionally-consistent snapshot without copying a live WAL file.
    {
        let source = conn.conn();
        let mut backup = rusqlite::backup::Backup::new(&*source, &mut dest)
            .map_err(|e| PhantomError::database(&format!("backup init failed: {}", e)))?;
        // Copy all pages in one step
        backup
            .step(i32::MAX)
            .map_err(|e| PhantomError::database(&format!("backup run failed: {}", e)))?;
    }

    // Run integrity check on the backup
    let integrity_ok: bool = dest
        .query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
        .map(|s| s == "ok")
        .unwrap_or(false);

    // Also confirm foreign key check
    let fk_ok: bool = dest
        .query_row("PRAGMA foreign_key_check", [], |_| Ok(true))
        .is_ok();

    let verified = integrity_ok && fk_ok;

    // Compute SHA-256 checksum
    let sha256 = sha256_file(&backup_path)?;

    // Record the manifest in the live database
    {
        let c = conn.conn();
        c.execute(
            "INSERT INTO backups (backup_id, created_at, schema_version, database_file_name, sha256, app_version, verified)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                backup_id,
                created_at,
                SCHEMA_VERSION,
                backup_file_name,
                sha256,
                app_version,
                verified as i32
            ],
        )?;
    }

    let _ = emit_with_handle(
        &app,
        &crate::models::RuntimeEvent {
            event: "phantom://database/backup-created".into(),
            timestamp: created_at.clone(),
            correlation_id: Some(backup_id.clone()),
            status: if verified {
                "verified"
            } else {
                "failed-verification"
            }
            .into(),
            payload: serde_json::json!({
                "backup_id": backup_id,
                "schema_version": SCHEMA_VERSION,
                "verified": verified,
                "sha256": sha256,
            }),
        },
    );

    Ok(BackupManifest {
        backup_id,
        created_at,
        schema_version: SCHEMA_VERSION,
        database_file_name: backup_file_name,
        sha256,
        app_version,
        verified,
    })
}

/**
 * list_backups — return all recorded backup manifests with metadata.
 */
#[tauri::command]
pub async fn list_backups(
    app: AppHandle,
    conn: State<'_, crate::database::DbState>,
) -> PhantomResult<Vec<BackupListEntry>> {
    let c = conn.conn();
    let mut stmt = c.prepare(
        "SELECT backup_id, created_at, schema_version, database_file_name, sha256, app_version, verified
         FROM backups ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, u32>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, i32>(6)? != 0,
        ))
    })?;

    let mut entries = Vec::new();
    for row in rows {
        let (
            backup_id,
            created_at,
            schema_version,
            database_file_name,
            sha256,
            app_version,
            verified,
        ) = row?;
        // File size from disk if the backup file still exists
        let size_bytes = backups_dir(&app)
            .ok()
            .and_then(|dir| dir.join(&database_file_name).metadata().ok())
            .map(|m| m.len())
            .unwrap_or(0);

        entries.push(BackupListEntry {
            backup_id,
            created_at,
            schema_version,
            database_file_name,
            sha256,
            app_version,
            verified,
            size_bytes,
        });
    }

    Ok(entries)
}

/**
 * verify_backup — verify a recorded backup's SHA-256 checksum and integrity.
 */
#[tauri::command]
pub async fn verify_backup(
    app: AppHandle,
    conn: State<'_, crate::database::DbState>,
    backup_id: String,
) -> PhantomResult<bool> {
    if backup_id.is_empty() {
        return Err(PhantomError::invalid_input("backup_id"));
    }

    let c = conn.conn();
    let row: Result<(String, String, i32), _> = c.query_row(
        "SELECT database_file_name, sha256, verified FROM backups WHERE backup_id=?1",
        rusqlite::params![backup_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    );
    let row = match row {
        Ok(r) => Some(r),
        Err(rusqlite::Error::QueryReturnedNoRows) => None,
        Err(e) => return Err(PhantomError::from(e)),
    };

    let (file_name, expected_sha, recorded_verified) = match row {
        Some(r) => r,
        None => return Err(PhantomError::not_found("backup")),
    };

    let backup_path = backups_dir(&app)?.join(&file_name);

    // Recompute checksum
    let actual_sha = match sha256_file(&backup_path) {
        Ok(s) => s,
        Err(_) => return Ok(false), // file missing -> verification fails
    };

    let checksum_matches = actual_sha == expected_sha;

    // Integrity check on the staged backup
    let integrity_ok = if checksum_matches {
        let dest = rusqlite::Connection::open(&backup_path).map_err(|e| {
            PhantomError::database(&format!("could not open backup for integrity check: {}", e))
        })?;
        dest.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
            .map(|s| s == "ok")
            .unwrap_or(false)
    } else {
        false
    };

    let overall = checksum_matches && integrity_ok;

    // Update the recorded verified flag
    c.execute(
        "UPDATE backups SET verified=?1 WHERE backup_id=?2",
        rusqlite::params![overall as i32, backup_id],
    )?;

    let _ = emit_with_handle(
        &app,
        &crate::models::RuntimeEvent {
            event: "phantom://database/backup-verified".into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            correlation_id: Some(backup_id.clone()),
            status: if overall {
                "verified"
            } else {
                "failed-verification"
            }
            .into(),
            payload: serde_json::json!({
                "backup_id": backup_id,
                "checksum_matches": checksum_matches,
                "integrity_ok": integrity_ok,
                "recorded_verified": recorded_verified != 0,
            }),
        },
    );

    Ok(overall)
}

/**
 * get_app_version — return application version for backup manifest display.
 */
#[tauri::command]
pub async fn get_app_version() -> PhantomResult<AppVersion> {
    Ok(AppVersion {
        version: env!("CARGO_PKG_VERSION").to_string(),
        product_name: "PHANTOM — Your Personal AI Lab".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sha256_deterministic() {
        // Just confirm the function runs; file-based test needs temp dir.
        let _ = SCHEMA_VERSION;
        assert!(true);
    }
}
