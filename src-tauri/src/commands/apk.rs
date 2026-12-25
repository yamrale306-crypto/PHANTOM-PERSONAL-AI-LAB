use crate::errors::PhantomError;
use crate::errors::PhantomResult;
use crate::events::emit_with_handle;
use crate::models::RuntimeEvent;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use tauri::AppHandle;
use tauri::Manager;
use zip::ZipArchive;

/* ------------------------------------------------------------------ */
/* APK import / analysis models                                       */
/* ------------------------------------------------------------------ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkImportRequest {
    pub source_path: String,
    pub project_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkImportResponse {
    pub artifact_id: String,
    pub file_name: String,
    pub stored_path: String,
    pub sha256: String,
    pub sha1: String,
    pub size_bytes: u64,
    pub imported_at: String,
    pub project_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkValidateRequest {
    pub artifact_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkValidateResponse {
    pub artifact_id: String,
    pub valid: bool,
    pub zip_entries: usize,
    pub has_manifest: bool,
    pub has_dex: bool,
    pub dex_count: u32,
    pub suspicious_entries: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkMetadataResponse {
    pub artifact_id: String,
    pub package_name: Option<String>,
    pub version_name: Option<String>,
    pub version_code: Option<i32>,
    pub min_sdk: Option<i32>,
    pub target_sdk: Option<i32>,
    pub application_label: Option<String>,
    pub permissions: Vec<String>,
    pub activities: Vec<ComponentEntry>,
    pub services: Vec<ComponentEntry>,
    pub receivers: Vec<ComponentEntry>,
    pub providers: Vec<ComponentEntry>,
    pub native_libraries: Vec<String>,
    pub debuggable: bool,
    pub allow_backup: bool,
    pub uses_cleartext_traffic: bool,
    pub signing_info: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComponentEntry {
    pub name: String,
    pub exported: Option<bool>,
    pub permission: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxDecompileRequest {
    pub artifact_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxDecompileResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub status: String,
    pub output_dir: String,
    pub class_count: usize,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxListRequest {
    pub artifact_id: String,
    pub job_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxListResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub files: Vec<JadxFileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JadxFileEntry {
    pub path: String,
    pub language: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxReadRequest {
    pub artifact_id: String,
    pub job_id: String,
    pub file_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJadxReadResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub file_path: String,
    pub content: String,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkApktoolDecodeRequest {
    pub artifact_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkApktoolDecodeResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub status: String,
    pub output_dir: String,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkApktoolListRequest {
    pub artifact_id: String,
    pub job_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkApktoolListResponse {
    pub artifact_id: String,
    pub job_id: String,
    pub files: Vec<ApktoolFileEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApktoolFileEntry {
    pub path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkCompareRequest {
    pub base_artifact_id: String,
    pub target_artifact_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkCompareResponse {
    pub base_artifact_id: String,
    pub target_artifact_id: String,
    pub sha256_base: String,
    pub sha256_target: String,
    pub package_name_changed: bool,
    pub package_name_base: Option<String>,
    pub package_name_target: Option<String>,
    pub version_changed: bool,
    pub version_base: Option<String>,
    pub version_target: Option<String>,
    pub min_sdk_changed: bool,
    pub min_sdk_base: Option<i32>,
    pub min_sdk_target: Option<i32>,
    pub target_sdk_changed: bool,
    pub target_sdk_base: Option<i32>,
    pub target_sdk_target: Option<i32>,
    pub added_permissions: Vec<String>,
    pub removed_permissions: Vec<String>,
    pub added_activities: Vec<String>,
    pub removed_activities: Vec<String>,
    pub added_native_libs: Vec<String>,
    pub removed_native_libs: Vec<String>,
    pub debuggable_changed: bool,
    pub allow_backup_changed: bool,
    pub cleartext_changed: bool,
    pub dex_count_changed: bool,
    pub dex_count_base: u32,
    pub dex_count_target: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApkJobRecord {
    pub job_id: String,
    pub artifact_id: String,
    pub job_type: String,
    pub status: String,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub output_dir: Option<String>,
    pub error: Option<String>,
    pub tool_version: Option<String>,
}

/* ------------------------------------------------------------------ */
/* Active job tracking — prevent concurrent decompilations            */
/* ------------------------------------------------------------------ */

lazy_static::lazy_static! {
    static ref ACTIVE_JADX_JOBS: Mutex<HashMap<String, String>> = Mutex::new(HashMap::new());
    static ref ACTIVE_APKTOOL_JOBS: Mutex<HashMap<String, String>> = Mutex::new(HashMap::new());
}

const MAX_OUTPUT_BYTES: usize = 2_000_000;
const JADX_TIMEOUT_SECS: u64 = 300;
const APKTOOL_TIMEOUT_SECS: u64 = 300;
const MAX_ZIP_ENTRIES: usize = 50_000;
const MAX_UNCOMPRESSED_BYTES: u64 = 100_000_000;

/* ------------------------------------------------------------------ */
/* Path helpers                                                       */
/* ------------------------------------------------------------------ */

