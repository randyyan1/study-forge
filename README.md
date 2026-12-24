# StudyForge v9 — Modular App Build (Desktop 9.0.0)

An offline-first, connected study, reading, journaling, and decision matrix workspace built to run **primarily as an app** (MacBook standalone PWA / Electron `.dmg` / iPad Home Screen) while remaining **fully accessible in any browser**.

## File Structure

- `index.html` — App shell, top bar (`⌘K` quick jump), drawer, manifest/icon links, and script load order.
- `manifest.webmanifest`, `sw.js`, `icons/` (`icon.svg`, `icon-192.png`, `icon-512.png`) — Installable PWA metadata, offline-first app-shell + CDN pre-warm Service Worker, and vector/PNG icons.
- `styles/theme.css` — High-contrast light/dark theme tokens, simplistic Home Hub, Decision Matrix board, Command Palette, Tabbed Settings, responsive mobile layout.
- `styles/reader.css` — Full-screen reader mode, overlays, and matrix/clinical panel styles.
- `js/27-app-catalog.js` — Shared rules, skills, commands, and shortcuts. Loaded first so later modules can read the same set.
- `js/01a-core-ai.js` — Core utilities, compact `localStorage` + IndexedDB (`__sf_heavy`) persistence, theme, Gemini Cloud + local **Ollama** AI provider routing.
- `js/01b-tts-words-i18n.js` — Neural/browser TTS, AI HD Ear, PIN & AES-GCM crypto, unified Anki Word DB (with `SFBus`), EN/FR i18n, and silent milestones.
- `js/02-navigation-state.js` — Navigation structure, router (with hash deep-linking), view state, session modals, study/grade helpers, and live chat journal.
- `js/brain-matrix.js` — **Central nervous system**: `SFBus` cross-section event bus, `SFBrain` live signal engine, Exam Countdown Pacing Calculator, Burnout / Load Guard, Eisenhower Decision Matrix state, cross-section context banners, and Section I nightly synthesis.
- `js/03-wordhunt-eye-coach.js` — Word Hunt swipe + trie solver, Eye Training canvas, and Speak & Read coach.
- `js/04a-anatomy-data.js` — 3D anatomy, pathology, chemistry, and OSCE lab reference data.
- `js/04b-3d-labs-pdf.js` — Three.js 3D anatomy/chemistry engine, lab camera observer, and PDF.js reader.
- `js/05-views-journal-mind-read.js` — Input-preserving `render()` router and views for Journal, Mind, and Reading (with closed-loop Cards / OSCE Lab actions).
- `js/06a-views-study-tracking.js` — Views for Study (collapsible hierarchy filter, exam pacing banners) and Tracking.
- `js/06b-views-plan-settings.js` — Weighted GPA view (`renderPlan`) and 4-tab Settings (`General & App`, `AI & Voice`, `Sync & Backup`, `Brain`).
- `js/07-home-hub.js` — Simplistic `Today` Home Hub, full `Decision Matrix` board, and `Calendar` Agenda view.
- `js/08a-events.js` — Declarative `ACTIONS` map delegation, closed-loop Reading → Cards/Lab generator, full `SFBus` mutator wiring, pointer/keyboard handlers.
- `js/08b-sync-boot.js` — `SFHub` Cloud Sync, Electron weekly auto-backup bridge, PWA install / SW registration, IndexedDB hydration, and boot.
- `js/09-palette-shortcuts.js` — `⌘K` / `Ctrl+K` Command Palette, `⌘⇧F` / `Ctrl+Shift+F` Quick Capture modal, and flashcard/word-drill shortcuts (`Space`, `1–4`). Commands and skills in the palette come from `js/27-app-catalog.js`.
- `desktop/` — Hardened OS launchers (`Start-StudyForge-Mac.command`, `Start-StudyForge-Windows.ps1` loopback-by-default with `-Lan` opt-in), Electron `9.0.0` wrapper (`package.json`, `main.js`, `preload.js`, `entitlements.mac.plist`, `README-MAC.md`), Apps Script Kill Switch (`apps-script-killswitch.gs`), IBKR VPS Relay (`ibkr-relay-template.mjs`), and Linux VPS scripts (`vps/`).

## Running Locally

Install [Node.js 22+](https://nodejs.org/) for tests and the local job-proxy server. Python 3 is enough for a static browser session.

```bash
# macOS / Linux
node desktop/sf-serve.mjs
# then open http://127.0.0.1:8766/index.html

# static fallback
python3 -m http.server 4173 --bind 127.0.0.1
```

```powershell
# Windows
node desktop/sf-serve.mjs
python -m http.server 4173 --bind 127.0.0.1
```

Tests, from the repo root:

```bash
node tests/verify-modules.mjs
node --test tests/studyforge.test.mjs
```

Journal Pal continuous training, separate from overnight Study Forge jobs:

```bash
node scripts/train-journal-pal.mjs
```

The GitHub workflow `Journal Pal continuous training` runs that job on a daily schedule and on demand. It trains only the journal companion ranker.

On macOS you can also double-click `desktop/Start-StudyForge-Mac.command` after `chmod +x desktop/Start-StudyForge-Mac.command`. See [desktop/README-MAC.md](desktop/README-MAC.md).
