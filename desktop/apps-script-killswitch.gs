/**
 * Study Forge v9 — Cloud Kill Switch & Phone-Breach Guard (Google Apps Script Code.gs)
 *
 * Setup in Apps Script -> Project Settings -> Script Properties:
 *   SF_TOKEN           = <your secret sync token from Settings -> Sync & Backup>
 *   SF_PANIC_KEY       = <long random passphrase for 1-tap bookmark on phone/watch>
 *   SF_UNFREEZE_KEY    = <optional separate recovery passphrase required to unfreeze>
 *   SF_KILL_SWITCH     = "0"   ("1" halts all IBKR relay orders & Study Forge autonomous controls)
 *   SF_FULL_FREEZE     = "0"   ("1" freezes the website UI until unlocked with Host Recovery Code)
 *   SF_REVOKED_DEVICES = ""    (comma-separated UPPERCASE device IDs, e.g. "DEV_STOLEN123")
 *   SF_LAST_PANIC_AT   = ""    (audit timestamp, auto-populated on panic)
 *   SF_PANIC_ACTOR     = ""    (sanitized label, never stores SF_PANIC_KEY)
 *
 * Read-Only Status Check (safe for IBKR VPS relay polling):
 *   https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?mode=status
 *
 * 1-Tap Emergency Panic URL (open from any trusted device if phone is lost/breached):
 *   https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?mode=panic&panic=<SF_PANIC_KEY>&revoke=<PHONE_DEV_ID>&actor=phone
 *
 * Optional Dual-Key Unfreeze URL (requires BOTH SF_PANIC_KEY and SF_UNFREEZE_KEY):
 *   https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?mode=unfreeze&panic=<SF_PANIC_KEY>&unfreezeKey=<SF_UNFREEZE_KEY>&actor=desktop
 */

function jsonOut(obj) {
  var payload = Object.assign({ cacheControl: 'no-store' }, obj || {});
  // Note: Apps Script ContentService does not expose custom HTTP Cache-Control headers;
  // callers (VPS relay & browser sync) should pass cache: 'no-store' and respect cacheControl metadata.
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function constantTimeSecretEqual(provided, expected) {
  var exp = String(expected || '');
  if (!exp) return false;
  var prov = String(provided || '');
  // Fixed-key HMAC-SHA256 normalizes length to 32 bytes for constant-time XOR comparison
  var k = 'studyforge-ct-v9';
  var a = Utilities.computeHmacSha256Signature(prov, k);
  var b = Utilities.computeHmacSha256Signature(exp, k);
  if (a.length !== b.length || a.length === 0) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= (a[i] & 0xff) ^ (b[i] & 0xff);
  }
  return diff === 0;
}

function normalizeDeviceId(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_.-]/g, '')
    .slice(0, 64);
}

function parseRevokedSet(csv) {
  var parts = String(csv || '').split(',');
  var seen = {};
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var norm = normalizeDeviceId(parts[i]);
    if (norm && !seen[norm]) {
      seen[norm] = true;
      out.push(norm);
    }
  }
  out.sort();
  return out;
}

function sanitizeActor(rawActor, secretToRedact) {
  var clean = String(rawActor || 'remote-webhook')
    .replace(/[^a-zA-Z0-9_.:@ -]/g, '')
    .trim()
    .slice(0, 32);
  if (!clean) return 'remote-webhook';
  if (secretToRedact && clean.indexOf(String(secretToRedact)) >= 0) {
    return 'redacted';
  }
  return clean;
}

function buildStatusPayload(p) {
  return {
    ok: true,
    mode: 'status',
    killSwitch: p.getProperty('SF_KILL_SWITCH') === '1',
    fullFreeze: p.getProperty('SF_FULL_FREEZE') === '1',
    lastPanicAt: p.getProperty('SF_LAST_PANIC_AT') || '',
    panicActor: p.getProperty('SF_PANIC_ACTOR') || '',
    lastUnfreezeAt: p.getProperty('SF_LAST_UNFREEZE_AT') || '',
    ts: new Date().toISOString()
  };
}