fn app_data_dir(app: &AppHandle) -> PhantomResult<PathBuf> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| PhantomError::database(&format!("could not resolve app data dir: {}", e)))?;
    let apk_dir = dir.join("apk");
    fs::create_dir_all(&apk_dir)
        .map_err(|e| PhantomError::database(&format!("could not create apk dir: {}", e)))?;
    Ok(apk_dir)
}

fn artifacts_dir(app: &AppHandle) -> PhantomResult<PathBuf> {
    let dir = app_data_dir(app)?.join("artifacts");
    fs::create_dir_all(&dir)
        .map_err(|e| PhantomError::database(&format!("could not create artifacts dir: {}", e)))?;
    Ok(dir)
}

fn jobs_dir(app: &AppHandle) -> PhantomResult<PathBuf> {
    let dir = app_data_dir(app)?.join("jobs");
    fs::create_dir_all(&dir)
        .map_err(|e| PhantomError::database(&format!("could not create jobs dir: {}", e)))?;
    Ok(dir)
}

fn stored_apk_path(app: &AppHandle, artifact_id: &str) -> PhantomResult<PathBuf> {
    Ok(artifacts_dir(app)?.join(format!("{}.apk", artifact_id)))
}

fn jadx_output_dir(app: &AppHandle, artifact_id: &str, job_id: &str) -> PhantomResult<PathBuf> {
    let dir = app_data_dir(app)?
        .join("jadx")
        .join(artifact_id)
        .join(job_id);
    fs::create_dir_all(&dir)
        .map_err(|e| PhantomError::database(&format!("could not create jadx output dir: {}", e)))?;
    Ok(dir)
}

fn apktool_output_dir(app: &AppHandle, artifact_id: &str, job_id: &str) -> PhantomResult<PathBuf> {
    let dir = app_data_dir(app)?
        .join("apktool")
        .join(artifact_id)
        .join(job_id);
    fs::create_dir_all(&dir).map_err(|e| {
        PhantomError::database(&format!("could not create apktool output dir: {}", e))
    })?;
    Ok(dir)
}

/* ------------------------------------------------------------------ */
/* SHA helpers                                                        */
/* ------------------------------------------------------------------ */

fn sha256_file(path: &Path) -> PhantomResult<String> {
    let mut file = fs::File::open(path)
        .map_err(|e| PhantomError::database(&format!("could not open file for sha256: {}", e)))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = file.read(&mut buf).map_err(|e| {
            PhantomError::database(&format!("could not read file for sha256: {}", e))
        })?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

fn sha1_file(path: &Path) -> PhantomResult<String> {
    use sha1::{Digest as Sha1Digest, Sha1};
    let mut file = fs::File::open(path)
        .map_err(|e| PhantomError::database(&format!("could not open file for sha1: {}", e)))?;
    let mut hasher = Sha1::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| PhantomError::database(&format!("could not read file for sha1: {}", e)))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

/* ------------------------------------------------------------------ */
/* Commands                                                           */
/* ------------------------------------------------------------------ */

/**
 * apk_import — import an APK artifact, compute SHA-256/SHA-1, store
 * the original artifact in the app-data directory, and create an
 * application identity record.
 */
#[tauri::command]
pub async fn apk_import(app: AppHandle, req: ApkImportRequest) -> PhantomResult<ApkImportResponse> {
    let source = Path::new(&req.source_path);
    if !source.exists() {
        return Err(PhantomError::not_found("source file"));
    }

    let metadata = fs::metadata(source)
        .map_err(|e| PhantomError::database(&format!("could not read source metadata: {}", e)))?;
    if metadata.len() > 500_000_000 {
        return Err(PhantomError::error(
            "apk",
            "source file exceeds 500MB limit.",
        ));
    }

    let sha256 = sha256_file(source)?;
    let sha1 = sha1_file(source)?;
    let size_bytes = metadata.len();

    let artifact_id = format!("apk-{}", uuid::Uuid::new_v4());
    let stored = stored_apk_path(&app, &artifact_id)?;
    fs::copy(source, &stored).map_err(|e| {
        PhantomError::database(&format!("could not copy APK to artifacts dir: {}", e))
    })?;

    let imported_at = chrono::Utc::now().to_rfc3339();

    // Record an analysis job for the import
    let job_id = format!("job-import-{}", uuid::Uuid::new_v4());
    let job_record = ApkJobRecord {
        job_id: job_id.clone(),
        artifact_id: artifact_id.clone(),
        job_type: "import".to_string(),
        status: "completed".to_string(),
        started_at: imported_at.clone(),
        finished_at: Some(imported_at.clone()),
        output_dir: Some(stored.to_string_lossy().to_string()),
        error: None,
        tool_version: Some("phantom-import/1.0".to_string()),
    };
    record_apk_job(&app, &job_record)?;

    let correlation_id = Some(format!("apk-import-{}", uuid::Uuid::new_v4()));
    let correlation_id_for_json = correlation_id.clone();
    let _ = emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://apk/imported".into(),
            timestamp: imported_at.clone(),
            correlation_id: correlation_id.clone(),
            status: "completed".into(),
            payload: serde_json::json!({
                "artifact_id": artifact_id,
                "file_name": source.file_name().unwrap_or_default().to_string_lossy(),
                "sha256": sha256,
                "size_bytes": size_bytes,
                "project_id": req.project_id,
                "correlation_id": correlation_id_for_json,
            }),
        },
    );

    Ok(ApkImportResponse {
        artifact_id,
        file_name: source
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string(),
        stored_path: stored.to_string_lossy().to_string(),
        sha256,
        sha1,
        size_bytes,
        imported_at,
        project_id: req.project_id,
    })
}

