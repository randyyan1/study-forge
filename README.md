# StudyForge v9 — Modular App Build (Desktop 9.0.0)

An offline-first, connected study, reading, and journaling workspace built to run **primarily as an app** (MacBook standalone PWA / Electron `.dmg` / iPad Home Screen) while remaining **fully accessible in any browser**.

## File Structure

- `index.html` — App shell, top bar (`⌘K` quick jump), drawer, manifest/icon links, and script load order.
- `manifest.webmanifest`, `sw.js`, `icons/` (`icon.svg`, `icon-192.png`, `icon-512.png`) — Installable PWA metadata, offline-first app-shell + CDN pre-warm Service Worker, and vector/PNG icons.
- `styles/theme.css` — High-contrast light/dark theme tokens, simplistic Home Hub, Command Palette, Tabbed Settings, responsive mobile layout.
- `styles/reader.css` — Full-screen reader mode, overlays, and matrix/clinical panel styles.
- `js/27-app-catalog.js` — Internal rules, skills, commands, and shortcuts. Loaded first so later modules can read the same set. The lists are not shown in the app.
- `js/01a-core-ai.js` — Core utilities, compact `localStorage` + IndexedDB (`__sf_heavy`) persistence, theme, Gemini Cloud + local **Ollama** AI provider routing.
- `js/01b-tts-words-i18n.js` — Neural/browser TTS, AI HD Ear, PIN & AES-GCM crypto, unified Anki Word DB (with `SFBus`), EN/FR i18n, and silent milestones.
- `js/02-navigation-state.js` — Navigation structure, router (with hash deep-linking), view state, session modals, study/grade helpers, and live chat journal.
- `js/brain-matrix.js` — **Central nervous system**: `SFBus` cross-section event bus, `SFBrain` live signal engine, Exam Countdown Pacing Calculator, Burnout / Load Guard, Eisenhower Decision Matrix state, cross-section context banners, and Section I nightly synthesis.
- `js/35-answer-feedback.js` — Asks now and then if an answer was good, offers two formats to pick from, and turns each rating into better answers everywhere.
- `js/35-shared-sync.js` — Keeps one encrypted copy of the study data in the person's own private GitHub repository, so every device shares cards, notes, imported files and journal. Item by item: an edit beats an untouched copy, deletions stick, and the latest review of a card wins.
- `js/34-discover.js` — Finds what is worth showing in anything dated the app stores, and lets an AI invent changes that are checked against the record.
- `js/33-shift.js` — Lets what the app remembers (birthdays, old entries, beaten cards, words that stuck) take over spots on Home, and learns which changes land.
- `js/32-remember.js` — Clarify pop-up check-ins on goals, and questions about journal entries at least two months old. Skips tender or crisis entries.
- `js/31-decision-learner.js` — Learns from every event, click and screen change. Predicts the next activity and how it will go, checks each prediction, and feeds the Decision Matrix as far as its record allows.
- `js/03-wordhunt-eye-coach.js` — Word Hunt swipe + trie solver, Eye Training canvas, and Speak & Read coach.
- `js/04a-anatomy-data.js` — Structure notes, chemistry, physics and engineering texts, and OSCE lab reference data.
- `js/04b-3d-labs-pdf.js` — Chooses which 3D stage is on the page, lab camera observer, and PDF.js reader.
- `js/40-body-atlas.js` — The layered human body: loads the scanned parts in `models/body/`, draws skin, muscle, bone and organs, peels, slices and pulls parts away.
- `js/41-body-scenes.js`, `js/42-body-scenes-more.js` — Close-up tissue and cell scenes (vessel, air sacs, nephron, synapse, bone and more).
- `js/43-mechanisms.js` — Finds a condition by name, everyday name or misspelling, and plays its mechanism. The words live in `models/body/mechanisms.txt`, each with its medical source.
- `js/44-body-view.js` — The body page and its full-screen view: search, steps, layer tools.
- `js/45-real-stage.js` to `js/48-real-engineering.js` — Chemistry, physics and engineering shown as real objects, with the physics solved live.
- `js/05-views-journal-mind-read.js` — Input-preserving `render()` router and views for Journal, Mind, and Reading (with closed-loop Cards / OSCE Lab actions).
- `js/06a-views-study-tracking.js` — Views for Study (collapsible hierarchy filter, exam pacing banners) and Tracking.
- `js/06b-views-plan-settings.js` — Weighted GPA view (`renderPlan`) and 4-tab Settings (`General & App`, `AI & Voice`, `Sync & Backup`, `Brain`).
- `js/07-home-hub.js` — Simplistic `Today` Home Hub and `Calendar` Agenda view. Decision Matrix scoring stays in the background.
- `js/08a-events.js` — Declarative `ACTIONS` map delegation, closed-loop Reading → Cards/Lab generator, full `SFBus` mutator wiring, pointer/keyboard handlers.
- `js/08b-sync-boot.js` — `SFHub` Cloud Sync, Electron weekly auto-backup bridge, PWA install / SW registration, IndexedDB hydration, and boot.
- `js/28-drive-cloud.js` — Drive folder sync, overnight brief handoff, and remote kill-switch polling. No Apps Script deployment.
- `js/29-game-link.js` — Optional link to the Unity Spark GM game. Shares matrix weights and study rates, reads back decision timing. Uses `desktop/sf-game-link.mjs` (`/sf-game`, this computer only).
- `js/36-game-cloud.js` — The same game link through a private GitHub repository, for when the two apps are on different devices. Refuses public repositories. The game has the same code in `src/bridge/githubLink.js`.
- `js/29-study-topics.js` — One recency-weighted topic list from reviewed cards, reading, imports and journal entries, used by job matching and literature.
- `js/30-literature-picks.js` — Open-access paper picks from Europe PMC for the current study topics. Only topic words are sent.
- `scripts/collect-jobs.mjs` — Runs daily in GitHub Actions and saves public Job Bank postings for a fixed list of cities to the `job-data` branch. The installed web app reads that file and filters it on the device.
- `js/09-palette-shortcuts.js` — `⌘K` / `Ctrl+K` Command Palette, `⌘⇧F` / `Ctrl+Shift+F` Quick card, and flashcard/word-drill shortcuts (`Space`, `1–4`).
- `desktop/` — Hardened OS launchers (`Start-StudyForge-Mac.command`, `Start-StudyForge-Windows.ps1` loopback-by-default with `-Lan` opt-in), Electron `9.0.0` wrapper (`package.json`, `main.js`, `preload.js`, `entitlements.mac.plist`, `README-MAC.md`), local cloud handler (`sf-cloud.mjs`, `sf-serve.mjs`), IBKR VPS Relay (`ibkr-relay-template.mjs`), and Linux VPS scripts (`vps/`).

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

