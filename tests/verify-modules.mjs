import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const idx = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const jsDir = path.join(root, 'js');
const jsFiles = fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).sort();

// 1. Strict index.html <-> sw.js <-> js/*.js parity
const scriptMatches = [...idx.matchAll(/<script\s+src="(js\/[^"]+)"><\/script>/g)].map(m => m[1]);
const scriptSet = new Set(scriptMatches);
if (scriptSet.size !== scriptMatches.length) {
  throw new Error('Duplicate <script> tags found in index.html');
}
for (const f of jsFiles) {
  const rel = 'js/' + f;
  if (!scriptSet.has(rel)) throw new Error(`Unloaded JS module in index.html: ${rel}`);
  if (!sw.includes(`./${rel}`)) throw new Error(`Uncached JS module in sw.js APP_SHELL: ${rel}`);
}

// 2. Verify all required cross-file globals & SF* namespaces are defined
const combined = scriptMatches.map(rel => fs.readFileSync(path.join(root, rel), 'utf8')).join('\n');
const requiredSymbols = [
  { name: 'normState', re: /function\s+normState\s*\(/ },
  { name: 'render', re: /function\s+render\s*\(/ },
  { name: 'renderBg', re: /window\.renderBg\s*=/ },
  { name: 'sfPatch', re: /window\.sfPatch\s*=/ },
  { name: 'setRoute', re: /function\s+setRoute\s*\(/ },
  { name: 'rateCard', re: /function\s+rateCard\s*\(/ },
  { name: 'gradeReading', re: /function\s+gradeReading\s*\(/ },
  { name: 'normalizeTimeHHMM', re: /function\s+normalizeTimeHHMM\s*\(/ },
  { name: 'renderReading', re: /function\s+renderReading\s*\(/ },
  { name: 'renderStudyNotes', re: /function\s+renderStudyNotes\s*\(/ },
  { name: 'renderTestView', re: /function\s+renderTestView\s*\(/ },
  { name: 'renderLibraryView', re: /function\s+renderLibraryView\s*\(/ },
  { name: 'SFStorage', re: /window\.SFStorage\s*=/ },
  { name: 'SFInk', re: /window\.SFInk\s*=/ },
  { name: 'SFPicNotes', re: /window\.SFPicNotes\s*=/ },
  { name: 'SFNoteEngine', re: /window\.SFNoteEngine\s*=/ },
  { name: 'SFOcclusion', re: /window\.SFOcclusion\s*=/ },
  { name: 'SFProblems', re: /window\.SFProblems\s*=/ },
  { name: 'SFSecurity', re: /window\.SFSecurity\s*=/ },
  { name: 'SFAutoFund', re: /window\.SFAutoFund\s*=/ },
  { name: 'SFWorkload', re: /window\.SFWorkload\s*=/ },
  { name: 'SFNeuralNet', re: /window\.SFNeuralNet\s*=/ },
  { name: 'SFBehavior', re: /window\.SFBehavior\s*=/ },
  { name: 'SFCatalog', re: /window\.SFCatalog\s*=/ },
  { name: 'SFCloud', re: /window\.SFCloud\s*=/ }
];
for (const sym of requiredSymbols) {
  if (!sym.re.test(combined)) throw new Error(`Missing required symbol definition: ${sym.name}`);
}

// 3. Ensure critical view functions are defined exactly once (prevent silent shadowing)
const uniqueFns = ['renderReading', 'renderStudyNotes', 'renderTestView', 'renderLibraryView', 'renderStudy', 'renderSettings'];
for (const fn of uniqueFns) {
  const hits = combined.match(new RegExp(`function\\s+${fn}\\s*\\(`, 'g')) || [];
  if (hits.length !== 1) throw new Error(`Expected exactly 1 definition of function ${fn}, found ${hits.length}`);
}

// 4. Centralized CSP consistency across Caddyfile, main.js, and Start-StudyForge-Windows.ps1
const cspJson = JSON.parse(fs.readFileSync(path.join(root, 'desktop/csp-policy.json'), 'utf8'));
const canonicalCsp = String(cspJson.csp || '').trim();
if (!canonicalCsp || canonicalCsp.includes('unsafe-eval')) {
  throw new Error('desktop/csp-policy.json must be non-empty and free of unsafe-eval');
}
const caddy = fs.readFileSync(path.join(root, 'desktop/vps/Caddyfile'), 'utf8');
if (caddy.includes('unsafe-eval')) throw new Error('Caddyfile must not contain unsafe-eval');
if (!caddy.includes(canonicalCsp)) throw new Error('Caddyfile CSP drifted from desktop/csp-policy.json');

const mainJs = fs.readFileSync(path.join(root, 'desktop/main.js'), 'utf8');
if (!mainJs.includes('csp-policy.json') || !mainJs.includes(canonicalCsp)) {
  throw new Error('desktop/main.js must load and match desktop/csp-policy.json');
}
const winPs1 = fs.readFileSync(path.join(root, 'desktop/Start-StudyForge-Windows.ps1'), 'utf8');
if (!winPs1.includes('csp-policy.json')) {
  throw new Error('desktop/Start-StudyForge-Windows.ps1 must load desktop/csp-policy.json');
}
const macCmd = fs.readFileSync(path.join(root, 'desktop/Start-StudyForge-Mac.command'), 'utf8');
if (!macCmd.includes('csp-policy.json') || macCmd.includes('\r\n')) {
  throw new Error('desktop/Start-StudyForge-Mac.command must load csp-policy.json and use LF line endings');
}

// 5. Ensure VPS sync has no sudoers / sudo restart dependency and macOS entitlements split is intact
const updateSh = fs.readFileSync(path.join(root, 'desktop/vps/update-from-git.sh'), 'utf8');
if (/sudo\s+\/bin\/systemctl/.test(updateSh)) throw new Error('update-from-git.sh must not invoke sudo systemctl');
const macPlist = fs.readFileSync(path.join(root, 'desktop/entitlements.mac.plist'), 'utf8');
if (macPlist.includes('allow-unsigned-executable-memory') || macPlist.includes('allow-jit')) {
  throw new Error('Main macOS entitlements must not grant allow-jit or allow-unsigned-executable-memory');
}
if (!fs.existsSync(path.join(root, 'desktop/entitlements.mac.inherit.plist'))) {
  throw new Error('Missing desktop/entitlements.mac.inherit.plist');
}

// 6. Verify neural heavy buffers stay in IndexedDB (__sf_heavy), never localStorage, and NN reset button is removed
const coreAi = fs.readFileSync(path.join(root, 'js/01a-core-ai.js'), 'utf8');
if (!coreAi.includes('neuralHeavy') || !coreAi.includes('delete nn.replayBuffer') || !coreAi.includes('delete nn.validationSet') || !coreAi.includes('delete nn.anchorWeights')) {
  throw new Error('js/01a-core-ai.js must store neuralHeavy in __sf_heavy and strip replay/validation/anchor fields from compact localStorage');
}
if (!coreAi.includes('function exportBackupObject(') || !coreAi.includes('function restoreBackupObject(')) {
  throw new Error('js/01a-core-ai.js must define exportBackupObject and restoreBackupObject for lossless migration');
}
const nnMod = fs.readFileSync(path.join(root, 'js/20-personal-neural-net.js'), 'utf8');
const wlMod = fs.readFileSync(path.join(root, 'js/19-workload-optimizer.js'), 'utf8');
for (const reqToken of ['_prevX', 'validationSet', 'evaluateAgainstBaselines', 'acceptSuggestion']) {
  if (!nnMod.includes(reqToken)) throw new Error(`js/20-personal-neural-net.js missing required symbol: ${reqToken}`);
}
if (nnMod.includes('round4') || wlMod.includes('round4')) {
  throw new Error('Training state must not be rounded with round4 in js/20-personal-neural-net.js or js/19-workload-optimizer.js');
}
const settingsView = fs.readFileSync(path.join(root, 'js/06b-views-plan-settings.js'), 'utf8');
for (const forbidden of ['data-a="nnreset"', 'data-a="nnepoch"', 'data-a="nnconsolidate"', 'data-a="nntog"', 'data-a="nnsavecfg"', 'data-a="gmsave"']) {
  if (settingsView.includes(forbidden)) {
    throw new Error(`Manual training control must not appear in Settings -> Training: ${forbidden}`);
  }
}
if (!settingsView.includes('data-a="dljsonl"')) {
  throw new Error('Settings -> Developer -> Stats must expose Export JSONL button (data-a="dljsonl")');
}
if (!settingsView.includes("['developer','Developer']")) {
  throw new Error('Settings must expose the Developer section');
}
if (settingsView.includes('sfDecisionMatrixOverviewHTML')) {
  throw new Error('Decision Matrix board must not be displayed in Settings');
}
const navSrc = fs.readFileSync(path.join(root, 'js/02-navigation-state.js'), 'utf8');
if (navSrc.includes("['matrix','matrix']")) {
  throw new Error('Standalone Decision Matrix page must not be exposed in NAV');
}
const hubSrc = fs.readFileSync(path.join(root, 'js/07-home-hub.js'), 'utf8');
if (hubSrc.includes('data-s="matrix"')) {
  throw new Error('Decision Matrix must not appear as a Home tab');
}
const indexSrc = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (indexSrc.includes('navBackBtn') || indexSrc.includes('topbar-back')) {
  throw new Error('The header Back button must stay hidden');
}

// 7. Verify Decision Matrix / Search closed-loop contract, JSONL exporter, and t3.ren guard
const researchSrc = fs.readFileSync(path.join(root, 'js/11-research-engine.js'), 'utf8');
if (!researchSrc.includes('expandDecisionQuery') || !researchSrc.includes('runDecisionSearch')) {
  throw new Error('js/11-research-engine.js must expose expandDecisionQuery and runDecisionSearch');
}
const behSrc = fs.readFileSync(path.join(root, 'js/21-behavior-telemetry.js'), 'utf8');
for (const field of ['matrix_context', 'search_context', 'outcome_delta', 'exportTrainingJSONL']) {
  if (!behSrc.includes(field)) throw new Error(`js/21-behavior-telemetry.js missing contract field: ${field}`);
}
const viewRouterSrc = fs.readFileSync(path.join(root, 'js/05-views-journal-mind-read.js'), 'utf8');
if (!viewRouterSrc.includes('t3&&t3.ren') || viewRouterSrc.includes('t3&&t3.r)')) {
  throw new Error('js/05-views-journal-mind-read.js must guard 3D live canvas with t3&&t3.ren');
}

// 8. Apps Script deployment path must stay out of the live app
const liveJs = jsFiles.map(f => fs.readFileSync(path.join(jsDir, f), 'utf8')).join('\n');
if (/script\.google\.com\/macros/.test(liveJs) || /macros\/s\/.+\/exec/.test(liveJs)) {
  throw new Error('Live JS must not call a script.google.com /exec deployment');
}
const settingsSrc = fs.readFileSync(path.join(root, 'js/06b-views-plan-settings.js'), 'utf8');
if (/script\.google\.com/.test(settingsSrc) || /\/exec/.test(settingsSrc)) {
  throw new Error('Settings must not ask for a script.google.com /exec link');
}
if (canonicalCsp.includes('script.google.com') || canonicalCsp.includes('script.googleusercontent.com')) {
  throw new Error('CSP must not allow Apps Script hosts');
}
if (!canonicalCsp.includes('https://www.googleapis.com')) {
  throw new Error('CSP must allow Google Drive API hosts');
}
const ttsSrc = fs.readFileSync(path.join(root, 'js/01b-tts-words-i18n.js'), 'utf8');
if (/b64=u=>btoa\(String\.fromCharCode\(\.\.\.u\)\)/.test(ttsSrc)) {
  throw new Error('encryptBackup must encode large ciphertexts without spreading the byte array');
}

// Every file the service worker precaches must be in the GitHub Pages artifact.
// One missing file fails cache.addAll, and with it offline use and app updates.
const pagesYml = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8');
const shellBlock = sw.slice(sw.indexOf('APP_SHELL = ['), sw.indexOf('];', sw.indexOf('APP_SHELL = [')));
for (const [, rel] of shellBlock.matchAll(/'\.\/([^']+)'/g)) {
  if (!fs.existsSync(path.join(root, rel))) throw new Error(`APP_SHELL file does not exist: ${rel}`);
  const top = rel.includes('/') ? rel.split('/')[0] : rel;
  if (!new RegExp(`\\bcp [^\\n]*(?<![\\w.-])${top.replace(/\./g, '\\.')}(?![\\w.-])`).test(pagesYml)) throw new Error(`APP_SHELL file missing from pages.yml: ${rel}`);
}

console.log(`Module & Security Verification Passed: ${jsFiles.length} JS modules, ${requiredSymbols.length} contracts, CSP synced.`);