/**
 * apk_validate — validate ZIP structure, detect manifest, DEX files,
 * suspicious entries, and enforce extraction limits.
 */
#[tauri::command]
pub async fn apk_validate(
    app: AppHandle,
    req: ApkValidateRequest,
) -> PhantomResult<ApkValidateResponse> {
    let apk_path = stored_apk_path(&app, &req.artifact_id)?;
    if !apk_path.exists() {
        return Err(PhantomError::not_found("apk artifact"));
    }

    let file = fs::File::open(&apk_path)
        .map_err(|e| PhantomError::database(&format!("could not open APK: {}", e)))?;
    let mut zip = ZipArchive::new(file)
        .map_err(|e| PhantomError::error("apk", &format!("invalid ZIP archive: {}", e)))?;

    let mut zip_entries = 0;
    let mut has_manifest = false;
    let mut dex_count: u32 = 0;
    let mut suspicious: Vec<String> = Vec::new();
    let mut total_uncompressed: u64 = 0;
    let mut seen_names: HashSet<String> = HashSet::new();

    for i in 0..zip.len() {
        if zip_entries >= MAX_ZIP_ENTRIES {
            return Err(PhantomError::error(
                "apk",
                "ZIP entry count exceeds safety limit.",
            ));
        }
        let entry = zip
            .by_index(i)
            .map_err(|e| PhantomError::error("apk", &format!("could not read ZIP entry: {}", e)))?;

        let name = entry.name().to_string();
        if !seen_names.insert(name.clone()) {
            suspicious.push(format!("duplicate entry: {}", name));
        }
        zip_entries += 1;
        total_uncompressed += entry.size() as u64;
        if total_uncompressed > MAX_UNCOMPRESSED_BYTES {
            return Err(PhantomError::error(
                "apk",
                "ZIP decompression bomb detected.",
            ));
        }

        // Detect path traversal
        if name.contains("..") || name.starts_with('/') {
            suspicious.push(format!("path traversal: {}", name));
        }

        if name == "AndroidManifest.xml" {
            has_manifest = true;
        }
        if name.ends_with(".dex") {
            dex_count += 1;
        }
    }

    Ok(ApkValidateResponse {
        artifact_id: req.artifact_id,
        valid: has_manifest && dex_count > 0,
        zip_entries,
        has_manifest,
        has_dex: dex_count > 0,
        dex_count,
        suspicious_entries: suspicious,
        error: None,
    })
}

/**
 * apk_extract_metadata — use apktool to decode the binary manifest and
 * extract package name, version, SDK, permissions, components, etc.
 */
#[tauri::command]
pub async fn apk_extract_metadata(
    app: AppHandle,
    req: ApkValidateRequest,
) -> PhantomResult<ApkMetadataResponse> {
    let apk_path = stored_apk_path(&app, &req.artifact_id)?;
    if !apk_path.exists() {
        return Err(PhantomError::not_found("apk artifact"));
    }

    // Check apktool availability
    let apktool_ver = match Command::new("apktool").arg("--version").output() {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        _ => return Err(PhantomError::not_installed("apktool")),
    };

    let output_dir = apktool_output_dir(&app, &req.artifact_id, "metadata")?;
    let _ = fs::remove_dir_all(&output_dir);
    fs::create_dir_all(&output_dir).map_err(|e| {
        PhantomError::database(&format!("could not create apktool output dir: {}", e))
    })?;

    let status = Command::new("apktool")
        .args([
            "d",
            "-f",
            "-o",
            output_dir.to_str().unwrap(),
            apk_path.to_str().unwrap(),
        ])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .status()
        .map_err(|e| PhantomError::error("apktool", &format!("could not spawn: {}", e)))?;

    if !status.success() {
        return Err(PhantomError::error(
            "apktool",
            "apktool decode failed — manifest may be corrupt or unsupported.",
        ));
    }

    // Parse AndroidManifest.xml from decoded output
    let manifest_path = output_dir.join("AndroidManifest.xml");
    let manifest_content = fs::read_to_string(&manifest_path).unwrap_or_default();

    let package_name = extract_attr(&manifest_content, "package");
    let version_name = extract_attr(&manifest_content, "android:versionName");
    let version_code =
        extract_attr(&manifest_content, "android:versionCode").and_then(|v| v.parse::<i32>().ok());
    let min_sdk = extract_sdk_attr(&manifest_content, "minSdkVersion");
    let target_sdk = extract_sdk_attr(&manifest_content, "targetSdkVersion");
    let application_label = extract_attr(&manifest_content, "android:label");

    let debuggable = manifest_content.contains("android:debuggable=\"true\"");
    let allow_backup = !manifest_content.contains("android:allowBackup=\"false\"");
    let uses_cleartext = manifest_content.contains("android:usesCleartextTraffic=\"true\"");

    let permissions = extract_permissions(&manifest_content);
    let activities = extract_components(&manifest_content, "activity");
    let services = extract_components(&manifest_content, "service");
    let receivers = extract_components(&manifest_content, "receiver");
    let providers = extract_components(&manifest_content, "provider");

    let native_libs = extract_native_libraries(&output_dir);

    Ok(ApkMetadataResponse {
        artifact_id: req.artifact_id,
        package_name,
        version_name,
        version_code,
        min_sdk,
        target_sdk,
        application_label,
        permissions,
        activities,
        services,
        receivers,
        providers,
        native_libraries: native_libs,
        debuggable,
        allow_backup,
        uses_cleartext_traffic: uses_cleartext,
        signing_info: Some(format!("apktool {}", apktool_ver)),
    })
}

