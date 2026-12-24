// ==================== DRIVE LINK CLOUD, KILL SWITCH, JOB RELAY ====================
// Replaces the Apps Script web-app path. Sync uses a Drive folder link or the local /sf-cloud handler.
window.SFCloud = (() => {
  const STATE_FILE = 'studyforge-sync.sfenc';
  const DIGEST_FILE = 'studyforge-digest.json';
  const BRIEF_FILE = 'studyforge-brief.json';
  const KILL_FILE = 'studyforge-kill.json';
  let localCloud = null;
  let localConfig = null;

  const ls = (k, v) => {
    if (v === undefined) return (typeof localStorage !== 'undefined' && localStorage.getItem(k)) || '';
    try { localStorage.setItem(k, v); } catch (_) {}
    return v;
  };

  function isAppsScriptUrl(raw) {
    return /(?:^|\/\/)(?:script\.google(?:usercontent)?\.com)\b/i.test(String(raw || ''));
  }

  function parseDriveFolderId(raw) {
    const s = String(raw || '').trim();
    if (!s || isAppsScriptUrl(s)) return '';
    const folder = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (folder) return folder[1];
    const openId = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (openId) return openId[1];
    if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
    return '';
  }

  function driveLink() {
    const raw = ls('sf-surl');
    if (isAppsScriptUrl(raw)) return '';
    return raw;
  }

  function folderId() {
    return parseDriveFolderId(driveLink());
  }

  function clientId() {
    return ls('sf-drive-cid') || (localConfig && localConfig.driveClientId) || '';
  }

  function redirectUri() {
    return new URL('oauth-callback.html', location.href).href;
  }

  function tokenState() {
    try { return JSON.parse(ls('sf-drive-tok') || '{}'); } catch (_) { return {}; }
  }

  function saveToken(tok) {
    ls('sf-drive-tok', JSON.stringify(tok || {}));
  }

  function hasDriveToken() {
    const t = tokenState();
    return !!(t.refresh_token || (t.access_token && (!t.exp || t.exp > Date.now() + 15000)));
  }

  async function ensureDriveToken() {
    const t = tokenState();
    if (t.access_token && (!t.exp || t.exp > Date.now() + 15000)) return t;
    if (!t.refresh_token) return t;
    const payload = { op: 'refresh', refresh_token: t.refresh_token, clientId: clientId() };
    let tok = null;
    if (await probeLocal()) tok = await localPost(payload);
    if (!tok || !tok.access_token) {
      const form = new URLSearchParams({
        client_id: clientId(),
        refresh_token: t.refresh_token,
        grant_type: 'refresh_token'
      });
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form
      });
      tok = await r.json();
    }
    if (!tok || !tok.access_token) return t;
    const next = {
      access_token: tok.access_token,
      refresh_token: tok.refresh_token || t.refresh_token,
      exp: Date.now() + ((+tok.expires_in || 3600) * 1000)
    };
    saveToken(next);
    return next;
  }

  function b64url(buf) {
    const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : buf;
    let s = '';
    bytes.forEach(b => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  async function sha256(str) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  }

  async function probeLocal() {
    if (localCloud !== null) return localCloud;
    if (typeof location === 'undefined' || location.protocol === 'file:') {
      localCloud = false;
      return false;
    }
    try {
      const r = await fetch(location.origin + '/sf-cloud?mode=status', { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      localCloud = !!(j && j.mode === 'status');
      if (localCloud) {
        try {
          const c = await fetch(location.origin + '/sf-cloud?mode=config', { cache: 'no-store' });
          localConfig = c.ok ? await c.json() : null;
        } catch (_) { localConfig = null; }
      }
    } catch (_) {
      localCloud = false;
    }
    return localCloud;
  }

  async function localPost(payload) {
    const r = await fetch(location.origin + '/sf-cloud', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload || {}),
      cache: 'no-store'
    });
    return r.json();
  }

  async function driveFetch(path, opts) {
    const tok = await ensureDriveToken();
    if (!tok.access_token) throw new Error('Connect Google Drive first');
    const headers = Object.assign({ Authorization: 'Bearer ' + tok.access_token }, (opts && opts.headers) || {});
    return fetch('https://www.googleapis.com' + path, Object.assign({}, opts || {}, { headers }));
  }

  async function driveFind(parent, name) {
    const q = encodeURIComponent(`'${parent}' in parents and name='${String(name).replace(/'/g, "\\'")}' and trashed=false`);
    const r = await driveFetch(`/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`);
    const j = await r.json();
    return (j.files && j.files[0]) || null;
  }

  async function driveEnsureFolder(parent, name) {
    const hit = await driveFind(parent, name);
    if (hit) return hit.id;
    const r = await driveFetch('/drive/v3/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] })
    });
    const j = await r.json();
    if (!j.id) throw new Error('Drive folder create failed');
    return j.id;
  }

  async function driveRead(parent, name) {
    const hit = await driveFind(parent, name);
    if (!hit) return '';
    const r = await driveFetch(`/drive/v3/files/${encodeURIComponent(hit.id)}?alt=media`);
    if (!r.ok) return '';
    return r.text();
  }

  async function driveWrite(parent, name, content, mime) {
    const hit = await driveFind(parent, name);
    if (hit) {
      await driveFetch(`/upload/drive/v3/files/${encodeURIComponent(hit.id)}?uploadType=media`, {
        method: 'PATCH',
        headers: { 'Content-Type': mime || 'text/plain' },
        body: String(content)
      });
      return hit.id;
    }
    const meta = await driveFetch('/drive/v3/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, parents: [parent] })
    });
    const created = await meta.json();
    if (!created.id) throw new Error('Drive file create failed');
    await driveFetch(`/upload/drive/v3/files/${encodeURIComponent(created.id)}?uploadType=media`, {
      method: 'PATCH',
      headers: { 'Content-Type': mime || 'text/plain' },
      body: String(content)
    });
    return created.id;
  }

  async function driveSyncNotes(rootId, items) {
    if (!Array.isArray(items) || !items.length) return 0;
    let synced = 0;
    for (const n of items) {
      if (!n || !n.id || !Array.isArray(n.path) || !n.path.length) continue;
      let parent = rootId;
      for (const seg of n.path) {
        const clean = String(seg || 'General').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'General';
        parent = await driveEnsureFolder(parent, clean === '.' || clean === '..' ? 'General' : clean);
      }
      const fileName = String(n.title || 'Note').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 90) + '.txt';
      const q = encodeURIComponent(`trashed=false and description contains 'SF_NOTE_ID:${String(n.id).replace(/'/g, '')}'`);
      const found = await driveFetch(`/drive/v3/files?q=${q}&fields=files(id,name,parents)&pageSize=3`);
      const fj = await found.json();
      const existing = fj.files && fj.files[0];
      if (existing) {
        if (!n.moveOnly && typeof n.content === 'string') {
          await driveFetch(`/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=media`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'text/plain' },
            body: n.content
          });
        }
        const oldParents = (existing.parents || []).filter(id => id && id !== parent).join(',');
        const move = `/drive/v3/files/${encodeURIComponent(existing.id)}?addParents=${encodeURIComponent(parent)}` + (oldParents ? `&removeParents=${encodeURIComponent(oldParents)}` : '');
        await driveFetch(move, { method: 'PATCH' });
        if (fileName && existing.name !== fileName) {
          await driveFetch(`/drive/v3/files/${encodeURIComponent(existing.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: fileName })
          });
        }
      } else {
        const meta = await driveFetch('/drive/v3/files', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: fileName, parents: [parent], description: 'SF_NOTE_ID:' + n.id })
        });
        const created = await meta.json();
        if (created.id) {
          await driveFetch(`/upload/drive/v3/files/${encodeURIComponent(created.id)}?uploadType=media`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'text/plain' },
            body: String(n.content || '')
          });
        }
      }
      synced++;
    }
    return synced;
  }

  async function driveRequest(payload) {
    if (!folderId()) throw new Error('Paste a Google Drive folder link');
    if (!hasDriveToken()) throw new Error('Connect Google Drive first');
    const root = folderId();
    const killRaw = await driveRead(root, KILL_FILE);
    let kill = {};
    try { kill = killRaw ? JSON.parse(killRaw) : {}; } catch (_) { kill = {}; }
    if (kill.killSwitch || kill.fullFreeze) {
      return Object.assign({ ok: false, err: 'KILL_SWITCH', reason: 'Cloud emergency kill switch is engaged' }, kill);
    }
    const out = { ok: true, driveSynced: 0, ts: new Date().toISOString() };
    if (!payload.put) {
      const data = await driveRead(root, STATE_FILE);
      if (data) out.data = data;
    }
    if (payload.put) await driveWrite(root, STATE_FILE, payload.put);
    if (payload.digest) await driveWrite(root, DIGEST_FILE, JSON.stringify(payload.digest).slice(0, 8000), 'application/json');
    if (Array.isArray(payload.driveNotes)) out.driveSynced += await driveSyncNotes(root, payload.driveNotes);
    if (Array.isArray(payload.driveShards)) out.driveSynced += await driveSyncNotes(root, payload.driveShards);
    const briefRaw = await driveRead(root, BRIEF_FILE);
    if (briefRaw) {
      try { out.brief = JSON.parse(briefRaw); } catch (_) {}
    }
    return out;
  }

  async function request(payload) {
    const body = Object.assign({}, payload || {});
    if (folderId()) body.folder = driveLink();
    if (await probeLocal()) {
      const j = await localPost(body);
      if (j && j.err) throw new Error(j.err);
      return j;
    }
    if (folderId()) return driveRequest(body);
    throw new Error('Add a Drive folder link or open the local Study Forge server');
  }

  async function runNow(digest) {
    const payload = { k: ls('sf-stok'), op: 'runNow', digest, folder: driveLink() };
    if (await probeLocal()) {
      const j = await localPost(payload);
      if (j && j.brief) return j;
      if (j && j.err && j.err !== 'NO_GEMINI_KEY' && j.err !== 'BRIEF_FAILED' && j.err !== 'BRIEF_EMPTY') throw new Error(j.err);
      return j || {};
    }
    if (folderId() && hasDriveToken()) {
      await ensureDriveToken();
      const briefRaw = await driveRead(folderId(), BRIEF_FILE);
      if (briefRaw) {
        try { return { ok: true, brief: JSON.parse(briefRaw) }; } catch (_) {}
      }
    }
    return {};
  }

  async function pollStatus() {
    if (await probeLocal()) {
      const r = await fetch(location.origin + '/sf-cloud?mode=status', { cache: 'no-store' });
      return r.json();
    }
    if (folderId() && hasDriveToken()) {
      await ensureDriveToken();
      const raw = await driveRead(folderId(), KILL_FILE);
      if (!raw) return { ok: true, mode: 'status', killSwitch: false, fullFreeze: false };
      try { return Object.assign({ ok: true, mode: 'status' }, JSON.parse(raw)); } catch (_) { return { ok: true, mode: 'status' }; }
    }
    return null;
  }

  async function panic(opts) {
    const payload = {
      op: 'panic',
      panicKey: (opts && opts.panicKey) || ls('sf-panic') || '',
      revoke: (opts && opts.revoke) || '',
      actor: (opts && opts.actor) || 'app',
      folder: driveLink()
    };
    if (await probeLocal()) return localPost(payload);
    if (folderId() && hasDriveToken()) {
      await ensureDriveToken();
      const state = {
        killSwitch: true,
        fullFreeze: true,
        lastPanicAt: new Date().toISOString(),
        panicActor: payload.actor,
        wipeSecrets: true
      };
      await driveWrite(folderId(), KILL_FILE, JSON.stringify(state), 'application/json');
      return Object.assign({ ok: true, mode: 'panic' }, state);
    }
    return { ok: false, err: 'NO_REMOTE' };
  }

  async function unfreeze(opts) {
    const payload = {
      op: 'unfreeze',
      panicKey: (opts && opts.panicKey) || ls('sf-panic') || '',
      unfreezeKey: (opts && opts.unfreezeKey) || ls('sf-unfreeze') || '',
      actor: (opts && opts.actor) || 'app',
      folder: driveLink()
    };
    if (await probeLocal()) return localPost(payload);
    if (folderId() && hasDriveToken()) {
      await ensureDriveToken();
      const state = {
        killSwitch: false,
        fullFreeze: false,
        wipeSecrets: false,
        lastUnfreezeAt: new Date().toISOString(),
        unfreezeActor: payload.actor
      };
      await driveWrite(folderId(), KILL_FILE, JSON.stringify(state), 'application/json');
      return Object.assign({ ok: true, mode: 'unfreeze' }, state);
    }
    return { ok: false, err: 'NO_REMOTE' };
  }

  async function connectDrive() {
    const id = clientId();
    if (!id) throw new Error('Add the Google Drive client ID first');
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = b64url(await sha256(verifier));
    const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
    sessionStorage.setItem('sf-drive-pkce', verifier);
    sessionStorage.setItem('sf-drive-oauth-state', state);
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?response_type=code'
      + '&client_id=' + encodeURIComponent(id)
      + '&redirect_uri=' + encodeURIComponent(redirectUri())
      + '&scope=' + encodeURIComponent('https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive')
      + '&code_challenge=' + encodeURIComponent(challenge)
      + '&code_challenge_method=S256'
      + '&access_type=offline&prompt=consent'
      + '&state=' + encodeURIComponent(state);
    const popup = window.open(url, 'sf-drive-oauth', 'width=480,height=640');
    if (!popup) location.href = url;
  }

  async function finishOauth(code, state) {
    const expect = sessionStorage.getItem('sf-drive-oauth-state') || '';
    const verifier = sessionStorage.getItem('sf-drive-pkce') || '';
    if (!code || !verifier || (expect && state && expect !== state)) throw new Error('Drive sign-in failed');
    const payload = { op: 'oauth', code, verifier, redirect: redirectUri(), clientId: clientId() };
    let tok = null;
    if (await probeLocal()) tok = await localPost(payload);
    if (!tok || !tok.access_token) {
      const form = new URLSearchParams({
        client_id: clientId(),
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri()
      });
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form
      });
      tok = await r.json();
    }
    if (!tok || !tok.access_token) throw new Error((tok && (tok.err || tok.error)) || 'Drive token exchange failed');
    saveToken({
      access_token: tok.access_token,
      refresh_token: tok.refresh_token || tokenState().refresh_token || '',
      exp: Date.now() + ((+tok.expires_in || 3600) * 1000)
    });
    sessionStorage.removeItem('sf-drive-pkce');
    sessionStorage.removeItem('sf-drive-oauth-state');
    return true;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('message', ev => {
      const d = ev && ev.data;
      if (!d || d.sfOauth !== 1 || !sessionStorage.getItem('sf-drive-pkce')) return;
      if (d.error) return;
      finishOauth(d.code, d.state).then(() => {
        if (typeof toast === 'function') toast('Google Drive connected');
        if (typeof render === 'function') render();
      }).catch(err => {
        if (typeof toast === 'function') toast(err.message || 'Drive sign-in failed');
      });
    });
  }

  async function resumeOauthFromQuery() {
    const q = new URLSearchParams(location.search || '');
    if (q.get('sf_oauth') !== '1') return false;
    const clean = location.pathname + location.hash;
    try { history.replaceState({}, '', clean); } catch (_) {}
    if (q.get('error')) throw new Error('Drive sign-in failed');
    await finishOauth(q.get('code') || '', q.get('state') || '');
    return true;
  }

  async function canSync() {
    if (await probeLocal()) return true;
    if (!(folderId() && hasDriveToken())) return false;
    const tok = await ensureDriveToken();
    return !!(tok && tok.access_token);
  }

  return {
    isAppsScriptUrl,
    parseDriveFolderId,
    driveLink,
    folderId,
    clientId,
    probeLocal,
    request,
    runNow,
    pollStatus,
    panic,
    unfreeze,
    connectDrive,
    finishOauth,
    resumeOauthFromQuery,
    canSync,
    hasDriveToken
  };
})();
