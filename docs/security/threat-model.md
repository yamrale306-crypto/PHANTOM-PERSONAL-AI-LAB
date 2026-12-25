# Threat Model

**Status:** Documented.

## Assets protected

- Local workspace memory (projects, agents, applications, sessions)
- SQLite persistent database
- Connected Android device (OPPO A37fw) via ADB
- Cloud AI credentials (GEMINI_API_KEY — server-side only, never in browser)
- Local engineering tools (ADB, scrcpy, JADX, Apktool, MobSF, Frida)

## Threats & mitigations

| Threat | Mitigation |
|--------|------------|
| Unrestricted shell access by AI/agent | No general-purpose shell command exposed; fixed ADB allowlist only |
| Cross-project memory leakage | Backend-enforced scope ownership in Rust |
| Credential leakage via events | Events carry safe metadata only; no keys/passwords |
| Raw SQL injection from frontend | Prepared statements; React never issues SQL |
| Live WAL file corruption during backup | SQLite online backup API, not raw file copy |
| Arbitrary remote website in privileged window | CSP `default-src 'self' tauri:;` |
| Fabricated device connections | Health probes report real states (not-installed/disconnected/etc.) |
| Non-loopback server exposure | Express server binds loopback by default (preserved) |

## Out of scope for v1

- Rooting devices, installing APKs, unlocking bootloaders, wiping data (require explicit approval + separate policy)
- Local LLM inference (explicitly prohibited — cloud-only AI)
