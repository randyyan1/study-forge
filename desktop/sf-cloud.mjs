/**
 * Study Forge local/GitHub cloud: Drive-folder sync, overnight brief,
 * remote kill switch, and Job Bank relay. Replaces the Apps Script deployment.
 *
 * Secrets (never commit values):
 *   SF_TOKEN, SF_PANIC_KEY, SF_UNFREEZE_KEY
 *   GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN
 *   GOOGLE_DRIVE_FOLDER_ID (optional if the app saved a Drive folder link)
 *   GEMINI_API_KEY (overnight / runNow)
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BODY = 25 * 1024 * 1024;
const STATE_FILE = 'studyforge-sync.sfenc';
const DIGEST_FILE = 'studyforge-digest.json';
const BRIEF_FILE = 'studyforge-brief.json';
const KILL_FILE = 'studyforge-kill.json';

export function isAppsScriptUrl(raw) {
  try {
    const host = new URL(String(raw || '')).hostname.toLowerCase();
    return host === 'script.google.com' || host.endsWith('.script.google.com') || host === 'script.googleusercontent.com' || host.endsWith('.script.googleusercontent.com');
  } catch (_) {
    return /script\.google(?:usercontent)?\.com/i.test(String(raw || ''));
  }
}

export function parseDriveFolderId(raw) {
  const s = String(raw || '').trim();
  if (!s || isAppsScriptUrl(s)) return '';
  const folder = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folder) return folder[1];
  const openId = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (openId) return openId[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
  return '';
}

export function jobUrlOk(href) {
  try {
    const u = new URL(href);
    return u.protocol === 'https:' && /(^|\.)jobbank\.gc\.ca$/i.test(u.hostname);
  } catch (_) {
    return false;
  }
}

function cloudDir() {
  if (process.env.SF_CLOUD_DIR) return path.resolve(process.env.SF_CLOUD_DIR);
  if (process.env.SF_DATA_DIR) return path.join(path.resolve(process.env.SF_DATA_DIR), 'cloud');
  const home = process.env.HOME || process.env.USERPROFILE || os.homedir();
  if (process.platform === 'win32') {
    return path.join(process.env.USERPROFILE || home, 'OneDrive', 'Documents', 'StudyForge Data', 'cloud');
  }
  const cloud = path.join(home, 'Library', 'CloudStorage');
  try {
    if (fs.existsSync(cloud)) {
      const hit = fs.readdirSync(cloud).find(name => /^OneDrive/i.test(name));
      if (hit) return path.join(cloud, hit, 'Documents', 'StudyForge Data', 'cloud');
    }
  } catch (_) {}
  if (fs.existsSync(path.join(home, 'OneDrive'))) {
    return path.join(home, 'OneDrive', 'Documents', 'StudyForge Data', 'cloud');
  }
  return path.join(home, 'Documents', 'StudyForge Data', 'cloud');
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function readText(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
}

function writeText(file, text) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, String(text), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
}

function readJson(file, fallback) {
  const raw = readText(file);
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch (_) { return fallback; }
}

function constantTimeEqual(provided, expected) {
  const exp = String(expected || '');
  if (!exp) return false;
  const a = crypto.createHmac('sha256', 'studyforge-ct-v9').update(String(provided || '')).digest();
  const b = crypto.createHmac('sha256', 'studyforge-ct-v9').update(exp).digest();
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function normalizeDeviceId(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_.-]/g, '').slice(0, 64);
}

function parseRevokedSet(csv) {
  const seen = new Set();
  const out = [];
  String(csv || '').split(',').forEach(part => {
    const norm = normalizeDeviceId(part);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  });
  out.sort();
  return out;
}

function sanitizeActor(rawActor, secretToRedact) {
  let clean = String(rawActor || 'remote-webhook').replace(/[^a-zA-Z0-9_.:@ -]/g, '').trim().slice(0, 32);
  if (!clean) clean = 'remote-webhook';
  if (secretToRedact && clean.indexOf(String(secretToRedact)) >= 0) return 'redacted';
  return clean;
}

function killPath() {
  return path.join(cloudDir(), KILL_FILE);
}

function defaultKill() {
  return {
    killSwitch: false,
    fullFreeze: false,
    revokedDevices: '',
    lastPanicAt: '',
    panicActor: '',
    lastUnfreezeAt: '',
    unfreezeActor: ''
  };
}

export function readKillState() {
  return Object.assign(defaultKill(), readJson(killPath(), {}));
}

function writeKillState(state) {
  writeText(killPath(), JSON.stringify(state));
}

export function statusPayload() {
  const st = readKillState();
  return {
    ok: true,
    mode: 'status',
    killSwitch: !!st.killSwitch,
    fullFreeze: !!st.fullFreeze,
    wipeSecrets: !!st.wipeSecrets,
    lastPanicAt: st.lastPanicAt || '',
    panicActor: st.panicActor || '',
    lastUnfreezeAt: st.lastUnfreezeAt || '',
    ts: new Date().toISOString()
  };
}

function executePanic(revokeDev, rawActor, secretToRedact) {
  const st = readKillState();
  const nowIso = new Date().toISOString();
  const actor = sanitizeActor(rawActor, secretToRedact);
  const revoked = parseRevokedSet(st.revokedDevices);
  const devNorm = normalizeDeviceId(revokeDev);
  if (devNorm && revoked.indexOf(devNorm) < 0) {
    revoked.push(devNorm);
    revoked.sort();
  }
  const next = {
    killSwitch: true,
    fullFreeze: true,
    wipeSecrets: true,
    revokedDevices: revoked.join(','),
    lastPanicAt: nowIso,
    panicActor: actor,
    lastUnfreezeAt: st.lastUnfreezeAt || '',
    unfreezeActor: st.unfreezeActor || ''
  };
  writeKillState(next);
  return {
    ok: true,
    mode: 'panic',
    killSwitch: true,
    fullFreeze: true,
    wipeSecrets: true,
    revokedCount: revoked.length,
    lastPanicAt: nowIso,
    panicActor: actor,
    reason: 'Remote panic trigger invoked',
    ts: nowIso
  };
}

function executeUnfreeze(rawActor, secretToRedact) {
  const st = readKillState();
  const nowIso = new Date().toISOString();
  const actor = sanitizeActor(rawActor, secretToRedact);
  writeKillState(Object.assign({}, st, {
    killSwitch: false,
    fullFreeze: false,
    wipeSecrets: false,
    lastUnfreezeAt: nowIso,
    unfreezeActor: actor
  }));
  return {
    ok: true,
    mode: 'unfreeze',
    killSwitch: false,
    fullFreeze: false,
    unfreezeActor: actor,
    ts: nowIso
  };
}

function checkSecurityGate(body) {
  const token = process.env.SF_TOKEN || '';
  if (token && (!body || !constantTimeEqual(body.k, token))) {
    return { err: 'UNAUTHORIZED' };
  }
  const st = readKillState();
  const dev = normalizeDeviceId(body && body.dev);
  const revoked = parseRevokedSet(st.revokedDevices);
  if (dev && revoked.indexOf(dev) >= 0) {
    return {
      err: 'DEVICE_REVOKED',
      killSwitch: true,
      fullFreeze: true,
      wipeSecrets: true,
      reason: 'Device ' + dev + ' has been revoked for phone breach protection'
    };
  }
  if (st.killSwitch) {
    return {
      err: 'KILL_SWITCH',
      killSwitch: true,
      fullFreeze: !!st.fullFreeze,
      lastPanicAt: st.lastPanicAt || '',
      reason: 'Cloud emergency kill switch is engaged'
    };
  }
  return null;
}

function sanitizeSeg(raw) {
  const clean = String(raw || 'General').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'General';
  if (clean === '.' || clean === '..') return 'General';
  return clean;
}

function insideRoot(root, target) {
  const base = path.resolve(root);
  const resolved = path.resolve(target);
  return resolved === base || resolved.startsWith(base + path.sep);
}

function noteMarkerName(id) {
  return `.sf-id-${String(id).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80)}`;
}

function findNoteMarker(root, id) {
  const want = noteMarkerName(id);
  const stack = [root];
  while (stack.length) {
    const dir = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { continue; }
    for (const ent of entries) {
      const full = path.join(dir, ent.name);
      if (!insideRoot(root, full)) continue;
      if (ent.isDirectory()) stack.push(full);
      else if (ent.name === want) return full;
    }
  }
  return '';
}

function syncNotesTree(items) {
  if (!Array.isArray(items) || !items.length) return 0;
  const root = cloudDir();
  ensureDir(root);
  let synced = 0;
  items.forEach(n => {
    if (!n || !n.id || !Array.isArray(n.path) || !n.path.length) return;
    const folder = path.join(root, ...n.path.map(sanitizeSeg));
    if (!insideRoot(root, folder)) return;
    ensureDir(folder);
    const fileName = String(n.title || 'Note').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 90) + (/\.[A-Za-z0-9]+$/.test(String(n.title || '')) ? '' : '.txt');
    const dest = path.join(folder, fileName);
    if (!insideRoot(root, dest)) return;
    const marker = path.join(folder, noteMarkerName(n.id));
    const prevMarker = findNoteMarker(root, n.id);
    if (prevMarker && prevMarker !== marker) {
      const prevDest = readText(prevMarker).trim();
      if (prevDest && insideRoot(root, prevDest) && prevDest !== dest) {
        try { fs.unlinkSync(prevDest); } catch (_) {}
      }
      try { fs.unlinkSync(prevMarker); } catch (_) {}
    }
    if (!n.moveOnly && typeof n.content === 'string') writeText(dest, n.content);
    else if (!fs.existsSync(dest)) writeText(dest, String(n.content || ''));
    writeText(marker, dest);
    synced++;
  });
  return synced;
}

function pinnedFolderPath() {
  return path.join(cloudDir(), 'studyforge-folder.json');
}

function resolveAllowedFolder(folderLink) {
  const envId = process.env.GOOGLE_DRIVE_FOLDER_ID || parseDriveFolderId(process.env.GOOGLE_DRIVE_FOLDER_LINK || '');
  const pinned = readJson(pinnedFolderPath(), {});
  const pinnedId = parseDriveFolderId(pinned.id || pinned.link || '');
  const clientId = parseDriveFolderId(folderLink || '');
  if (folderLink && isAppsScriptUrl(folderLink)) return { err: 'DRIVE_LINK' };
  if (envId) {
    if (clientId && clientId !== envId) return { err: 'DRIVE_LINK' };
    return { id: envId };
  }
  if (pinnedId) {
    if (clientId && clientId !== pinnedId) return { err: 'DRIVE_LINK' };
    return { id: pinnedId };
  }
  if (clientId) {
    writeText(pinnedFolderPath(), JSON.stringify({ id: clientId, link: String(folderLink || '') }));
    return { id: clientId };
  }
  return { id: '' };
}

function configPayload() {
  return {
    ok: true,
    mode: 'config',
    driveClientId: process.env.GOOGLE_DRIVE_CLIENT_ID || '',
    driveReady: !!(process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_REFRESH_TOKEN),
    folderId: process.env.GOOGLE_DRIVE_FOLDER_ID || parseDriveFolderId(process.env.GOOGLE_DRIVE_FOLDER_LINK || ''),
    ts: new Date().toISOString()
  };
}

async function driveAccessToken() {
  const id = process.env.GOOGLE_DRIVE_CLIENT_ID || '';
  const secret = process.env.GOOGLE_DRIVE_CLIENT_SECRET || '';
  const refresh = process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '';
  if (!id || !refresh) return '';
  const body = new URLSearchParams({
    client_id: id,
    refresh_token: refresh,
    grant_type: 'refresh_token'
  });
  if (secret) body.set('client_secret', secret);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const j = await res.json().catch(() => ({}));
  return j.access_token || '';
}

async function driveFind(token, folderId, name) {
  const q = encodeURIComponent(`'${folderId}' in parents and name='${String(name).replace(/'/g, "\\'")}' and trashed=false`);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)&pageSize=5`, {
    headers: { Authorization: 'Bearer ' + token }
  });
  const j = await res.json().catch(() => ({}));
  return (j.files && j.files[0]) || null;
}

async function driveRead(token, folderId, name) {
  const hit = await driveFind(token, folderId, name);
  if (!hit) return { text: '', mtime: 0 };
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(hit.id)}?alt=media`, {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!res.ok) return { text: '', mtime: 0 };
  return { text: await res.text(), mtime: Date.parse(hit.modifiedTime || '') || 0 };
}

function fileMtime(file) {
  try { return fs.statSync(file).mtimeMs || 0; } catch (_) { return 0; }
}

export function newerText(localText, localMtime, remote) {
  if (remote && remote.text && (!localText || (remote.mtime || 0) >= (localMtime || 0))) return remote.text;
  return localText || (remote && remote.text) || '';
}

async function driveWrite(token, folderId, name, content) {
  const hit = await driveFind(token, folderId, name);
  if (hit) {
    await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(hit.id)}?uploadType=media`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'text/plain' },
      body: String(content)
    });
    return;
  }
  const meta = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, parents: [folderId] })
  });
  const created = await meta.json().catch(() => ({}));
  if (!created.id) return;
  await fetch(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(created.id)}?uploadType=media`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'text/plain' },
    body: String(content)
  });
}

async function mirrorToDrive(folderLink, files) {
  const allowed = resolveAllowedFolder(folderLink);
  if (allowed.err || !allowed.id) return false;
  const token = await driveAccessToken();
  if (!token) return false;
  for (const [name, content] of Object.entries(files)) {
    if (content == null) continue;
    await driveWrite(token, allowed.id, name, content);
  }
  return true;
}

function driveConfigured(folderLink) {
  const allowed = resolveAllowedFolder(folderLink);
  return !!(allowed.id && process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_REFRESH_TOKEN);
}

async function pullFromDrive(folderLink) {
  const allowed = resolveAllowedFolder(folderLink);
  if (allowed.err || !allowed.id) return {};
  const token = await driveAccessToken();
  if (!token) return {};
  const data = await driveRead(token, allowed.id, STATE_FILE);
  const digest = await driveRead(token, allowed.id, DIGEST_FILE);
  const brief = await driveRead(token, allowed.id, BRIEF_FILE);
  const kill = await driveRead(token, allowed.id, KILL_FILE);
  return {
    data: data.text,
    dataMtime: data.mtime,
    digest: digest.text,
    brief: brief.text,
    kill: kill.text
  };
}

function overnightPrompt(digest) {
  const d = (digest && digest.day) || new Date().toISOString().slice(0, 10);
  return `You are Study Forge's Nightly Decision Matrix & Research synthesis engine.
Use ALL factors in the matrix below to generate today's cohesive suite.

Decision Matrix:
${JSON.stringify(digest || {}).slice(0, 4800)}

Return ONLY valid JSON:
{"d":"${d}","source":"nightly-matrix","shift":{"slot":"word|read","title":"...","body":"...","because":"exact phrase from their journal, or null for the whole shift when nothing fits; never loss, illness or conflict"},"journalThread":"1-2 sentences","passage":{"title":"...","body":"..."},"aphorism":{"q":"...","a":"...","p":"..."},"wotd":{"w":"...","lang":"en","def":"...","ex":"..."},"targetWords":[{"word":"...","lang":"en","def":"...","why":"..."}],"literature":[{"type":"Book","title":"...","author":"...","source":"Book","url":"https://...","why":"..."}],"seedProblems":[],"studyCue":"1 concrete study priority for today"}`;
}

export async function runOvernightBrief({ digest, folderLink } = {}) {
  const dir = cloudDir();
  ensureDir(dir);
  let useDigest = digest;
  if (!useDigest) useDigest = readJson(path.join(dir, DIGEST_FILE), null);
  if (!useDigest) {
    const pulled = await pullFromDrive(folderLink || process.env.GOOGLE_DRIVE_FOLDER_LINK || process.env.GOOGLE_DRIVE_FOLDER_ID || '');
    if (pulled.digest) {
      try { useDigest = JSON.parse(pulled.digest); } catch (_) {}
    }
  }
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  if (!key) return { ok: false, err: 'NO_GEMINI_KEY', hint: 'Set GEMINI_API_KEY' };
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  let res;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: overnightPrompt(useDigest) }] }],
        generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 1200 }
      })
    });
  } catch (_) {
    return { ok: false, err: 'BRIEF_FAILED' };
  }
  const j = await res.json().catch(() => ({}));
  const text = (((j.candidates || [])[0] || {}).content || {}).parts && j.candidates[0].content.parts[0] && j.candidates[0].content.parts[0].text;
  if (!text) return { ok: false, err: 'BRIEF_EMPTY' };
  let brief;
  try { brief = JSON.parse(text); } catch (_) { return { ok: false, err: 'BRIEF_JSON' }; }
  writeText(path.join(dir, BRIEF_FILE), JSON.stringify(brief));
  const link = folderLink || process.env.GOOGLE_DRIVE_FOLDER_LINK || '';
  if (driveConfigured(link)) {
    const mirrored = await mirrorToDrive(link, { [BRIEF_FILE]: JSON.stringify(brief) }).catch(() => false);
    if (!mirrored) return { ok: false, err: 'DRIVE_WRITE', brief };
  }
  return { ok: true, brief, ts: new Date().toISOString() };
}

async function handleJobProxy(params) {
  const token = process.env.SF_TOKEN || '';
  if (token && !constantTimeEqual(params.t, token)) {
    return { status: 200, type: 'json', body: { ok: false, err: 'UNAUTHORIZED' } };
  }
  const jobUrl = String(params.url || '');
  if (!jobUrlOk(jobUrl)) return { status: 200, type: 'json', body: { ok: false, err: 'HOST' } };
  try {
    const jobResp = await fetch(jobUrl, { headers: { 'User-Agent': 'StudyForge/1.0' }, redirect: 'follow' });
    return { status: 200, type: 'text', body: await jobResp.text() };
  } catch (_) {
    return { status: 200, type: 'json', body: { ok: false, err: 'FETCH' } };
  }
}

export async function handleCloudOp({ method, params, body }) {
  const mode = String((params && params.mode) || '').trim().toLowerCase();
  if (method === 'GET' && (mode === 'status' || (!mode && params && !params.panic && !params.unfreezeKey))) {
    return { status: 200, type: 'json', body: statusPayload() };
  }
  if (method === 'GET' && mode === 'config') {
    return { status: 200, type: 'json', body: configPayload() };
  }
  if (method === 'GET' && mode === 'jobproxy') {
    return handleJobProxy(params || {});
  }

  const payload = body && typeof body === 'object' ? body : {};
  if (payload.op === 'panic' || payload.op === 'unfreeze') {
    const pKey = process.env.SF_PANIC_KEY || '';
    const uKey = process.env.SF_UNFREEZE_KEY || '';
    if (payload.op === 'panic') {
      if (!pKey || !constantTimeEqual(payload.panicKey, pKey)) {
        return { status: 200, type: 'json', body: { ok: false, err: 'UNAUTHORIZED' } };
      }
      const out = executePanic(payload.revoke || '', payload.actor || 'post-panic', pKey);
      await mirrorToDrive(payload.folder || '', { [KILL_FILE]: JSON.stringify(readKillState()) }).catch(() => false);
      return { status: 200, type: 'json', body: out };
    }
    if (!pKey || !uKey || !constantTimeEqual(payload.panicKey, pKey) || !constantTimeEqual(payload.unfreezeKey, uKey)) {
      return { status: 200, type: 'json', body: { ok: false, err: 'UNAUTHORIZED' } };
    }
    const out = executeUnfreeze(payload.actor || 'post-unfreeze', uKey);
    await mirrorToDrive(payload.folder || '', { [KILL_FILE]: JSON.stringify(readKillState()) }).catch(() => false);
    return { status: 200, type: 'json', body: out };
  }

  if (payload.op === 'runNow') {
    const blocked = checkSecurityGate(payload);
    if (blocked) return { status: 200, type: 'json', body: blocked };
    if (payload.digest) writeText(path.join(cloudDir(), DIGEST_FILE), JSON.stringify(payload.digest).slice(0, 8000));
    const existing = readJson(path.join(cloudDir(), BRIEF_FILE), null);
    const today = new Date().toISOString().slice(0, 10);
    if (existing && existing.d === today) {
      return { status: 200, type: 'json', body: { ok: true, brief: existing, ts: new Date().toISOString() } };
    }
    const ran = await runOvernightBrief({ digest: payload.digest, folderLink: payload.folder || '' });
    if (ran.ok) return { status: 200, type: 'json', body: { ok: true, brief: ran.brief, ts: ran.ts } };
    return { status: 200, type: 'json', body: { ok: false, err: ran.err || 'BRIEF_FAILED' } };
  }

  if (payload.op === 'oauth') {
    const id = process.env.GOOGLE_DRIVE_CLIENT_ID || payload.clientId || '';
    const secret = process.env.GOOGLE_DRIVE_CLIENT_SECRET || '';
    if (!id || !payload.code || !payload.verifier) {
      return { status: 200, type: 'json', body: { ok: false, err: 'OAUTH_CONFIG' } };
    }
    const form = new URLSearchParams({
      client_id: id,
      code: String(payload.code),
      code_verifier: String(payload.verifier),
      grant_type: 'authorization_code',
      redirect_uri: String(payload.redirect || '')
    });
    if (secret) form.set('client_secret', secret);
    const tok = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form
    });
    const j = await tok.json().catch(() => ({}));
    if (!j.access_token) return { status: 200, type: 'json', body: { ok: false, err: j.error || 'OAUTH_EXCHANGE' } };
    return {
      status: 200,
      type: 'json',
      body: {
        ok: true,
        access_token: j.access_token,
        refresh_token: j.refresh_token || '',
        expires_in: j.expires_in || 3600
      }
    };
  }

  if (payload.op === 'refresh') {
    const id = process.env.GOOGLE_DRIVE_CLIENT_ID || payload.clientId || '';
    const secret = process.env.GOOGLE_DRIVE_CLIENT_SECRET || '';
    if (!id || !payload.refresh_token) {
      return { status: 200, type: 'json', body: { ok: false, err: 'OAUTH_CONFIG' } };
    }
    const form = new URLSearchParams({
      client_id: id,
      refresh_token: String(payload.refresh_token),
      grant_type: 'refresh_token'
    });
    if (secret) form.set('client_secret', secret);
    const tok = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form
    });
    const j = await tok.json().catch(() => ({}));
    if (!j.access_token) return { status: 200, type: 'json', body: { ok: false, err: j.error || 'OAUTH_REFRESH' } };
    return {
      status: 200,
      type: 'json',
      body: {
        ok: true,
        access_token: j.access_token,
        refresh_token: j.refresh_token || payload.refresh_token,
        expires_in: j.expires_in || 3600
      }
    };
  }

  const blocked = checkSecurityGate(payload);
  if (blocked) return { status: 200, type: 'json', body: blocked };

  const dir = cloudDir();
  ensureDir(dir);
  const folderLink = payload.folder || '';
  const allowed = resolveAllowedFolder(folderLink);
  if (allowed.err) {
    return { status: 200, type: 'json', body: { ok: false, err: allowed.err } };
  }

  const pulled = (folderLink || allowed.id) ? await pullFromDrive(folderLink).catch(() => ({})) : {};
  if (pulled.kill) {
    try {
      const remoteKill = JSON.parse(pulled.kill);
      if (remoteKill && (remoteKill.killSwitch || remoteKill.fullFreeze)) writeKillState(Object.assign(readKillState(), remoteKill));
    } catch (_) {}
  }
  const blockedAfter = checkSecurityGate(payload);
  if (blockedAfter) return { status: 200, type: 'json', body: blockedAfter };

  if (payload.put) writeText(path.join(dir, STATE_FILE), String(payload.put));
  if (payload.digest) writeText(path.join(dir, DIGEST_FILE), JSON.stringify(payload.digest).slice(0, 8000));
  let driveSynced = 0;
  if (Array.isArray(payload.driveNotes) && payload.driveNotes.length) driveSynced += syncNotesTree(payload.driveNotes);
  if (Array.isArray(payload.driveShards) && payload.driveShards.length) driveSynced += syncNotesTree(payload.driveShards);

  const statePath = path.join(dir, STATE_FILE);
  const localState = readText(statePath);
  const localBrief = readJson(path.join(dir, BRIEF_FILE), null);
  const files = {};
  if (payload.put) files[STATE_FILE] = String(payload.put);
  if (payload.digest) files[DIGEST_FILE] = JSON.stringify(payload.digest).slice(0, 8000);
  files[KILL_FILE] = JSON.stringify(readKillState());
  if (folderLink || allowed.id) await mirrorToDrive(folderLink, files).catch(() => false);

  const out = {
    ok: true,
    driveSynced,
    ts: new Date().toISOString()
  };
  const data = payload.put ? '' : newerText(localState, fileMtime(statePath), { text: pulled.data || '', mtime: pulled.dataMtime || 0 });
  if (data) out.data = data;
  const brief = localBrief || (pulled.brief ? (() => { try { return JSON.parse(pulled.brief); } catch (_) { return null; } })() : null);
  if (brief) out.brief = brief;
  Object.assign(out, statusPayload());
  out.ok = true;
  return { status: 200, type: 'json', body: out };
}

export async function handleSfCloudHttp(req, res) {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  const params = Object.fromEntries(url.searchParams.entries());
  let body = {};
  if (req.method === 'POST') {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) {
        res.writeHead(413, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ ok: false, err: 'PAYLOAD_TOO_LARGE' }));
        return;
      }
      chunks.push(chunk);
    }
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (_) {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ err: 'BAD_JSON' }));
      return;
    }
  }
  let out;
  try {
    out = await handleCloudOp({ method: req.method, params, body });
  } catch (_) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: false, err: 'CLOUD_FAILED' }));
    return;
  }
  if (out.type === 'text') {
    res.writeHead(out.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    res.end(String(out.body || ''));
    return;
  }
  res.writeHead(out.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(out.body || {}));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.argv.includes('--overnight')) {
  const result = await runOvernightBrief({ folderLink: process.env.GOOGLE_DRIVE_FOLDER_LINK || process.env.GOOGLE_DRIVE_FOLDER_ID || '' });
  if (!result.ok && result.err === 'NO_GEMINI_KEY') {
    console.log('Overnight brief skipped: set GEMINI_API_KEY');
    process.exit(0);
  }
  if (!result.ok) {
    console.error(result.err || 'overnight failed');
    process.exit(1);
  }
  console.log('Overnight brief written', result.brief && result.brief.d);
}