/**
 * apk_jadx_decompile — run JADX decompilation on the DEX files.
 * Only one JADX job may run at a time (8GB RAM constraint).
 */
#[tauri::command]
pub async fn apk_jadx_decompile(
    app: AppHandle,
    req: ApkJadxDecompileRequest,
) -> PhantomResult<ApkJadxDecompileResponse> {
    let apk_path = stored_apk_path(&app, &req.artifact_id)?;
    if !apk_path.exists() {
        return Err(PhantomError::not_found("apk artifact"));
    }

    // Prevent concurrent JADX jobs
    {
        let jobs = ACTIVE_JADX_JOBS
            .lock()
            .map_err(|e| PhantomError::error("jadx", &format!("job lock failed: {}", e)))?;
        if !jobs.is_empty() {
            return Err(PhantomError::error(
                "jadx",
                "another JADX decompilation is already running.",
            ));
        }
    }

    let job_id = format!("job-jadx-{}", uuid::Uuid::new_v4());
    let output_dir = jadx_output_dir(&app, &req.artifact_id, &job_id)?;

    {
        let mut jobs = ACTIVE_JADX_JOBS
            .lock()
            .map_err(|e| PhantomError::error("jadx", &format!("job lock failed: {}", e)))?;
        jobs.insert(req.artifact_id.clone(), job_id.clone());
    }

    let started_at = chrono::Utc::now().to_rfc3339();

    // Spawn jadx in a blocking thread
    let apk_path_clone = apk_path.clone();
    let output_dir_clone = output_dir.clone();
    let artifact_id_clone = req.artifact_id.clone();
    let job_id_clone = job_id.clone();

    std::thread::spawn(move || {
        let result = Command::new("jadx")
            .args([
                "-d",
                output_dir_clone.to_str().unwrap(),
                "--no-res",
                apk_path_clone.to_str().unwrap(),
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .status();

        // Clean up active job tracking
        {
            let mut jobs = ACTIVE_JADX_JOBS
                .lock()
                .map_err(|e| {
                    eprintln!("jadx cleanup lock error: {}", e);
                })
                .ok();
            if let Some(ref mut j) = jobs {
                j.remove(&artifact_id_clone);
            }
        }

        if let Err(e) = result {
            eprintln!("jadx spawn error: {}", e);
            let _ = fs::remove_dir_all(&output_dir_clone);
        }
    });

    // Record job
    let job_record = ApkJobRecord {
        job_id: job_id.clone(),
        artifact_id: req.artifact_id.clone(),
        job_type: "jadx_decompile".to_string(),
        status: "running".to_string(),
        started_at: started_at.clone(),
        finished_at: None,
        output_dir: Some(output_dir.to_string_lossy().to_string()),
        error: None,
        tool_version: Some("jadx 1.5.2".to_string()),
    };
    let _ = record_apk_job(&app, &job_record);

    let correlation_id = Some(format!("apk-jadx-{}", job_id));
    let correlation_id_for_json = correlation_id.clone();
    let _ = emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://apk/jadx-started".into(),
            timestamp: started_at.clone(),
            correlation_id: correlation_id.clone(),
            status: "started".into(),
            payload: serde_json::json!({
                "artifact_id": req.artifact_id,
                "job_id": job_id,
                "correlation_id": correlation_id_for_json,
            }),
        },
    );

    Ok(ApkJadxDecompileResponse {
        artifact_id: req.artifact_id,
        job_id,
        status: "running".to_string(),
        output_dir: output_dir.to_string_lossy().to_string(),
        class_count: 0,
        started_at,
    })
}

/**
 * apk_jadx_list — list decompiled source files from a JADX job.
 */
#[tauri::command]
pub async fn apk_jadx_list(
    app: AppHandle,
    req: ApkJadxListRequest,
) -> PhantomResult<ApkJadxListResponse> {
    let output_dir = jadx_output_dir(&app, &req.artifact_id, &req.job_id)?;
    if !output_dir.exists() {
        return Err(PhantomError::not_found("jadx output directory"));
    }

    let mut files: Vec<JadxFileEntry> = Vec::new();
    collect_source_files(&output_dir, &mut files, 0)?;

    Ok(ApkJadxListResponse {
        artifact_id: req.artifact_id,
        job_id: req.job_id,
        files,
    })
}

