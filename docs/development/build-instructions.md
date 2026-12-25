# Build Instructions

**Status:** Documented.

## Prerequisites

1. Install system dev libraries (requires approval — see fedora-setup.md):
   ```bash
   sudo dnf install -y glib2-devel webkit2gtk3-devel librsvg2-devel libappindicator3-devel openssl-devel
   ```
2. Node dependencies (already installed):
   ```bash
   cd /home/Deva/Desktop/Phantom
   npm install
   ```

## Browser preview (no system packages needed)

```bash
npm run dev     # Express + Vite dev server
npm run build   # Vite production build
npm run preview # Vite production preview
npm test        # 29 unit tests
npm run lint    # tsc --noEmit
```

## Tauri desktop (requires system dev libraries)

```bash
npm run tauri:dev   # Vite dev + Rust host
npm run tauri:build # Vite prod build + Rust binary packaging
```

The Rust host compiles from `src-tauri/`. `cargo check` verifies the Rust source; `cargo test` runs Rust unit tests.

## Scripts added to package.json

| Script | Command |
|--------|---------|
| `tauri:dev` | `tauri dev` |
| `tauri:build` | `tauri build` |

Existing scripts (`dev`, `build`, `start`, `preview`, `clean`, `lint`, `test`) preserved.
