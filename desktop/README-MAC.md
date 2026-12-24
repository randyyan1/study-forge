# StudyForge v9 — MacBook App Setup & Release Signing

StudyForge v9 (`9.0.0`) stays **100% browser-accessible**, while running primarily as a standalone app on your MacBook so **Camera, Microphone, Web Crypto (PIN & `.sfenc` encryption), and offline Service Worker caching** all work without `file://` restrictions.

## Option 1 — Fastest: Safari "Add to Dock" (macOS Sonoma+)
1. From the Study Forge repo root, run `node desktop/sf-serve.mjs`, then open `http://127.0.0.1:8766/index.html`. Python 3 can serve a static session with `python3 -m http.server 4173 --bind 127.0.0.1` if Node is unavailable; Job Bank fetch needs the Node server or the Mac launcher.
2. Open it in **Safari**.
3. Click **File → Add to Dock…** and name it **StudyForge**.
4. You now have a real Dock icon (`icons/icon-192.png` / `icon-512.png`) and standalone app window.

*(Same works in Chrome/Edge via the **Install StudyForge** button inside the app or the address-bar install icon.)*

## Mac development checkout
1. Install Node.js 22+ and, if you want the static launcher, Python 3 (`python3` on macOS).
2. Clone the repo and open Terminal in the repo root.
3. Run tests:
   ```bash
   node tests/verify-modules.mjs
   node --test tests/studyforge.test.mjs
   ```
4. Serve the app, including the local Job Bank proxy:
   ```bash
   node desktop/sf-serve.mjs
   ```
   Open `http://127.0.0.1:8766/index.html`. The server binds loopback by default. For an iPad on the same Wi-Fi, run `SF_HOST=0.0.0.0 node desktop/sf-serve.mjs` and open the Mac’s LAN address. Training archives go to the Mac OneDrive Documents folder when OneDrive is installed, otherwise `~/Documents/StudyForge Data`. Override with `SF_DATA_DIR`.

## Option 2 — Zero-Install Desktop Launcher (`.command`)
1. On your MacBook, open Terminal once and run:
   ```bash
   chmod +x desktop/Start-StudyForge-Mac.command
   ```
2. Double-click `desktop/Start-StudyForge-Mac.command` anytime.
3. It checks `/manifest.webmanifest` before reusing port `4173` (refusing to hijack an unrelated server), rotates logs at 1 MB under `~/Library/Logs/StudyForge/server.log`, binds strictly to `127.0.0.1:4173`, and opens StudyForge in a chromeless app window.

## Option 3 — Native macOS `.app` / `.dmg` (Electron 9.0.0)
To build a standalone `.dmg` you can drag into `/Applications`:
```bash
cd desktop
npm install
npm run dist:mac
```
The built app lands in `desktop/dist/` using `desktop/icon.icns` and `desktop/entitlements.mac.plist`. Inside Electron, `main.js` provides:
- Internal loopback-only `127.0.0.1:4173` server with strict `path.sep`-guarded static serving, no wildcard CORS, tightened `Content-Security-Policy` (no `'unsafe-eval'`), and explicit session permission gating (camera/mic/fullscreen only).
- Hardened IPC (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict `event.senderFrame` origin validation — no loopback HTTP admin routes).
- Safe external-link handling (`setWindowOpenHandler` + `will-navigate` guards blocking suspicious auth/redirect patterns).
- Atomic weekly JSON auto-backups saved to `~/Documents/StudyForge Backups/` (`.tmp` + `fsync` + `rename`) wrapped in a SHA-256 integrity envelope (`sfBackupEnvelope: 1`, `schemaVersion: 9`), plus live `sf:backup-result` status notifications (`saved` / `skipped` / `failed`).
- Global Quick-Capture shortcut (`⌘⇧F` / `Ctrl+Shift+F`) and manual backup (`⌘⇧B` / `Ctrl+Shift+B`).

### Signed & Notarized macOS Releases
`desktop/package.json` ships with `hardenedRuntime: true`, `entitlements.mac.plist`, and camera/mic `extendInfo` descriptions. To produce Apple-notarized `.dmg` / `.zip` builds in CI (`.github/workflows/release.yml`), configure these GitHub Actions secrets:
- `CSC_LINK` (base64 `.p12` Developer ID Application certificate)
- `CSC_KEY_PASSWORD` (certificate password)
- `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` (for `notarytool` notarization)

## Local Private AI (Ollama)
To run Live Chat Journal, flashcards, and recaps 100% locally on your MacBook:
```bash
OLLAMA_ORIGINS="http://127.0.0.1:4173" ollama serve
```
Then open **Settings → AI & Voice**, switch Provider to **Ollama**, and verify `http://127.0.0.1:11434` and your model name (e.g. `llama3.2`).

## Keyboard Shortcuts
- `⌘K` / `Ctrl+K` — Command Palette (jump to any view, deck, class, book, lab, or action)
- `⌘⇧F` / `Ctrl+Shift+F` — Quick Capture (Matrix Task, Flashcard, or Journal Note)
- `Space` — Flip flashcard / speak Word Drill word
- `1`–`4` — Rate Again / Hard / Good / Easy
- `←` / `→`, `F`, `Esc` — Reader navigation, full screen, and panel close

> **Tip:** Moving data between the browser and the app? Use **Settings → Sync & Backup → Download JSON / `.sfenc` → Restore File** (supports both plain JSON and SHA-256 desktop backup envelopes), or paste a Google Drive folder link and connect Drive. The Node server also syncs through `/sf-cloud` with no Apps Script deployment.
