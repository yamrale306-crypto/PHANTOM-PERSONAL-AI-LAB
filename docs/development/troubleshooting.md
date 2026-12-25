# Troubleshooting

**Status:** Documented.

## Tauri build fails: `Package glib-2.0 was not found`

**Cause:** Fedora system dev libraries (`glib2-devel`, `webkit2gtk3-devel`) not installed.

**Fix:**
```bash
sudo dnf install -y glib2-devel webkit2gtk3-devel librsvg2-devel libappindicator3-devel openssl-devel
```
Requires `sudo` approval (this session has no passwordless sudo).

## `cargo check` hangs or fails on network

`cargo` needs network access to fetch crates from crates.io. Ensure outbound HTTPS is available, or vendor dependencies.

## `npm run tauri:dev` — Vite dev URL mismatch

`tauri.conf.json` sets `devUrl: http://localhost:3000` with `beforeDevCommand: npm run dev`. The Express `dev` script (`tsx server.ts`) runs on PORT 3000 by default. Verify `PORT` env doesn't conflict.

## No ADB devices detected

`adb devices -l` returns empty when no physical Android device is attached. This is expected — the OPPO A37fw is not currently connected. The UI shows "No device attached" / "ADB not installed" honestly. Do not simulate device connections.

## ADB tool health shows "Not installed"

`/home/Deva/.local/bin/adb` is installed. If Tauri reports not-installed, ensure the Rust host process can locate `adb` on `PATH` (the `probe_tool` uses `Command::new("adb")` which relies on PATH).

## Browser preview vs native runtime

Browser preview shows honest `disconnected` bridge status. Real native data (ADB, SQLite, host info) only appears when running the Tauri desktop app (`npm run tauri:dev`).

## Existing tests

29 tests pass (`npm test`). Lint clean (`npm run lint`). Browser build passes (`npm run build`). These are unaffected by the Tauri system-libs blocker.