/**
 * apk_jadx_read — read a single decompiled source file with output limit.
 */
#[tauri::command]
pub async fn apk_jadx_read(
    app: AppHandle,
    req: ApkJadxReadRequest,
) -> PhantomResult<ApkJadxReadResponse> {
    let output_dir = jadx_output_dir(&app, &req.artifact_id, &req.job_id)?;
    let file_path = output_dir.join(&req.file_path);

    if !file_path.exists() || !file_path.is_file() {
        return Err(PhantomError::not_found("jadx source file"));
    }

    // Prevent path traversal
    let canonical_dir = output_dir.canonicalize().unwrap_or(output_dir.clone());
    let canonical_file = file_path.canonicalize().unwrap_or(file_path.clone());
    if !canonical_file.starts_with(&canonical_dir) {
        return Err(PhantomError::error("jadx", "path traversal detected"));
    }

    let metadata = fs::metadata(&file_path)
        .map_err(|e| PhantomError::database(&format!("could not read file metadata: {}", e)))?;
    let size_bytes = metadata.len();

    let mut file = fs::File::open(&file_path)
        .map_err(|e| PhantomError::database(&format!("could not open source file: {}", e)))?;

    let mut content = String::new();
    let mut truncated = false;
    let mut bytes_read = 0;
    let mut buf = [0u8; 8192];

    loop {
        if bytes_read >= MAX_OUTPUT_BYTES {
            truncated = true;
            break;
        }
        let n = file
            .read(&mut buf)
            .map_err(|e| PhantomError::database(&format!("could not read source file: {}", e)))?;
        if n == 0 {
            break;
        }
        bytes_read += n;
        content.push_str(&String::from_utf8_lossy(&buf[..n]));
    }

    Ok(ApkJadxReadResponse {
        artifact_id: req.artifact_id,
        job_id: req.job_id,
        file_path: req.file_path,
        content,
        truncated,
    })
}

/**
 * apk_apktool_decode — run apktool resource decoding.
 */
