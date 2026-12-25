# APK Comparison (Diff Engine)

## Overview

The APK Diff Engine compares two imported APK artifacts to identify structural changes between versions. Comparisons are based on actual extracted metadata, not sample data.

## Comparison Fields

| Field | Description |
|-------|-------------|
| SHA-256 | Content hash of both APKs |
| Package name | Whether the package identifier changed |
| Version | Version name and code changes |
| Min/Target SDK | SDK version changes |
| Permissions | Added and removed permissions |
| Activities | Added and removed exported activities |
| Native libraries | Added and removed `.so` files |
| Debuggable | Whether `android:debuggable` changed |
| Allow backup | Whether `android:allowBackup` changed |
| Cleartext traffic | Whether `android:usesCleartextTraffic` changed |
| DEX count | Change in number of DEX files |

## API Contract

### Request
```json
{
  "base_artifact_id": "apk-uuid-1",
  "target_artifact_id": "apk-uuid-2"
}
```

### Response
```json
{
  "base_artifact_id": "apk-uuid-1",
  "target_artifact_id": "apk-uuid-2",
  "sha256_base": "...",
  "sha256_target": "...",
  "package_name_changed": false,
  "version_changed": true,
  "added_permissions": [],
  "removed_permissions": [],
  "dex_count_changed": false,
  "dex_count_base": 1,
  "dex_count_target": 1
}
```

## Limitations

- Structural changes are identified, but behavioral changes require manual analysis
- DEX content comparison is not performed (only DEX count)
- Resource content differences are not compared