function bytesToHex_(bytes) {
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var v = (bytes[i] < 0 ? bytes[i] + 256 : bytes[i]).toString(16);
    hex += (v.length === 1 ? '0' : '') + v;
  }
  return hex;
}

function executePanic_(p, revokeDev, rawActor, secretToRedact, nowIso) {
  var actor = sanitizeActor(rawActor, secretToRedact);
  p.setProperty('SF_KILL_SWITCH', '1');
  p.setProperty('SF_FULL_FREEZE', '1');
  p.setProperty('SF_LAST_PANIC_AT', nowIso);
  p.setProperty('SF_PANIC_ACTOR', actor);

  var revoked = parseRevokedSet(p.getProperty('SF_REVOKED_DEVICES'));
  var devNorm = normalizeDeviceId(revokeDev);
  if (devNorm && revoked.indexOf(devNorm) < 0) {
    revoked.push(devNorm);
    revoked.sort();
    p.setProperty('SF_REVOKED_DEVICES', revoked.join(','));
  }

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

function executeUnfreeze_(p, rawActor, secretToRedact, nowIso) {
  var unfreezeActor = sanitizeActor(rawActor, secretToRedact);
  p.setProperty('SF_KILL_SWITCH', '0');
  p.setProperty('SF_FULL_FREEZE', '0');
  p.setProperty('SF_LAST_UNFREEZE_AT', nowIso);
  p.setProperty('SF_UNFREEZE_ACTOR', unfreezeActor);
  return {
    ok: true,
    mode: 'unfreeze',
    killSwitch: false,
    fullFreeze: false,
    unfreezeActor: unfreezeActor,
    ts: nowIso
  };
}

function doGet(e) {
  var params = (e && e.parameter) || {};
  var mode = String(params.mode || '').trim().toLowerCase();
  var p = PropertiesService.getScriptProperties();

  // Explicit read-only status branch — never triggers panic/mutation logic
  if (mode === 'status' || (!mode && !params.panic && !params.unfreezeKey && !params.sig)) {
    return jsonOut(buildStatusPayload(p));
  }

  if (mode === 'jobproxy') {
    var jobTok = p.getProperty('SF_TOKEN') || '';
    var jobUrl = String(params.url || '');
    if (!jobTok || !constantTimeSecretEqual(params.t, jobTok)) {
      return jsonOut({ ok: false, err: 'UNAUTHORIZED' });
    }
    if (!/^https:\/\/(www\.)?jobbank\.gc\.ca\//i.test(jobUrl)) {
      return jsonOut({ ok: false, err: 'HOST' });
    }
    try {
      var jobResp = UrlFetchApp.fetch(jobUrl, { muteHttpExceptions: true, followRedirects: true });
      return ContentService.createTextOutput(jobResp.getContentText()).setMimeType(ContentService.MimeType.TEXT);
    } catch (jobErr) {
      return jsonOut({ ok: false, err: 'FETCH' });
    }
  }

  // Raw query-string secrets leak into browser history, proxy logs & Referer headers.
  // Require POST JSON body or short-lived HMAC-signed GET tokens (?mode=panic&ts=...&sig=...).
  var allowLegacyGet = p.getProperty('SF_ALLOW_LEGACY_GET') === '1';
  if ((params.panic || params.unfreezeKey) && !allowLegacyGet) {
    return jsonOut({
      ok: false,
      err: 'QUERY_SECRET_DISALLOWED',
      hint: 'Send secrets in POST JSON body (op=panic/unfreeze) or use short-lived HMAC-signed GET token (ts + sig).'
    });
  }

  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    lock.waitLock(10000);
    locked = true;
  } catch (_) {
    return jsonOut({ ok: false, err: 'LOCK_BUSY', killSwitch: true, fullFreeze: true });
  }

  try {
    var panicKey = p.getProperty('SF_PANIC_KEY') || '';
    var unfreezeKey = p.getProperty('SF_UNFREEZE_KEY') || '';
    var nowMs = Date.now();
    var nowIso = new Date(nowMs).toISOString();

    // Short-lived signed 1-tap GET panic token (raw SF_PANIC_KEY never appears in URL)
    if (mode === 'panic' && params.ts && params.sig && panicKey) {
      var tsNum = Number(params.ts);
      var lastTs = Number(p.getProperty('SF_LAST_SIGNED_TS') || 0);
      var devArg = normalizeDeviceId(params.revoke || '');
      var actorArg = sanitizeActor(params.actor || 'signed-link', panicKey);
      var msg = 'panic|' + String(params.ts) + '|' + devArg + '|' + actorArg;
      var expectedHex = bytesToHex_(Utilities.computeHmacSha256Signature(msg, panicKey));
      if (!isFinite(tsNum) || Math.abs(nowMs - tsNum) > 60000 || tsNum <= lastTs ||
          !constantTimeSecretEqual(String(params.sig).toLowerCase(), expectedHex.toLowerCase())) {
        return jsonOut({ ok: false, err: 'INVALID_OR_EXPIRED_TOKEN' });
      }
      p.setProperty('SF_LAST_SIGNED_TS', String(tsNum));
      return jsonOut(executePanic_(p, devArg, actorArg, panicKey, nowIso));
    }

    if (allowLegacyGet && mode === 'unfreeze') {
      if (!panicKey || !unfreezeKey ||
          !constantTimeSecretEqual(params.panic, panicKey) ||
          !constantTimeSecretEqual(params.unfreezeKey, unfreezeKey)) {
        return jsonOut({ ok: false, err: 'UNAUTHORIZED' });
      }
      return jsonOut(executeUnfreeze_(p, params.actor, unfreezeKey, nowIso));
    }

    if (allowLegacyGet && (mode === 'panic' || !mode) && params.panic && constantTimeSecretEqual(params.panic, panicKey)) {
      return jsonOut(executePanic_(p, params.revoke, params.actor, panicKey, nowIso));
    }

    return jsonOut({ ok: false, err: 'UNAUTHORIZED' });
  } finally {
    if (locked) lock.releaseLock();
  }
}