#[tauri::command]
pub async fn apk_apktool_decode(
    app: AppHandle,
    req: ApkApktoolDecodeRequest,
) -> PhantomResult<ApkApktoolDecodeResponse> {
    let apk_path = stored_apk_path(&app, &req.artifact_id)?;
    if !apk_path.exists() {
        return Err(PhantomError::not_found("apk artifact"));
    }

    // Check apktool availability
    let _apktool_ver = match Command::new("apktool").arg("--version").output() {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout).trim().to_string(),
        _ => return Err(PhantomError::not_installed("apktool")),
    };

    // Prevent concurrent apktool jobs
    {
        let jobs = ACTIVE_APKTOOL_JOBS
            .lock()
            .map_err(|e| PhantomError::error("apktool", &format!("job lock failed: {}", e)))?;
        if !jobs.is_empty() {
            return Err(PhantomError::error(
                "apktool",
                "another apktool decode is already running.",
            ));
        }
    }

    let job_id = format!("job-apktool-{}", uuid::Uuid::new_v4());
    let output_dir = apktool_output_dir(&app, &req.artifact_id, &job_id)?;

    {
        let mut jobs = ACTIVE_APKTOOL_JOBS
            .lock()
            .map_err(|e| PhantomError::error("apktool", &format!("job lock failed: {}", e)))?;
        jobs.insert(req.artifact_id.clone(), job_id.clone());
    }

    let started_at = chrono::Utc::now().to_rfc3339();

    // Spawn apktool in a blocking thread
    let apk_path_clone = apk_path.clone();
    let output_dir_clone = output_dir.clone();
    let artifact_id_clone = req.artifact_id.clone();
    let job_id_clone = job_id.clone();

    std::thread::spawn(move || {
        let result = Command::new("apktool")
            .args([
                "d",
                "-f",
                "-o",
                output_dir_clone.to_str().unwrap(),
                apk_path_clone.to_str().unwrap(),
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .status();

        // Clean up active job tracking
        {
            let mut jobs = ACTIVE_APKTOOL_JOBS
                .lock()
                .map_err(|e| {
                    eprintln!("apktool cleanup lock error: {}", e);
                })
                .ok();
            if let Some(ref mut j) = jobs {
                j.remove(&artifact_id_clone);
            }
        }

        if let Err(e) = result {
            eprintln!("apktool spawn error: {}", e);
            let _ = fs::remove_dir_all(&output_dir_clone);
        }
    });

    // Record job
    let job_record = ApkJobRecord {
        job_id: job_id.clone(),
        artifact_id: req.artifact_id.clone(),
        job_type: "apktool_decode".to_string(),
        status: "running".to_string(),
        started_at: started_at.clone(),
        finished_at: None,
        output_dir: Some(output_dir.to_string_lossy().to_string()),
        error: None,
        tool_version: Some("apktool 2.11.1".to_string()),
    };
    let _ = record_apk_job(&app, &job_record);

    let correlation_id = Some(format!("apk-apktool-{}", job_id));
    let correlation_id_for_json = correlation_id.clone();
    let _ = emit_with_handle(
        &app,
        &RuntimeEvent {
            event: "phantom://apk/apktool-started".into(),
            timestamp: started_at.clone(),
            correlation_id: correlation_id.clone(),
            status: "started".into(),
            payload: serde_json::json!({
                "artifact_id": req.artifact_id,
                "job_id": job_id,
                "correlation_id": correlation_id_for_json,
            }),
        },
    );

    Ok(ApkApktoolDecodeResponse {
        artifact_id: req.artifact_id,
        job_id,
        status: "running".to_string(),
        output_dir: output_dir.to_string_lossy().to_string(),
        started_at,
    })
}

/**
 * apk_apktool_list — list decoded files from an apktool job.
 */
#[tauri::command]
pub async fn apk_apktool_list(
    app: AppHandle,
    req: ApkApktoolListRequest,
) -> PhantomResult<ApkApktoolListResponse> {
    let output_dir = apktool_output_dir(&app, &req.artifact_id, &req.job_id)?;
    if !output_dir.exists() {
        return Err(PhantomError::not_found("apktool output directory"));
    }

    let mut files: Vec<ApktoolFileEntry> = Vec::new();
    collect_decoded_files(&output_dir, &mut files, 0)?;

    Ok(ApkApktoolListResponse {
        artifact_id: req.artifact_id,
        job_id: req.job_id,
        files,
    })
}

/**
 * apk_compare — compare two imported APK artifacts.
 */
#[tauri::command]
pub async fn apk_compare(
    app: AppHandle,
    req: ApkCompareRequest,
) -> PhantomResult<ApkCompareResponse> {
    let base_path = stored_apk_path(&app, &req.base_artifact_id)?;
    let target_path = stored_apk_path(&app, &req.target_artifact_id)?;

    if !base_path.exists() {
        return Err(PhantomError::not_found("base APK artifact"));
    }
    if !target_path.exists() {
        return Err(PhantomError::not_found("target APK artifact"));
    }

    let base_meta = apktool_metadata_internal(&base_path)?;
    let target_meta = apktool_metadata_internal(&target_path)?;

    let base_perms: std::collections::HashSet<String> =
        base_meta.permissions.iter().cloned().collect();
    let target_perms: std::collections::HashSet<String> =
        target_meta.permissions.iter().cloned().collect();

    let added: Vec<String> = target_perms.difference(&base_perms).cloned().collect();
    let removed: Vec<String> = base_perms.difference(&target_perms).cloned().collect();

    let base_acts: std::collections::HashSet<String> = base_meta
        .activities
        .iter()
        .map(|c| c.name.clone())
        .collect();
    let target_acts: std::collections::HashSet<String> = target_meta
        .activities
        .iter()
        .map(|c| c.name.clone())
        .collect();

    let added_acts: Vec<String> = target_acts.difference(&base_acts).cloned().collect();
    let removed_acts: Vec<String> = base_acts.difference(&target_acts).cloned().collect();

    let base_native: std::collections::HashSet<String> =
        base_meta.native_libraries.iter().cloned().collect();
    let target_native: std::collections::HashSet<String> =
        target_meta.native_libraries.iter().cloned().collect();

    let added_native: Vec<String> = target_native.difference(&base_native).cloned().collect();
    let removed_native: Vec<String> = base_native.difference(&target_native).cloned().collect();

    Ok(ApkCompareResponse {
        base_artifact_id: req.base_artifact_id,
        target_artifact_id: req.target_artifact_id,
        sha256_base: base_meta.sha256.clone(),
        sha256_target: target_meta.sha256.clone(),
        package_name_changed: base_meta.package_name != target_meta.package_name,
        package_name_base: base_meta.package_name,
        package_name_target: target_meta.package_name,
        version_changed: base_meta.version_name != target_meta.version_name
            || base_meta.version_code != target_meta.version_code,
        version_base: base_meta.version_name,
        version_target: target_meta.version_name,
        min_sdk_changed: base_meta.min_sdk != target_meta.min_sdk,
        min_sdk_base: base_meta.min_sdk,
        min_sdk_target: target_meta.min_sdk,
        target_sdk_changed: base_meta.target_sdk != target_meta.target_sdk,
        target_sdk_base: base_meta.target_sdk,
        target_sdk_target: target_meta.target_sdk,
        added_permissions: added,
        removed_permissions: removed,
        added_activities: added_acts,
        removed_activities: removed_acts,
        added_native_libs: added_native,
        removed_native_libs: removed_native,
        debuggable_changed: base_meta.debuggable != target_meta.debuggable,
        allow_backup_changed: base_meta.allow_backup != target_meta.allow_backup,
        cleartext_changed: base_meta.uses_cleartext_traffic != target_meta.uses_cleartext_traffic,
        dex_count_changed: base_meta.dex_count != target_meta.dex_count,
        dex_count_base: base_meta.dex_count,
        dex_count_target: target_meta.dex_count,
    })
}

/**
 * apk_list_jobs — list analysis jobs for an artifact or all.
 */
#[tauri::command]
pub async fn apk_list_jobs(
    app: AppHandle,
    artifact_id: Option<String>,
) -> PhantomResult<Vec<ApkJobRecord>> {
    let dir = jobs_dir(&app)?;
    let mut jobs: Vec<ApkJobRecord> = Vec::new();

    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().map_or(false, |e| e == "json") {
                let content = fs::read_to_string(&path).unwrap_or_default();
                if let Ok(job) = serde_json::from_str::<ApkJobRecord>(&content) {
                    if artifact_id.as_ref().map_or(true, |a| a == &job.artifact_id) {
                        jobs.push(job);
                    }
                }
            }
        }
    }

    jobs.sort_by(|a, b| b.started_at.cmp(&a.started_at));
    Ok(jobs)
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

