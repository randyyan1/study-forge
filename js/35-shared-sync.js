// ==================== SHARED DATA: ONE COPY ON EVERY DEVICE ====================
// Each device keeps an encrypted copy of the study data in the person's own private GitHub repository.
// One device creates a code; pasting it on another device joins the same data. Encryption happens here,
// so the repository only ever holds sealed files.
window.SFShared = (() => {
  const KEY = 'sf-shared', BASE_KEY = '__sf_shared_base', PREFIX = 'SF1-';
  const STATE = 'state.sfenc', FILES = 'files';
  const FILE_CAP = 12 * 1024 * 1024, FILES_PER_SYNC = 6;
  const PUT_GAP = 10 * 60 * 1000;
  const LISTS = [['', ['cards', 'studyUnits', 'words', 'books', 'docs', 'lib', 'labs', 'sessions', 'models3d']],
    ['plan', ['events', 'goals', 'courses', 'transcripts']],
    ['mind', ['journal', 'wins', 'echoes', 'milestones', 'reminders', 'photos']]];
  let base = null, lastPut = 0;
  const settled = new Set();

  function config() {
    try {
      const c = JSON.parse(localStorage.getItem(KEY) || 'null');
      return c && c.r && c.k && c.p ? c : null;
    } catch (_) { return null; }
  }
  const on = () => !!config();

  // ---- Pairing code ----
  const toB64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const fromB64 = s => Uint8Array.from(atob(String(s).replace(/\s/g, '')), c => c.charCodeAt(0));
  function code() {
    const c = config();
    return c ? PREFIX + btoa(JSON.stringify([c.r, c.k, c.p])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '';
  }
  function readCode(text) {
    const s = String(text || '').replace(/\s/g, '');
    if (!s.startsWith(PREFIX)) return null;
    try {
      const a = JSON.parse(atob(s.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')));
      return Array.isArray(a) && a.length === 3 && a.every(x => typeof x === 'string' && x) ? { r: a[0], k: a[1], p: a[2] } : null;
    } catch (_) { return null; }
  }

  // ---- GitHub ----
  async function api(path, opts, cfg) {
    const c = cfg || config();
    const o = opts || {};
    const r = await fetch('https://api.github.com' + path, Object.assign({ cache: 'no-store' }, o, {
      headers: Object.assign({ Authorization: 'Bearer ' + c.k, Accept: 'application/vnd.github+json' }, o.headers || {})
    }));
    if (r.status === 401) throw new Error('The access key is not valid any more');
    return r;
  }
  const repoPath = c => '/repos/' + c.r.split('/').map(encodeURIComponent).join('/');
  async function list(dir) {
    const r = await api(`${repoPath(config())}/contents${dir ? '/' + dir : ''}`);
    if (r.status === 404) return [];
    if (!r.ok) throw new Error('GitHub answered ' + r.status);
    const j = await r.json();
    return Array.isArray(j) ? j : [];
  }
  async function readBlob(sha) {
    const r = await api(`${repoPath(config())}/git/blobs/${sha}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
    if (!r.ok) throw new Error('GitHub answered ' + r.status);
    return r.text();
  }
  async function writeFile(name, text, sha) {
    const body = { message: 'Update study data', content: toB64(new TextEncoder().encode(text)) };
    if (sha) body.sha = sha;
    const r = await api(`${repoPath(config())}/contents/${name}`, { method: 'PUT', body: JSON.stringify(body) });
    // Another device saved first. Its copy is merged on the next round instead of being overwritten.
    if (r.status === 409 || r.status === 422) throw new Error('Another device just synced, trying again soon');
    if (!r.ok) throw new Error('GitHub answered ' + r.status);
    const j = await r.json();
    return (j.content && j.content.sha) || '';
  }

  // Sealed text does not compress, so it is squeezed before it is sealed.
  async function pack(text) {
    if (typeof CompressionStream === 'undefined') return 'T' + text;
    const s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
    return 'Z' + toB64(new Uint8Array(await new Response(s).arrayBuffer()));
  }
  async function unpack(text) {
    if (text[0] !== 'Z') return text.slice(1);
    const s = new Blob([fromB64(text.slice(1))]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(s).text();
  }
  const seal = async text => encryptBackup(await pack(text), config().p);
  async function open(raw) {
    let t;
    try { t = await decryptBackup(raw, config().p); } catch (_) { throw new Error('This code does not open the saved data'); }
    return unpack(t);
  }

  async function connect(cfg) {
    const c = { r: String(cfg.r || '').trim().replace(/^https:\/\/github\.com\//i, '').replace(/\.git$|\/+$/g, ''), k: String(cfg.k || '').trim(), p: cfg.p };
    if (!/^[\w.-]+\/[\w.-]+$/.test(c.r)) throw new Error('Type the repository as owner/name');
    if (!c.k) throw new Error('Paste the access key');
    const r = await api(repoPath(c), {}, c);
    if (r.status === 404 || r.status === 403) throw new Error('The access key cannot open that repository');
    if (!r.ok) throw new Error('GitHub answered ' + r.status);
    const j = await r.json();
    if (!j.private) throw new Error('That repository is public. Use a private one.');
    if (!c.p) c.p = toB64(crypto.getRandomValues(new Uint8Array(24)));
    localStorage.setItem(KEY, JSON.stringify(c));
    base = null; lastPut = 0; settled.clear();
    await tput(BASE_KEY, null);
    return true;
  }
  async function leave() {
    localStorage.removeItem(KEY);
    base = null; settled.clear();
    await tput(BASE_KEY, null);
  }

  // ---- Merge ----
  const keyOf = i => (i && i.id != null) ? String(i.id) : JSON.stringify(i);
  function hash(i) {
    const s = JSON.stringify(i);
    let h = 5381;
    for (let n = 0; n < s.length; n++) h = ((h * 33) ^ s.charCodeAt(n)) >>> 0;
    return h.toString(36) + '.' + s.length;
  }
  const part = (st, group) => group ? (st[group] || {}) : st;
  function fingerprint(st) {
    const out = {};
    LISTS.forEach(([group, names]) => names.forEach(n => {
      const m = out[group + '.' + n] = {};
      (part(st, group)[n] || []).forEach(i => { m[keyOf(i)] = hash(i); });
    }));
    return out;
  }
  const activity = (name, i) => {
    if (name === 'cards') return Math.max(i.reps > 0 && i.int > 0 ? (i.due || 0) - i.int * 864e5 : 0, i.lapses > 0 && !i.reps ? (i.due || 0) - 6e5 : 0);
    if (name === 'books') return +i.page || 0;
    if (name === 'lib') return +i.openedAt || 0;
    if (name === 'words') return +i.lastSeen || 0;
    return 0;
  };
  /**
   * Three-way merge of one list. `was` is what this device last synced (id to hash), or null on first use.
   * An edit beats an untouched copy, a delete sticks unless the other side edited, and when both sides
   * edited the more recent activity wins.
   */
  function mergeList(name, mine, theirs, was, mineNewer) {
    const a = new Map((mine || []).map(i => [keyOf(i), i])), b = new Map((theirs || []).map(i => [keyOf(i), i]));
    const out = [];
    const pick = (x, y) => {
      const ax = activity(name, x), ay = activity(name, y);
      const win = ax !== ay ? (ax > ay ? x : y) : (mineNewer ? x : y);
      if (name !== 'lib') return win;
      const seen = new Set(), hl = [...(x.hl || []), ...(y.hl || [])].filter(h => { const k = JSON.stringify(h); if (seen.has(k)) return false; seen.add(k); return true; });
      return Object.assign({}, win, { hl });
    };
    a.forEach((x, id) => {
      const y = b.get(id), old = was && was[id];
      if (y) {
        const hx = hash(x), hy = hash(y);
        if (hx === hy || (old && hy === old)) out.push(x);
        else if (old && hx === old) out.push(y);
        else out.push(pick(x, y));
      } else if (!old || hash(x) !== old) out.push(x);
    });
    b.forEach((y, id) => {
      if (a.has(id)) return;
      const old = was && was[id];
      if (!old || hash(y) !== old) out.push(y);
    });
    return out;
  }
  function mergeInto(merged, mine, theirs, was) {
    const mineNewer = (+mine.t || 0) >= (+theirs.t || 0);
    LISTS.forEach(([group, names]) => names.forEach(n => {
      if (!Array.isArray(part(mine, group)[n]) && !Array.isArray(part(theirs, group)[n])) return;
      if (group) merged[group] = merged[group] || {};
      part(merged, group)[n] = mergeList(n, part(mine, group)[n], part(theirs, group)[n], was && was[group + '.' + n], mineNewer);
    }));
    return merged;
  }
  async function loadBase() {
    if (!base) base = (await tget(BASE_KEY)) || null;
    return base;
  }

  // ---- Imported files and photos, which live outside the main state ----
  async function localFile(id, photo) {
    if (photo) { const p = await tget('photo_' + id); return p ? { photo: p } : null; }
    const pages = await SFStorage.tgetPages(id);
    if (!Array.isArray(pages) || !pages.length) return null;
    const out = { pages }, raw = await tget(id + '_raw'), imgs = await tget(id + '_imgs');
    if (raw && raw.byteLength && raw.byteLength < FILE_CAP) out.raw = toB64(new Uint8Array(raw));
    if (Array.isArray(imgs) && JSON.stringify(imgs).length < FILE_CAP) out.imgs = imgs;
    return out;
  }
  async function saveFile(id, photo, f) {
    if (photo) return tput('photo_' + id, f.photo);
    if (f.raw) await tput(id + '_raw', fromB64(f.raw).buffer);
    if (f.imgs) await tput(id + '_imgs', f.imgs);
    await SFStorage.tputPages(id, f.pages);
  }
  /** Sends files the repository lacks and fetches files this device lacks. Returns how many remain. */
  async function syncFiles() {
    if (!on() || !(window.SFStorage && SFStorage.tgetPages)) return 0;
    const all = [...(S.lib || []).filter(d => d && d.id && !d.literature).map(d => ({ id: String(d.id), photo: false })),
      ...((S.mind && S.mind.photos) || []).filter(p => p && p.id).map(p => ({ id: String(p.id), photo: true }))];
    // Reading a big PDF back from storage is slow, so a file seen on both sides is not looked at again.
    const want = all.filter(w => !settled.has(w.photo + w.id));
    if (!want.length) return 0;
    const remote = new Map((await list(FILES)).map(f => [f.name, f.sha]));
    let done = 0, left = 0;
    for (const w of want) {
      const name = (w.photo ? 'photo-' : 'doc-') + encodeURIComponent(w.id) + '.sfenc';
      const mine = await localFile(w.id, w.photo), sha = remote.get(name);
      if (mine && sha) settled.add(w.photo + w.id);
      if (!!mine === !!sha) continue;
      if (done >= FILES_PER_SYNC) { left++; continue; }
      if (mine) await writeFile(FILES + '/' + encodeURIComponent(name), await seal(JSON.stringify(mine)));
      else await saveFile(w.id, w.photo, JSON.parse(await open(await readBlob(sha))));
      settled.add(w.photo + w.id);
      done++;
    }
    return left;
  }

  // ---- One round ----
  const count = h => Object.values(h).reduce((n, m) => n + Object.keys(m).length, 0);
  /**
   * Reads the shared copy, merges it, and saves the result when this device has something new.
   * `mergeState(theirs, was)` must update S before it returns, so no edit can slip in between.
   */
  async function round({ mergeState, exportState, force }) {
    let was = await loadBase();
    const entry = (await list('')).find(f => f.name === STATE);
    const sha = entry ? entry.sha : '';
    const theirs = entry && !(was && was.sha === sha) ? JSON.parse(await open(await readBlob(sha))) : null;
    // A device that suddenly lost most of its data must not pass that on as deletions.
    if (was && count(was.h) > 20 && count(fingerprint(S)) < count(was.h) / 5) {
      base = null;
      await tput(BASE_KEY, null);
      throw new Error('This device lost data, so it will reload the shared copy');
    }
    const dirty = !was || (+S.t || 0) !== was.t;
    if (theirs) {
      // A device joining for the first time takes the shared settings over its own fresh ones.
      if (!was) S.t = Math.min(+S.t || 0, (+theirs.t || 0) - 1);
      mergeState(theirs, was && was.h);
    }
    const next = { t: +S.t || 0, sha, h: fingerprint(S) };
    if (dirty && (force || theirs || !was || Date.now() - lastPut > PUT_GAP)) {
      next.sha = await writeFile(STATE, await seal(JSON.stringify(exportState())), sha);
      lastPut = Date.now();
    } else if (!theirs) return { changed: false, waiting: dirty };
    base = next;
    await tput(BASE_KEY, base);
    return { changed: !!theirs, waiting: (+S.t || 0) !== next.t };
  }

  function cardHTML() {
    const fr = S.uiLang === 'fr', L = (en, f) => fr ? f : en;
    if (on()) return `<div class="c"><h2>${L('Shared data', 'Données partagées')}</h2>
      <div class="m">${L('This device shares its data through', 'Cet appareil partage ses données par')} ${esc(config().r)}.</div>
      <div class="m" style="margin-top:4px">${esc((window.SFHub && SFHub.status && SFHub.status()) || '')}</div>
      <div class="sf-actions" style="margin-top:8px"><button class="b sm pri" data-a="sharednow">${L('Sync now', 'Synchroniser')}</button><button class="b sm" data-a="sharedcopy">${L('Copy code for another device', 'Copier le code pour un autre appareil')}</button><button class="b sm" data-a="sharedleave">${L('Stop on this device', 'Arrêter sur cet appareil')}</button></div>
      <div class="m" style="margin-top:6px">${L('The code opens your data, so paste it only on your own devices.', 'Ce code ouvre vos données : collez-le seulement sur vos appareils.')}</div></div>`;
    return `<div class="c"><h2>${L('Shared data', 'Données partagées')}</h2>
      <div class="m">${L('Use the same cards, notes and journal on every device.', 'Utilisez les mêmes cartes, notes et journal sur chaque appareil.')}</div>
      <label class="m"><b>${L('Code from another device', 'Code d’un autre appareil')}</b><input id="shCode" type="password" autocomplete="off" placeholder="SF1-…"></label>
      <button class="b sm pri" data-a="sharedjoin">${L('Join', 'Rejoindre')}</button>
      <details style="margin-top:10px"><summary class="m">${L('First device: start sharing', 'Premier appareil : commencer le partage')}</summary>
        <label class="m"><b>${L('Private GitHub repository', 'Dépôt GitHub privé')}</b><input id="shRepo" autocapitalize="off" placeholder="owner/name"></label>
        <label class="m"><b>${L('Access key for that repository', 'Clé d’accès pour ce dépôt')}</b><input id="shKey" type="password" autocomplete="off" placeholder="github_pat_…"></label>
        <button class="b sm pri" data-a="sharedstart">${L('Start sharing', 'Commencer')}</button>
      </details></div>`;
  }
  const attempt = async (cfg, said) => {
    try {
      await connect(cfg);
      toast(said);
      render();
      if (window.SFHub && SFHub.syncNow) await SFHub.syncNow();
    } catch (e) { toast(e.message || 'Could not connect'); }
  };
  if (typeof ACTIONS !== 'undefined') Object.assign(ACTIONS, {
    sharedstart: () => attempt({ r: val('shRepo'), k: val('shKey') }, 'Sharing started'),
    sharedjoin: () => { const c = readCode(val('shCode')); return c ? attempt(c, 'Joined your shared data') : toast('That code is not complete'); },
    sharednow: () => window.SFHub && SFHub.syncNow && SFHub.syncNow(),
    sharedcopy: async () => { try { await navigator.clipboard.writeText(code()); toast('Code copied. Paste it on your other device.'); } catch (_) { toast('Copy was blocked by the browser'); } },
    sharedleave: async () => { await leave(); toast('Stopped sharing on this device'); render(); }
  });

  return { on, code, readCode, connect, leave, round, syncFiles, mergeInto, mergeList, fingerprint, cardHTML };
})();
