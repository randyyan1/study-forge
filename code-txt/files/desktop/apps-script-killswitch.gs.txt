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

function doGet(e) {
  var params = (e && e.parameter) || {};
  var mode = String(params.mode || '').trim().toLowerCase();
  var p = PropertiesService.getScriptProperties();

  // Explicit read-only status branch — never triggers panic/mutation logic
  if (mode === 'status' || (!mode && !params.panic && !params.unfreezeKey)) {
    return jsonOut(buildStatusPayload(p));
  }

  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    lock.waitLock(10000);
    locked = true;
  } catch (_) {
    // Fail-closed on lock contention during security mutations
    return jsonOut({ ok: false, err: 'LOCK_BUSY', killSwitch: true, fullFreeze: true });
  }

  try {
    var panicKey = p.getProperty('SF_PANIC_KEY') || '';
    var unfreezeKey = p.getProperty('SF_UNFREEZE_KEY') || '';
    var nowIso = new Date().toISOString();

    if (mode === 'unfreeze') {
      if (!panicKey || !unfreezeKey ||
          !constantTimeSecretEqual(params.panic, panicKey) ||
          !constantTimeSecretEqual(params.unfreezeKey, unfreezeKey)) {
        return jsonOut({ ok: false, err: 'UNAUTHORIZED' });
      }
      var unfreezeActor = sanitizeActor(params.actor, unfreezeKey);
      p.setProperty('SF_KILL_SWITCH', '0');
      p.setProperty('SF_FULL_FREEZE', '0');
      p.setProperty('SF_LAST_UNFREEZE_AT', nowIso);
      p.setProperty('SF_UNFREEZE_ACTOR', unfreezeActor);
      return jsonOut({
        ok: true,
        mode: 'unfreeze',
        killSwitch: false,
        fullFreeze: false,
        unfreezeActor: unfreezeActor,
        ts: nowIso
      });
    }

    if ((mode === 'panic' || !mode) && params.panic && constantTimeSecretEqual(params.panic, panicKey)) {
      var actor = sanitizeActor(params.actor, panicKey);
      p.setProperty('SF_KILL_SWITCH', '1');
      p.setProperty('SF_FULL_FREEZE', '1');
      p.setProperty('SF_LAST_PANIC_AT', nowIso);
      p.setProperty('SF_PANIC_ACTOR', actor);

      var revoked = parseRevokedSet(p.getProperty('SF_REVOKED_DEVICES'));
      var devNorm = normalizeDeviceId(params.revoke);
      if (devNorm && revoked.indexOf(devNorm) < 0) {
        revoked.push(devNorm);
        revoked.sort();
        p.setProperty('SF_REVOKED_DEVICES', revoked.join(','));
      }

      return jsonOut({
        ok: true,
        mode: 'panic',
        killSwitch: true,
        fullFreeze: true,
        wipeSecrets: true,
        revokedCount: revoked.length,
        lastPanicAt: nowIso,
        panicActor: actor,
        reason: 'Remote panic trigger invoked via webhook',
        ts: nowIso
      });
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

// Inside your existing doPost(e), parse JSON `body` and run:
//   var blocked = checkSecurityGate(body);
//   if (blocked) return jsonOut(blocked);