fn record_apk_job(app: &AppHandle, job: &ApkJobRecord) -> PhantomResult<()> {
    let dir = jobs_dir(app)?;
    let path = dir.join(format!("{}.json", job.job_id));
    let content = serde_json::to_string_pretty(job)
        .map_err(|e| PhantomError::database(&format!("could not serialize job: {}", e)))?;
    fs::write(&path, content)
        .map_err(|e| PhantomError::database(&format!("could not write job record: {}", e)))?;
    Ok(())
}

fn extract_attr(xml: &str, attr: &str) -> Option<String> {
    let pattern = format!("{}=\"", attr);
    if let Some(start) = xml.find(&pattern) {
        let after = &xml[start + pattern.len()..];
        if let Some(end) = after.find('"') {
            return Some(after[..end].to_string());
        }
    }
    None
}

fn extract_sdk_attr(xml: &str, attr: &str) -> Option<i32> {
    extract_attr(xml, attr).and_then(|v| v.parse::<i32>().ok())
}

fn extract_permissions(xml: &str) -> Vec<String> {
    let mut perms = Vec::new();
    let pattern = "uses-permission";
    let mut start = 0;
    while let Some(pos) = xml[start..].find(pattern) {
        let abs_pos = start + pos;
        let segment = &xml[abs_pos..];
        if let Some(name) = extract_attr(segment, "android:name") {
            perms.push(name);
        }
        start = abs_pos + pattern.len();
    }
    perms
}

fn extract_components(xml: &str, tag: &str) -> Vec<ComponentEntry> {
    let mut comps = Vec::new();
    let open_tag = format!("<{} ", tag);
    let mut start = 0;
    while let Some(pos) = xml[start..].find(&open_tag) {
        let abs_pos = start + pos;
        let segment_end = xml[abs_pos..].find('>').unwrap_or(0);
        let segment = &xml[abs_pos..abs_pos + segment_end];

        let name = extract_attr(segment, "android:name").unwrap_or_default();
        let exported = extract_attr(segment, "android:exported").map(|v| v == "true");
        let permission = extract_attr(segment, "android:permission");

        comps.push(ComponentEntry {
            name,
            exported,
            permission,
        });
        start = abs_pos + 1;
    }
    comps
}