function checkSecurityGate(body) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    lock.waitLock(5000);
    locked = true;
  } catch (_) {
    return { err: 'LOCK_BUSY', killSwitch: true, fullFreeze: true };
  }
  try {
    var p = PropertiesService.getScriptProperties();
    var token = p.getProperty('SF_TOKEN') || '';
    if (!token || !body || !constantTimeSecretEqual(body.k, token)) {
      return { err: 'UNAUTHORIZED' };
    }
    var dev = normalizeDeviceId(body.dev);
    var revoked = parseRevokedSet(p.getProperty('SF_REVOKED_DEVICES'));

    if (dev && revoked.indexOf(dev) >= 0) {
      return {
        err: 'DEVICE_REVOKED',
        killSwitch: true,
        fullFreeze: true,
        wipeSecrets: true,
        reason: 'Device ' + dev + ' has been revoked for phone breach protection'
      };
    }
    if (p.getProperty('SF_KILL_SWITCH') === '1') {
      return {
        err: 'KILL_SWITCH',
        killSwitch: true,
        fullFreeze: p.getProperty('SF_FULL_FREEZE') === '1',
        lastPanicAt: p.getProperty('SF_LAST_PANIC_AT') || '',
        reason: 'Cloud emergency kill switch is engaged in Apps Script Properties'
      };
    }
    return null;
  } finally {
    if (locked) lock.releaseLock();
  }
}

function getOrCreateFolderPath_(segments) {
  var cur = DriveApp.getRootFolder();
  for (var i = 0; i < segments.length; i++) {
    var seg = String(segments[i] || 'General').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'General';
    var it = cur.getFoldersByName(seg);
    cur = it.hasNext() ? it.next() : cur.createFolder(seg);
  }
  return cur;
}

