# Fedora Setup

**Status:** Documented.

## Hardware baseline (verified)

- Fedora Linux 45 (KDE Plasma)
- Intel Core i7-8550U (4c/8t)
- 7.6 GiB RAM
- Intel UHD 620 + NVIDIA MX130

## Runtime versions (verified)

| Tool | Version |
|------|---------|
| node | v24.24.0 |
| npm | 11.21.3 |
| rustc | 1.100.1 |
| cargo | 1.100.1 |
| git | 2.56.1 |

## Engineering tools (installed)

| Tool | Path | Status |
|------|------|--------|
| adb | /home/Deva/.local/bin/adb | v1.0.41, **no device attached** |
| scrcpy | /home/Deva/.local/bin/scrcpy | present |
| java | /usr/bin/java | present |
| jadx | /home/Deva/.local/bin/jadx | present |
| apktool | /home/Deva/.local/bin/apktool | present |

## Required system dev libraries (NOT installed — approval needed)

Tauri 2 on Linux requires:
```bash
sudo dnf install -y glib2-devel webkit2gtk3-devel librsvg2-devel libappindicator3-devel openssl-devel
```

Build tools already present: `gcc`, `make`, `pkg-config`, `openssl`, `curl`.

## Local AI

**Prohibited.** No Ollama, llama.cpp, or local LLM inference. Cloud-only AI (Google Gemini via server-side Express gateway).

## No mandatory services

No Docker, Kubernetes, PostgreSQL, Redis, or cloud-hosted databases required.