## Pre-push gate

Git does not enable repository hooks automatically. After clone, run this once from the repo root:

```bash
git config core.hooksPath .githooks
```

On macOS or Linux, also make the hook executable if needed:

```bash
chmod +x .githooks/pre-push
```

After that, every `git push` checks each commit being pushed, not uncommitted working-tree files, with the same checks as StudyForge CI Quality Gate. The push proceeds only if they pass:

1. `node --check` on `js/*.js`, desktop modules, tests, and scripts
2. `node tests/verify-modules.mjs`
3. `SF_TEST_IMPORT=1 node --test tests/studyforge.test.mjs`
4. `node scripts/ci-audit.mjs` (the CI file check)

If any check fails, the hook exits non-zero and Git cancels the push. To run the same checks against the current working tree without pushing:

```bash
node scripts/pre-push-gate.mjs
```

Skip the hook for one push only when you intend to, with `git push --no-verify`.

Journal Pal continuous training, separate from overnight Study Forge jobs:

```bash
node scripts/train-journal-pal.mjs
```

The GitHub workflow `Journal Pal continuous training` runs that job on a daily schedule and on demand. It trains only the journal companion ranker.

Cloud sync uses a Google Drive folder link, or the local server at `/sf-cloud`. Daily study works with no Google link. Drive write needs these names when you use Drive from GitHub Actions or the VPS (do not commit values): `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, and `GOOGLE_DRIVE_FOLDER_ID` or a saved Drive folder link. Overnight brief also needs `GEMINI_API_KEY`. Optional kill-switch keys: `SF_TOKEN`, `SF_PANIC_KEY`, `SF_UNFREEZE_KEY`. The optional IBKR poll uses `KILL_SWITCH_STATUS_URL` and fails closed if that URL is set and the poll fails.

On macOS you can also double-click `desktop/Start-StudyForge-Mac.command` after `chmod +x desktop/Start-StudyForge-Mac.command`. See [desktop/README-MAC.md](desktop/README-MAC.md).

## 3D credits

- Body: BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. Simplified and repacked for this app. Lungs, face muscles, thyroid, peripheral nerves and lymph nodes are modelled here and say so when tapped.
- Female organs: HuBMAP Human Reference Atlas, CC BY 4.0.
- Space Shuttle Discovery and Apollo 11 command module: Smithsonian Institution, CC0.
- Studio light, sky, surfaces, lab glassware and cannon: Poly Haven, CC0.
- Mechanisms are written for this app. Each one names and links the StatPearls or MedlinePlus article it was checked against.
