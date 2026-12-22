Study Forge — Isolated Plain-Text Code Export (`code-txt/`)
===========================================================

This folder is completely isolated from the running web app, Service Worker (`sw.js`),
GitHub Pages build (`.github/workflows/pages.yml`), VPS web root (`desktop/vps/update-from-git.sh`),
and Electron desktop installer (`desktop/package.json`). It will NEVER interfere with execution.

Contents:
- `studyforge-full-code.txt`: Single combined plain-text bundle of every source, config, workflow,
  style, script, and VPS/desktop infrastructure file (`===== <relative-path> =====` headers).
- `files/`: Every source file exported individually with `.txt` appended (e.g., `files/js/01a-core-ai.js.txt`).
- `export-txt-bundle.ps1`: Re-runs the full `.txt` export on Windows PowerShell.

To regenerate after editing code:
  powershell -NoProfile -ExecutionPolicy Bypass -File .\code-txt\export-txt-bundle.ps1
