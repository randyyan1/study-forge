# StudyForge v8 — MacBook App Setup

StudyForge stays **100% browser-accessible**, while running primarily as a standalone app on your MacBook so **Camera, Microphone, Web Crypto (PIN & `.sfenc` encryption), and offline Service Worker caching** all work without `file://` restrictions.

## Option 1 — Fastest: Safari "Add to Dock" (macOS Sonoma+)
1. Run `python3 -m http.server 4173 --bind 127.0.0.1` in the `studyforge-v8-modular` folder (or host on your private GitHub Pages/HTTPS URL).
2. Open it in **Safari**.
3. Click **File → Add to Dock…** and name it **StudyForge**.
4. You now have a real Dock icon (`icons/icon-192.png` / `icon-512.png`) and standalone app window.

*(Same works in Chrome/Edge via the **Install StudyForge** button inside the app or the address-bar install icon.)*

## Option 2 — Zero-Install Desktop Launcher (`.command`)
1. On your MacBook, open Terminal once and run:
   ```bash
   chmod +x desktop/Start-StudyForge-Mac.command
   ```
2. Double-click `desktop/Start-StudyForge-Mac.command` anytime.
3. It starts the local server on `127.0.0.1:4173` (preserving your `localStorage` & `IndexedDB`) and opens StudyForge in a clean, chromeless app window.

## Option 3 — Native macOS `.app` / `.dmg` (Electron)
If you want a standalone `.dmg` you can drag into `/Applications` (with **no manual server**):
```bash
cd desktop
npm install
npm run dist:mac
```
The built app lands in `desktop/dist/` using `desktop/icon.icns`. Inside Electron, `main.js` automatically provides:
- Internal `127.0.0.1:4173` server so storage stays consistent and all browser APIs (Mic, Camera, Crypto, Service Worker) work natively.
- Standard macOS app menu (`StudyForge`, `Edit`, `Go`, `View`, `Window`).
- Window size & position persistence across launches.
- Global Quick-Capture shortcut (`⌘⇧F` / `Ctrl+Shift+F`) from anywhere on your Mac.
- Automatic weekly JSON backups saved to `~/Documents/StudyForge Backups/` (plus manual `⌘⇧B`).

## Local Private AI (Ollama)
To run Live Chat Journal, flashcards, and recaps 100% locally on your MacBook:
```bash
OLLAMA_ORIGINS="*" ollama serve
```
Then open **Settings → AI & Voice**, switch Provider to **Ollama**, and verify `http://127.0.0.1:11434` and your model name (e.g. `llama3.2`).

## Keyboard Shortcuts
- `⌘K` / `Ctrl+K` — Command Palette (jump to any view, deck, course, book, lab, or action)
- `⌘⇧F` / `Ctrl+Shift+F` — Quick Capture (Matrix Task, Flashcard, or Journal Note)
- `Space` — Flip flashcard / speak Word Drill word
- `1`–`4` — Rate Again / Hard / Good / Easy
- `←` / `→`, `F`, `Esc` — Reader navigation, full screen, and panel close

> **Tip:** Moving data between the browser and the app? Use **Settings → Sync & Backup → Download JSON / `.sfenc` → Restore File**, or connect your personal Google Drive Cloud Sync.