function syncDriveNotesTree_(driveNotes) {
  if (!driveNotes || !driveNotes.length) return 0;
  var synced = 0;
  for (var i = 0; i < driveNotes.length; i++) {
    var n = driveNotes[i];
    if (!n || !n.id || !n.path || !n.path.length) continue;
    var folder = getOrCreateFolderPath_(n.path);
    var tag = 'SF_NOTE_ID:' + String(n.id);
    var fileName = String(n.title || 'Note').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 90) + '.txt';
    var matches = DriveApp.searchFiles("trashed = false and description contains '" + tag.replace(/'/g, "\\'") + "'");
    var file = matches.hasNext() ? matches.next() : null;
    if (file) {
      if (file.getName() !== fileName) file.setName(fileName);
      if (!n.moveOnly && typeof n.content === 'string' && n.content.length) {
        file.setContent(n.content);
      }
      var parents = file.getParents();
      var inTarget = false;
      while (parents.hasNext()) {
        if (parents.next().getId() === folder.getId()) { inTarget = true; break; }
      }
      if (!inTarget) {
        file.moveTo(folder);
      }
    } else {
      var created = folder.createFile(fileName, String(n.content || ''), MimeType.PLAIN_TEXT);
      created.setDescription(tag);
    }
    synced++;
  }
  return synced;
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (_) {
    return jsonOut({ err: 'BAD_JSON' });
  }

  // Preferred POST-body security mutations (keeps secrets out of URLs / proxy logs / Referer)
  if (body && (body.op === 'panic' || body.op === 'unfreeze')) {
    var secLock = LockService.getScriptLock();
    var secLocked = false;
    try { secLock.waitLock(10000); secLocked = true; } catch (_) {
      return jsonOut({ ok: false, err: 'LOCK_BUSY', killSwitch: true, fullFreeze: true });
    }
    try {
      var sp = PropertiesService.getScriptProperties();
      var pKey = sp.getProperty('SF_PANIC_KEY') || '';
      var uKey = sp.getProperty('SF_UNFREEZE_KEY') || '';
      var iso = new Date().toISOString();
      if (body.op === 'panic') {
        if (!pKey || !constantTimeSecretEqual(body.panicKey, pKey)) {
          return jsonOut({ ok: false, err: 'UNAUTHORIZED' });
        }
        return jsonOut(executePanic_(sp, body.revoke || '', body.actor || 'post-panic', pKey, iso));
      }
      if (!pKey || !uKey ||
          !constantTimeSecretEqual(body.panicKey, pKey) ||
          !constantTimeSecretEqual(body.unfreezeKey, uKey)) {
        return jsonOut({ ok: false, err: 'UNAUTHORIZED' });
      }
      return jsonOut(executeUnfreeze_(sp, body.actor || 'post-unfreeze', uKey, iso));
    } finally {
      if (secLocked) secLock.releaseLock();
    }
  }

  var blocked = checkSecurityGate(body);
  if (blocked) return jsonOut(blocked);

  var p = PropertiesService.getScriptProperties();
  var root = getOrCreateFolderPath_(['StudyForge']);
  var stateFiles = root.getFilesByName('studyforge-sync.sfenc');
  var stateFile = stateFiles.hasNext() ? stateFiles.next() : null;
  if (body.put) {
    if (stateFile) stateFile.setContent(String(body.put));
    else root.createFile('studyforge-sync.sfenc', String(body.put), MimeType.PLAIN_TEXT);
  }
  if (body.digest) {
    p.setProperty('SF_LAST_DIGEST', JSON.stringify(body.digest).slice(0, 8000));
  }
  var driveSynced = 0;
  if (Array.isArray(body.driveNotes) && body.driveNotes.length) {
    driveSynced += syncDriveNotesTree_(body.driveNotes);
  }
  if (Array.isArray(body.driveShards) && body.driveShards.length) {
    driveSynced += syncDriveNotesTree_(body.driveShards);
  }
  var out = {
    ok: true,
    driveSynced: driveSynced,
    ts: new Date().toISOString()
  };
  if (stateFile && !body.put) {
    out.data = stateFile.getBlob().getDataAsString();
  }
  var briefRaw = p.getProperty('SF_LAST_BRIEF') || '';
  if (briefRaw) {
    try { out.brief = JSON.parse(briefRaw); } catch (_) {}
  }
  return jsonOut(out);
}
