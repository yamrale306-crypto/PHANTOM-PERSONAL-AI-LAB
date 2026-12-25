# APK Import

## Overview

APK import is the first step in the Phantom APK analysis pipeline. It validates the file type, computes cryptographic hashes, preserves the original artifact, and creates an application identity record for subsequent analysis.

## Import Process

1. **File Selection**: User selects an APK file via the APK Studio import button or drag-and-drop.
2. **File Type Validation**: The file extension is checked against `.apk`, `.aab`, `.zip`, `.xapk`.
3. **Size Check**: Files larger than 500 MB are rejected.
4. **SHA-256/SHA-1 Computation**: Cryptographic digests are computed using Rust's `sha2` and `sha1` crates.
5. **Artifact Storage**: The original APK is copied to the Phantom application data directory under `~/.local/share/lab.phantom.desktop/apk/artifacts/`.
6. **Application Identity Record**: An artifact record is created with the SHA-256 hash as a content identifier.
7. **Analysis Job Creation**: An import job record is stored in SQLite with status `completed`.

## Native Implementation

- **Command**: `apk_import`
- **Handler**: Rust Tauri command in `src-tauri/src/commands/apk.rs`
- **Storage**: Original APK files are never modified; they are copied to a controlled app-data directory
- **Original Preservation**: The source file is copied, not moved; the original remains untouched

## API Contract

### Request
```json
{
  "source_path": "/path/to/application.apk",
  "project_id": "proj-123"
}
```

### Response
```json
{
  "artifact_id": "apk-uuid-here",
  "file_name": "application.apk",
  "stored_path": "/home/Deva/.local/share/lab.phantom.desktop/apk/artifacts/apk-uuid-here.apk",
  "sha256": "a1b2c3d4...",
  "sha1": "e5f6a7b8...",
  "size_bytes": 1234567,
  "imported_at": "2026-12-25T10:00:00Z",
  "project_id": "proj-123"
}
```

## Security

- File type validation prevents non-APK files from being imported
- Size limit (500 MB) prevents resource exhaustion
- SHA-256 provides content integrity verification
- Original artifacts are stored in a controlled directory outside user-writable paths

## Verification

- SHA-256 hash can be independently verified using `sha256sum`
- The stored artifact is byte-identical to the source file
- Import job records are persisted in SQLite for audit trails