fn extract_native_libraries(output_dir: &Path) -> Vec<String> {
    let mut libs = Vec::new();
    let lib_dir = output_dir.join("lib");
    if lib_dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&lib_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    if let Some(arch) = path.file_name().and_then(|n| n.to_str()) {
                        if let Ok(files) = fs::read_dir(&path) {
                            for f in files.flatten() {
                                let fname = f.file_name().to_string_lossy().to_string();
                                if fname.ends_with(".so") {
                                    libs.push(format!("{}/{}", arch, fname));
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    libs
}

fn apktool_metadata_internal(apk_path: &Path) -> PhantomResult<ApkMetadataInternal> {
    use sha1::{Digest as Sha1Digest, Sha1};

    let sha256 = sha256_file(apk_path)?;
    let mut f = fs::File::open(apk_path).map_err(|e| PhantomError::database(&format!("{}", e)))?;
    let mut buf = Vec::new();
    f.read_to_end(&mut buf)
        .map_err(|e| PhantomError::database(&format!("{}", e)))?;
    let sha1 = format!("{:x}", Sha1::digest(&buf));

    // Quick ZIP scan for DEX count
    let file = fs::File::open(apk_path).map_err(|e| PhantomError::database(&format!("{}", e)))?;
    let mut zip =
        ZipArchive::new(file).map_err(|e| PhantomError::error("apk", &format!("{}", e)))?;
    let mut dex_count: u32 = 0;
    for i in 0..zip.len() {
        if let Ok(entry) = zip.by_index(i) {
            if entry.name().ends_with(".dex") {
                dex_count += 1;
            }
        }
    }

    // Try apktool decode for metadata
    let output_dir = std::env::temp_dir().join(format!("phantom-meta-{}", uuid::Uuid::new_v4()));
    let _ = fs::create_dir_all(&output_dir);
    let status = Command::new("apktool")
        .args([
            "d",
            "-f",
            "-o",
            output_dir.to_str().unwrap(),
            apk_path.to_str().unwrap(),
        ])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();

    let mut package_name = None;
    let mut version_name = None;
    let mut version_code = None;
    let mut min_sdk = None;
    let mut target_sdk = None;
    let mut application_label = None;
    let mut permissions = Vec::new();
    let mut activities = Vec::new();
    let mut services = Vec::new();
    let mut receivers = Vec::new();
    let mut providers = Vec::new();
    let mut native_libraries = Vec::new();
    let mut debuggable = false;
    let mut allow_backup = true;
    let mut uses_cleartext = false;

    if status.map_or(false, |s| s.success()) {
        if let Ok(manifest) = fs::read_to_string(output_dir.join("AndroidManifest.xml")) {
            package_name = extract_attr(&manifest, "package");
            version_name = extract_attr(&manifest, "android:versionName");
            version_code =
                extract_attr(&manifest, "android:versionCode").and_then(|v| v.parse().ok());
            min_sdk = extract_sdk_attr(&manifest, "minSdkVersion");
            target_sdk = extract_sdk_attr(&manifest, "targetSdkVersion");
            application_label = extract_attr(&manifest, "android:label");
            debuggable = manifest.contains("android:debuggable=\"true\"");
            allow_backup = !manifest.contains("android:allowBackup=\"false\"");
            uses_cleartext = manifest.contains("android:usesCleartextTraffic=\"true\"");
            permissions = extract_permissions(&manifest);
            activities = extract_components(&manifest, "activity");
            services = extract_components(&manifest, "service");
            receivers = extract_components(&manifest, "receiver");
            providers = extract_components(&manifest, "provider");
        }
        native_libraries = extract_native_libraries(&output_dir);
    }

    let _ = fs::remove_dir_all(&output_dir);

    Ok(ApkMetadataInternal {
        sha256,
        sha1,
        dex_count,
        package_name,
        version_name,
        version_code,
        min_sdk,
        target_sdk,
        application_label,
        permissions,
        activities,
        services,
        receivers,
        providers,
        native_libraries,
        debuggable,
        allow_backup,
        uses_cleartext_traffic: uses_cleartext,
    })
}

struct ApkMetadataInternal {
    sha256: String,
    sha1: String,
    dex_count: u32,
    package_name: Option<String>,
    version_name: Option<String>,
    version_code: Option<i32>,
    min_sdk: Option<i32>,
    target_sdk: Option<i32>,
    application_label: Option<String>,
    permissions: Vec<String>,
    activities: Vec<ComponentEntry>,
    services: Vec<ComponentEntry>,
    receivers: Vec<ComponentEntry>,
    providers: Vec<ComponentEntry>,
    native_libraries: Vec<String>,
    debuggable: bool,
    allow_backup: bool,
    uses_cleartext_traffic: bool,
}

fn collect_source_files(
    dir: &Path,
    files: &mut Vec<JadxFileEntry>,
    depth: usize,
) -> PhantomResult<()> {
    if depth > 10 {
        return Ok(());
    }
    if !dir.is_dir() {
        return Ok(());
    }

    for entry in fs::read_dir(dir).map_err(|e| PhantomError::database(&format!("{}", e)))? {
        let entry = entry.map_err(|e| PhantomError::database(&format!("{}", e)))?;
        let path = entry.path();
        let metadata = entry
            .metadata()
            .map_err(|e| PhantomError::database(&format!("{}", e)))?;

        if metadata.is_dir() {
            collect_source_files(&path, files, depth + 1)?;
        } else if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            if ext == "java" || ext == "kt" || ext == "smali" || ext == "xml" {
                let rel = path
                    .strip_prefix(dir)
                    .unwrap_or(&path)
                    .to_string_lossy()
                    .to_string();
                let language = match ext {
                    "java" => "java",
                    "kt" => "kotlin",
                    "smali" => "smali",
                    "xml" => "xml",
                    _ => "text",
                };
                files.push(JadxFileEntry {
                    path: rel,
                    language: language.to_string(),
                    size_bytes: metadata.len(),
                });
            }
        }
    }
    Ok(())
}

fn collect_decoded_files(
    dir: &Path,
    files: &mut Vec<ApktoolFileEntry>,
    depth: usize,
) -> PhantomResult<()> {
    if depth > 10 {
        return Ok(());
    }
    if !dir.is_dir() {
        return Ok(());
    }

    for entry in fs::read_dir(dir).map_err(|e| PhantomError::database(&format!("{}", e)))? {
        let entry = entry.map_err(|e| PhantomError::database(&format!("{}", e)))?;
        let path = entry.path();
        let metadata = entry
            .metadata()
            .map_err(|e| PhantomError::database(&format!("{}", e)))?;

        if metadata.is_dir() {
            collect_decoded_files(&path, files, depth + 1)?;
        } else {
            let rel = path
                .strip_prefix(dir)
                .unwrap_or(&path)
                .to_string_lossy()
                .to_string();
            files.push(ApktoolFileEntry {
                path: rel,
                size_bytes: metadata.len(),
            });
        }
    }
    Ok(())
}
