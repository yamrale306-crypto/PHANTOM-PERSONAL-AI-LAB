# JADX Integration

## Overview

JADX (version 1.5.2) is integrated into Phantom for DEX decompilation and Java-like source recovery. JADX is invoked through a controlled Rust command with fixed argument arrays — no shell string concatenation.

## Operations

### Decompile
- **Command**: `apk_jadx_decompile`
- **Action**: Runs `jadx -d <output_dir> --no-res <apk_path>` on the imported APK
- **Concurrency**: Only one JADX job may run at a time (8 GB RAM constraint)
- **Timeout**: 300 seconds
- **Output**: DEX files are decompiled to Java-like source in the output directory

### List Source Files
- **Command**: `apk_jadx_list`
- **Action**: Walks the JADX output directory and lists all `.java`, `.kt`, `.smali`, `.xml` files
- **Pagination**: File paths and sizes are returned; individual files are read on demand

### Read Source File
- **Command**: `apk_jadx_read`
- **Action**: Reads a single decompiled source file with a 2 MB output limit
- **Safety**: Path traversal is prevented by canonicalizing paths and verifying they are within the output directory

## Source Browser

The APK Studio UI provides:
- Package/class browsing from the JADX file list
- Individual source file viewing with syntax highlighting
- Copy-to-clipboard for source excerpts
- Truncation warning for files exceeding 2 MB

## Limitations

- Decompiled output is an approximation; original source code is not recovered exactly
- Only one JADX job runs at a time to prevent memory exhaustion on 8 GB RAM systems
- JADX must be installed on the Fedora host (`/home/Deva/.local/bin/jadx`)
