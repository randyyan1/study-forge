/**
 * Study Forge — Cloud Kill Switch & Phone-Breach Guard (Google Apps Script Code.gs)
 *
 * Setup in Apps Script -> Project Settings -> Script Properties:
 *   SF_TOKEN           = <your secret sync token from Settings -> Sync & Backup>
 *   SF_PANIC_KEY       = <long random URL panic passphrase for 1-tap bookmark on phone/watch>
 *   SF_KILL_SWITCH     = "0"   ("1" halts all IBKR relay orders & Study Forge autonomous controls)
 *   SF_FULL_FREEZE     = "0"   ("1" freezes the website UI until unlocked with Host Recovery Code)
 *   SF_REVOKED_DEVICES = ""    (comma-separated device IDs to revoke, e.g. "dev_stolen123")
 *
 * 1-Tap Emergency URL (open from any trusted device if phone is lost/breached):
 *   https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?panic=<SF_PANIC_KEY>&revoke=<PHONE_DEV_ID>
 */

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  var p = PropertiesService.getScriptProperties();
  var params = (e && e.parameter) || {};
  var panicKey = p.getProperty('SF_PANIC_KEY') || '';

  // 1-tap authenticated panic latch (works from phone shortcut, watch, or spare laptop)
  if (panicKey && params.panic && params.panic === panicKey) {
    p.setProperty('SF_KILL_SWITCH', '1');
    p.setProperty('SF_FULL_FREEZE', '1');
    if (params.revoke) {
      var prev = p.getProperty('SF_REVOKED_DEVICES') || '';
      var list = prev ? prev.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : [];
      if (list.indexOf(params.revoke.trim()) < 0) list.push(params.revoke.trim());
      p.setProperty('SF_REVOKED_DEVICES', list.join(','));
    }
    return jsonOut({
      ok: true,
      killSwitch: true,
      fullFreeze: true,
      wipeSecrets: true,
      reason: 'Remote panic trigger invoked via webhook',
      ts: new Date().toISOString()
    });
  }

  return jsonOut({
    ok: true,
    killSwitch: p.getProperty('SF_KILL_SWITCH') === '1',
    fullFreeze: p.getProperty('SF_FULL_FREEZE') === '1'
  });
}

function checkSecurityGate(body) {
  var p = PropertiesService.getScriptProperties();
  var token = p.getProperty('SF_TOKEN') || '';
  if (!token || !body || body.k !== token) {
    return { err: 'UNAUTHORIZED' };
  }
  var dev = String(body.dev || '').trim();
  var revoked = (p.getProperty('SF_REVOKED_DEVICES') || '')
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(Boolean);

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
      reason: 'Cloud emergency kill switch is engaged in Apps Script Properties'
    };
  }
  return null;
}

// Inside your existing doPost(e), parse JSON `body` and run:
//   var blocked = checkSecurityGate(body);
//   if (blocked) return jsonOut(blocked);
