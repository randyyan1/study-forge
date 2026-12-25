import fs from 'node:fs';

const idx = fs.readFileSync('index.html', 'utf8');
const sw = fs.readFileSync('sw.js', 'utf8');
const jsFiles = fs.readdirSync('js').filter((f) => f.endsWith('.js'));
const badMoj = new RegExp('\\u00c3|\\u00e2\\u20ac|\\u00e2\\u2020|\\u00f0\\u0178');
for (const f of jsFiles) {
  if (!idx.includes('js/' + f)) throw new Error('Unloaded in index.html: ' + f);
  if (!sw.includes('js/' + f)) throw new Error('Uncached in sw.js: ' + f);
  const buf = fs.readFileSync('js/' + f);
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) throw new Error('UTF-8 BOM in: ' + f);
  const txt = buf.toString('utf8');
  if (badMoj.test(txt)) throw new Error('Mojibake detected in: ' + f);
}
if (idx.includes('code-txt') || sw.includes('code-txt')) {
  throw new Error('code-txt must stay isolated from index.html and sw.js');
}
JSON.parse(fs.readFileSync('manifest.webmanifest', 'utf8'));
const pkg = JSON.parse(fs.readFileSync('desktop/package.json', 'utf8'));
const filter = pkg.build.files.find((x) => x && Array.isArray(x.filter)).filter;
if (!filter.includes('models/**/*')) throw new Error('desktop/package.json missing models/**/*');
if (!filter.includes('data/**/*')) throw new Error('desktop/package.json missing data/**/*');
if (!pkg.build.files.includes('preload.js')) throw new Error('desktop/package.json missing preload.js');
if (!pkg.build.files.includes('entitlements.mac.plist')) throw new Error('desktop/package.json missing entitlements.mac.plist');
if (!fs.existsSync('desktop/entitlements.mac.plist')) throw new Error('Missing desktop/entitlements.mac.plist');
const mainJs = fs.readFileSync('desktop/main.js', 'utf8');
if (mainJs.includes('unsafe-eval')) throw new Error('DESKTOP_CSP must not contain unsafe-eval');
if (mainJs.includes('/__desktop/backup')) throw new Error('Remove legacy loopback HTTP backup endpoint');
const winPs1 = fs.readFileSync('desktop/Start-StudyForge-Windows.ps1', 'utf8');
if (winPs1.includes('Access-Control-Allow-Origin: *')) throw new Error('Start-StudyForge-Windows.ps1 must not emit wildcard CORS');
const glbs = fs.readdirSync('models/real').filter((f) => f.endsWith('.glb'));
if (glbs.length < 5) throw new Error('Expected the 5 lab and spacecraft models in models/real');
for (const g of glbs) {
  const hdr = fs.readFileSync('models/real/' + g).subarray(0, 4).toString('ascii');
  if (hdr !== 'glTF') throw new Error('Invalid GLB magic in: ' + g);
}
const body = JSON.parse(fs.readFileSync('models/body/manifest.json', 'utf8'));
for (const c of Object.keys(body.chunks)) {
  if (!fs.existsSync(`models/body/${c}.bin`)) throw new Error('Missing body mesh: ' + c);
}
console.log('CI Audit Passed:', jsFiles.length, 'JS files,', glbs.length, 'GLB models,', Object.keys(body.chunks).length, 'body meshes.');
