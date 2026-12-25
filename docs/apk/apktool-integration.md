# Apktool Integration

## Overview

Apktool (version 2.11.1) is integrated into Phantom for Android resource decoding and binary manifest extraction. Apktool is invoked through controlled Rust commands with fixed argument arrays.

## Operations

### Decode Resources
- **Command**: `apk_apktool_decode`
- **Action**: Runs `apktool d -f -o <output_dir> <apk_path>` to decode resources, manifest, and Smali
- **Concurrency**: Only one apktool job may run at a time
- **Output**: Decoded resources in the output directory including `AndroidManifest.xml`, `res/`, `smali/`, and `assets/`

### List Decoded Files
- **Command**: `apk_apktool_list`
- **Action**: Walks the apktool output directory and lists all decoded files with sizes

## Metadata Extraction

The `apk_extract_metadata` command uses apktool to decode the manifest and extract:

| Field | Source |
|-------|--------|
| Package name | `package` attribute in manifest |
| Version name | `android:versionName` |
| Version code | `android:versionCode` |
| Min SDK | `minSdkVersion` |
| Target SDK | `targetSdkVersion` |
| Application label | `android:label` |
| Permissions | `uses-permission` entries |
| Activities/Services/Receivers/Providers | Component declarations with `android:exported` and `android:permission` |
| Native libraries | `.so` files in `lib/` directory |
| Debuggable | `android:debuggable` flag |
| Allow backup | `android:allowBackup` flag |
| Cleartext traffic | `android:usesCleartextTraffic` flag |

## Security

- APKs are decoded into isolated per-job output directories
- Original APK files are never modified
- Path traversal is prevented in file read operations
