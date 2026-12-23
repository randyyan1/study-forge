// ==================== SECURITY FRAMEWORK & AUTONOMOUS SELECTIVE FUND INFRASTRUCTURE ====================
// 1) SFSecurity: Salted PBKDF2-SHA256 (210k), AES-256-GCM in-memory session Vault, HMAC-SHA256 order signing,
//    tamper-evident SHA-256 hash-chained audit ledger, and live browser security posture scanner.
// 2) SFAutoFund: Interactive Brokers Canada (IBKR) rollout infrastructure (Phase 1 Paper Twin -> Phase 2 Approved Relay -> Phase 3 Capped Daemon),
//    non-custodial EFT/Bill-Pay -> IBKR deposit ledger, drift rebalancing,
//    and hard circuit breakers (dual kill switch, host recovery lockdown, emergency-reserve floor, order/daily caps, max drawdown halt).

window.SFSecurity = (() => {
  const PBKDF2_ITERS = 210000;
  const PIN_ALG = 'pbkdf2-sha256-210k';
  const AUDIT_MAX = 250;

  let _vaultPassKey = null;
  let _unlockedSecrets = null;
  let _lastUnlockTs = 0;
  let _failCount = 0;
  let _lockoutUntil = 0;

  const te = new TextEncoder();
  const td = new TextDecoder();

  function toHex(buf) {
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function fromHex(hex) {
    const clean = String(hex || '').trim();
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16) || 0;
    return out;
  }
  function toB64(bytes) {
    let s = '';
    const u8 = new Uint8Array(bytes);
    for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s);
  }
  function fromB64(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function constantTimeHexEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }

  function ensureSecState() {
    S.sec = Object.assign({
      pinHash: '',
      pinSalt: '',
      pinAlg: '',
      autoLockMin: 15,
      vault: null,
      auditChain: [],
      auditAnchor: 'GENESIS',
      lockdown: false,
      fullFreeze: false,
      lockdownReason: '',
      resetHash: '',
      resetSalt: ''
    }, S.sec || {});
    if (!Array.isArray(S.sec.auditChain)) S.sec.auditChain = [];
    if (!S.sec.auditAnchor) S.sec.auditAnchor = 'GENESIS';
    S.sec.autoLockMin = Math.max(1, Math.min(120, +S.sec.autoLockMin || 15));
    return S.sec;
  }

  function getDeviceId() {
    try {
      let id = localStorage.getItem('sf-devid') || '';
      if (!id) {
        id = 'dev_' + rid() + rid().slice(0, 4);
        localStorage.setItem('sf-devid', id);
      }
      return id;
    } catch (_) {
      return 'dev_ephemeral';
    }
  }

  async function setHostResetCode(code) {
    const clean = String(code || '').trim();
    if (clean.length < 6) throw new Error('Host Recovery Code must be at least 6 characters.');
    const secSt = ensureSecState();
    const res = await hashPinPBKDF2(clean);
    secSt.resetSalt = res.salt;
    secSt.resetHash = res.hash;
    await appendAudit('sec:reset_code_set', 'Configured out-of-band Host Recovery Code (PBKDF2-SHA256 210k)');
    save();
    return true;
  }

  async function engageEmergencyKillSwitch(source = 'Manual', reason = 'Emergency Kill Switch engaged', { fullFreeze = false, wipeSecrets = false } = {}) {
    const secSt = ensureSecState();
    secSt.lockdown = true;
    secSt.fullFreeze = !!fullFreeze;
    secSt.lockdownReason = `[${source}] ${reason}`;
    if (S.finance && S.finance.autoFund) {
      S.finance.autoFund.killSwitch = true;
    }
    lockVault();
    if (wipeSecrets) {
      try {
        localStorage.removeItem('sf-gpw');
        const rawAi = localStorage.getItem('sf-ai');
        if (rawAi) {
          const parsed = JSON.parse(rawAi);
          if (parsed && parsed.key) { parsed.key = ''; localStorage.setItem('sf-ai', JSON.stringify(parsed)); }
        }
        if (typeof cfg === 'object' && cfg) cfg.key = '';
      } catch (_) {}
    }
    await appendAudit('sec:emergency_kill', `${secSt.lockdownReason}${fullFreeze ? ' [FULL_FREEZE]' : ''}${wipeSecrets ? ' [KEYS_WIPED]' : ''}`);
    save();
    return { lockdown: true, fullFreeze: !!fullFreeze, wipeSecrets: !!wipeSecrets };
  }

  async function disengageLockdown(code) {
    const secSt = ensureSecState();
    if (secSt.resetHash && secSt.resetSalt) {
      const check = await hashPinPBKDF2(String(code || '').trim(), secSt.resetSalt);
      if (!constantTimeHexEqual(check.hash, secSt.resetHash)) {
        await appendAudit('sec:unlock_denied', 'Invalid Host Recovery Code attempt');
        save();
        return { ok: false, msg: 'Invalid Host Recovery Code. Lockdown remains active.' };
      }
    }
    secSt.lockdown = false;
    secSt.fullFreeze = false;
    secSt.lockdownReason = '';
    if (S.finance && S.finance.autoFund) S.finance.autoFund.killSwitch = false;
    await appendAudit('sec:lockdown_cleared', 'Host lockdown and Kill Switch cleared via recovery authorization');
    save();
    return { ok: true, msg: 'Host lockdown cleared and Kill Switch disengaged.' };
  }

  function applyRemoteSyncSecurityFlags(res) {
    if (!res || typeof res !== 'object') return false;
    const hit = !!(res.killSwitch || res.lockdown || res.err === 'KILL_SWITCH' || res.err === 'DEVICE_REVOKED');
    if (!hit) return false;
    const fullFreeze = !!(res.fullFreeze || res.err === 'DEVICE_REVOKED');
    const wipeSecrets = !!(res.wipeSecrets || res.err === 'DEVICE_REVOKED');
    engageEmergencyKillSwitch('Apps Script Remote', res.reason || res.err || 'Remote Kill Switch active', { fullFreeze, wipeSecrets })
      .then(() => { if (typeof render === 'function') render(); })
      .catch(err => { if (window.sfLogBgError) sfLogBgError('killswitch', err); });
    return true;
  }

  function getAppsScriptKillSwitchSnippet() {
    return `// Paste desktop/apps-script-killswitch.gs into Google Apps Script (Code.gs)
// Required Script Properties: SF_TOKEN, SF_PANIC_KEY, optional SF_UNFREEZE_KEY
// Status poll URL (read-only): https://script.google.com/macros/s/<ID>/exec?mode=status
// Panic (PREFERRED - POST JSON, zero query-string secrets):
//   POST https://script.google.com/macros/s/<ID>/exec  {"op":"panic","panicKey":"<SF_PANIC_KEY>","revoke":"<DEV_ID>","actor":"phone"}
// Panic (1-tap GET using short-lived HMAC token, 60s expiry + replay check):
//   GET  https://script.google.com/macros/s/<ID>/exec?mode=panic&ts=<EPOCH_MS>&revoke=<DEV_ID>&actor=phone&sig=<HMAC_SHA256(SF_PANIC_KEY,"panic|ts|revoke|actor")>
// Uses LockService.getScriptLock(), constant-time HMAC equality, normalized UPPERCASE SF_REVOKED_DEVICES,
// and redacted SF_LAST_PANIC_AT / SF_PANIC_ACTOR audit properties.`;
  }

  async function sha256Hex(str) {
    const buf = await crypto.subtle.digest('SHA-256', te.encode(String(str)));
    return toHex(buf);
  }

  async function hashPinPBKDF2(pin, saltHex) {
    const salt = saltHex ? fromHex(saltHex) : crypto.getRandomValues(new Uint8Array(16));
    const km = await crypto.subtle.importKey('raw', te.encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, km, 256);
    return { salt: toHex(salt), hash: toHex(bits), alg: PIN_ALG };
  }

  async function setPin(pin) {
    const secSt = ensureSecState();
    const res = await hashPinPBKDF2(pin);
    secSt.pinSalt = res.salt;
    secSt.pinHash = res.hash;
    secSt.pinAlg = res.alg;
    await appendAudit('sec:pin_set', 'Updated PIN using salted PBKDF2-SHA256 (210k)');
    save();
    return res;
  }

  async function verifyPin(pin) {
    const secSt = ensureSecState();
    if (_lockoutUntil > Date.now()) {
      const waitSec = Math.ceil((_lockoutUntil - Date.now()) / 1000);
      return { ok: false, lockedOut: true, waitSec };
    }
    let ok = false;
    if (secSt.pinAlg === PIN_ALG && secSt.pinSalt) {
      const check = await hashPinPBKDF2(pin, secSt.pinSalt);
      ok = constantTimeHexEqual(check.hash, secSt.pinHash);
    } else if (secSt.pinHash) {
      // Legacy unsalted SHA-256 check with automatic PBKDF2 upgrade on success
      const leg = await sha256Hex(String(pin));
      ok = constantTimeHexEqual(leg, secSt.pinHash);
      if (ok) {
        const up = await hashPinPBKDF2(pin);
        secSt.pinSalt = up.salt;
        secSt.pinHash = up.hash;
        secSt.pinAlg = up.alg;
        await appendAudit('sec:pin_upgraded', 'Auto-upgraded legacy SHA-256 PIN to PBKDF2-SHA256 (210k)');
        save();
      }
    }
    if (ok) {
      _failCount = 0;
      _lockoutUntil = 0;
      await appendAudit('sec:pin_unlock', 'Unlocked app session');
      return { ok: true, lockedOut: false, waitSec: 0 };
    }
    _failCount++;
    if (_failCount >= 3) {
      const secs = Math.min(300, Math.pow(2, _failCount - 3) * 15);
      _lockoutUntil = Date.now() + secs * 1000;
      await appendAudit('sec:pin_lockout', `Failed attempt #${_failCount}; locked ${secs}s`);
    }
    return { ok: false, lockedOut: _lockoutUntil > Date.now(), waitSec: Math.max(0, Math.ceil((_lockoutUntil - Date.now()) / 1000)) };
  }

  async function deriveAesKey(passphrase, saltBytes) {
    const km = await crypto.subtle.importKey('raw', te.encode(String(passphrase)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: PBKDF2_ITERS, hash: 'SHA-256' },
      km,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  function checkIdleLock() {
    const secSt = ensureSecState();
    if (_unlockedSecrets && _lastUnlockTs && (Date.now() - _lastUnlockTs > secSt.autoLockMin * 60000)) {
      lockVault();
    }
  }

  function isVaultUnlocked() {
    checkIdleLock();
    return !!(_vaultPassKey && _unlockedSecrets);
  }

  function lockVault() {
    _vaultPassKey = null;
    _unlockedSecrets = null;
    _lastUnlockTs = 0;
  }

  async function persistVault(secretsObj, aesKey, saltBytes) {
    const secSt = ensureSecState();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, te.encode(JSON.stringify(secretsObj || {})));
    secSt.vault = { alg: 'AES-256-GCM', kdf: PIN_ALG, salt: toB64(saltBytes), iv: toB64(iv), ct: toB64(ct), updatedAt: new Date().toISOString() };
    save();
  }

  async function unlockVault(passphrase) {
    const secSt = ensureSecState();
    const pw = String(passphrase || '');
    if (pw.length < 6) throw new Error('Vault passphrase must be at least 6 characters.');
    if (!secSt.vault || !secSt.vault.ct) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await deriveAesKey(pw, salt);
      _vaultPassKey = { key, salt };
      _unlockedSecrets = {};
      _lastUnlockTs = Date.now();
      await persistVault(_unlockedSecrets, key, salt);
      await appendAudit('vault:created', 'Initialized AES-256-GCM connector vault');
      return { created: true, keys: [] };
    }
    const salt = fromB64(secSt.vault.salt);
    const iv = fromB64(secSt.vault.iv);
    const ct = fromB64(secSt.vault.ct);
    const key = await deriveAesKey(pw, salt);
    let plain;
    try {
      plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    } catch (_) {
      throw new Error('Incorrect vault passphrase (AES-GCM auth tag failed).');
    }
    _vaultPassKey = { key, salt };
    _unlockedSecrets = JSON.parse(td.decode(plain) || '{}');
    _lastUnlockTs = Date.now();
    await appendAudit('vault:unlocked', `Unlocked AES-256-GCM vault (${Object.keys(_unlockedSecrets).length} secret(s))`);
    return { created: false, keys: Object.keys(_unlockedSecrets) };
  }

  async function sealConnectorSecret(name, value) {
    if (!isVaultUnlocked()) throw new Error('Unlock the AES-256-GCM Vault first.');
    const k = String(name || '').trim();
    const v = String(value || '').trim();
    if (!k) throw new Error('Secret name is required.');
    if (!v) delete _unlockedSecrets[k];
    else _unlockedSecrets[k] = v;
    _lastUnlockTs = Date.now();
    await persistVault(_unlockedSecrets, _vaultPassKey.key, _vaultPassKey.salt);
    await appendAudit('vault:secret_updated', v ? `Sealed connector secret "${k}"` : `Removed secret "${k}"`);
    return Object.keys(_unlockedSecrets);
  }

  function getConnectorSecret(name) {
    if (!isVaultUnlocked()) return '';
    _lastUnlockTs = Date.now();
    return String(_unlockedSecrets[name] || '');
  }

  function listSealedKeyNames() {
    if (!isVaultUnlocked()) return [];
    return Object.keys(_unlockedSecrets);
  }

  async function purgePlaintextKeys() {
    if (!isVaultUnlocked()) throw new Error('Unlock the AES-256-GCM Vault first to safely migrate plaintext secrets.');
    let moved = 0;
    try {
      const gpw = localStorage.getItem('sf-gpw') || '';
      if (gpw) {
        _unlockedSecrets.sync_passphrase = gpw;
        localStorage.removeItem('sf-gpw');
        moved++;
      }
      const rawAi = localStorage.getItem('sf-ai');
      if (rawAi) {
        const parsed = JSON.parse(rawAi);
        if (parsed && parsed.key) {
          _unlockedSecrets.gemini_api_key = parsed.key;
          parsed.key = '';
          localStorage.setItem('sf-ai', JSON.stringify(parsed));
          if (typeof cfg === 'object' && cfg) cfg.key = '';
          moved++;
        }
      }
    } catch (_) {}
    if (moved) {
      await persistVault(_unlockedSecrets, _vaultPassKey.key, _vaultPassKey.salt);
      await appendAudit('sec:hardened', `Moved ${moved} plaintext localStorage secret(s) into AES-256-GCM vault`);
    } else {
      await appendAudit('sec:hardened', 'Checked localStorage: zero plaintext API/sync secrets remaining');
    }
    return moved;
  }

  async function appendAudit(action, detail) {
    const secSt = ensureSecState();
    const prevHash = secSt.auditChain.length ? secSt.auditChain[secSt.auditChain.length - 1].hash : (secSt.auditAnchor || 'GENESIS');
    const ts = new Date().toISOString();
    const cleanAct = String(action || 'event').slice(0, 48);
    const cleanDet = String(detail || '').slice(0, 220);
    const hash = await sha256Hex(`${prevHash}|${ts}|${cleanAct}|${cleanDet}`);
    const entry = { id: 'au_' + rid(), ts, d: logicalDay(), action: cleanAct, detail: cleanDet, prevHash, hash };
    secSt.auditChain.push(entry);
    if (secSt.auditChain.length > AUDIT_MAX) {
      const dropped = secSt.auditChain.shift();
      secSt.auditAnchor = dropped.hash;
    }
    return entry;
  }

  async function verifyAuditChain() {
    const secSt = ensureSecState();
    const chain = secSt.auditChain || [];
    let expectedPrev = secSt.auditAnchor || 'GENESIS';
    for (let i = 0; i < chain.length; i++) {
      const e = chain[i];
      if (!e || e.prevHash !== expectedPrev) {
        return { valid: false, count: chain.length, brokenAt: i, headHash: expectedPrev };
      }
      const recomputed = await sha256Hex(`${e.prevHash}|${e.ts}|${e.action}|${e.detail}`);
      if (!constantTimeHexEqual(recomputed, e.hash)) {
        return { valid: false, count: chain.length, brokenAt: i, headHash: expectedPrev };
      }
      expectedPrev = e.hash;
    }
    return { valid: true, count: chain.length, brokenAt: -1, headHash: expectedPrev };
  }

  async function signOrderEnvelope(order, secretKey, opts = {}) {
    const keyStr = String(secretKey || '');
    if (!keyStr) throw new Error('Signing secret required (unlock Vault and seal relay_hmac_key).');
    const secSt = ensureSecState();
    const dev = getDeviceId();
    const seq = (+secSt.relaySeq || 0) + 1;
    const commitSeq = () => {
      if ((+secSt.relaySeq || 0) < seq) {
        secSt.relaySeq = seq;
        save();
      }
    };
    if (opts.commitSeq !== false) commitSeq();
    const nonce = toHex(crypto.getRandomValues(new Uint8Array(12)));
    const ts = new Date().toISOString();
    const canonical = JSON.stringify({ order, ts, nonce, seq, dev, idempotencyKey: order && order.id ? order.id : nonce });
    const k = await crypto.subtle.importKey('raw', te.encode(keyStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', k, te.encode(canonical));
    return { payload: canonical, alg: 'HMAC-SHA256', ts, nonce, seq, dev, signature: toHex(sig), commitSeq };
  }

  function auditCurrentSetup() {
    const secSt = ensureSecState();
    let hasAiKeyLs = false, hasSyncPwLs = false, hasSyncTokLs = false;
    try {
      const aiObj = JSON.parse(localStorage.getItem('sf-ai') || '{}');
      hasAiKeyLs = !!(aiObj && aiObj.key);
      hasSyncPwLs = !!(localStorage.getItem('sf-gpw') || '');
      hasSyncTokLs = !!(localStorage.getItem('sf-stok') || '');
    } catch (_) {}
    const workerOk = typeof Worker === 'function' && typeof Blob === 'function';
    const af = (S.finance && S.finance.autoFund) || {};
    const broker = af.broker || 'paper';
    const findings = [
      {
        severity: 'high',
        title: 'Plaintext Browser State (localStorage)',
        detail: 'Primary app state (studyforge-v1) sits unencrypted in localStorage. Any XSS payload or compromised browser extension on this origin can read it.',
        fix: 'Keep backups encrypted (.sfenc) and never paste untrusted scripts into the browser console or untrusted extensions.'
      },
      {
        severity: (hasAiKeyLs || hasSyncPwLs) ? 'high' : 'ok',
        title: 'API & Sync Secret Exposure',
        detail: (hasAiKeyLs || hasSyncPwLs)
          ? `Plaintext secrets detected in localStorage (${[hasAiKeyLs ? 'sf-ai key' : '', hasSyncPwLs ? 'sf-gpw sync passphrase' : '', hasSyncTokLs ? 'sf-stok' : ''].filter(Boolean).join(', ')}).`
          : 'No Gemini API key or sync passphrase found in plaintext localStorage.',
        fix: (hasAiKeyLs || hasSyncPwLs)
          ? 'Unlock the AES-256-GCM Vault below and click "Harden Local Keys" to migrate secrets out of plaintext storage.'
          : 'Continue keeping live keys inside the encrypted vault or a backend secret manager.'
      },
      {
        severity: secSt.pinAlg === PIN_ALG ? 'ok' : (secSt.pinHash ? 'med' : 'med'),
        title: 'App PIN Derivation & Auto-Lock',
        detail: secSt.pinAlg === PIN_ALG
          ? `Salted PBKDF2-SHA256 (210,000 iterations) active with lockout backoff; vault auto-locks after ${secSt.autoLockMin} min.`
          : secSt.pinHash
            ? 'Legacy unsalted SHA-256 PIN detected. Unlock once or re-set PIN in Settings to auto-upgrade to PBKDF2-SHA256 (210k).'
            : 'No 4-digit app PIN set yet. Client-side PIN is convenience privacy (not cryptographic defense against devtools).',
        fix: 'Set a PIN in Settings → Sync & Backup and protect real broker credentials with hardware 2FA + Vault passphrase.'
      },
      {
        severity: workerOk ? 'ok' : 'med',
        title: 'Code Sandbox Execution Isolation',
        detail: workerOk
          ? 'Code Sandbox runs in an ephemeral Blob Web Worker (1,500ms timeout; zero access to DOM, localStorage, IndexedDB, or S).'
          : 'Web Worker unavailable; Code Sandbox falls back to main-thread execution.',
        fix: 'Prefer Web Worker isolation over main-thread eval/new Function.'
      },
      {
        severity: broker === 'paper' ? 'ok' : 'med',
        title: 'Broker Execution & Custody Separation (IBKR Canada)',
        detail: broker === 'paper'
          ? 'IBKR Paper Twin Sandbox active — zero real capital exposed.'
          : 'Interactive Brokers Canada Live Relay selected. Never store IBKR credentials or withdrawal-enabled keys inside a browser app.',
        fix: 'Run IBKR Client Portal Gateway on a dedicated headless VPS with trade-only credentials, IP allowlisting, and hardware 2FA.'
      },
      {
        severity: secSt.vault ? 'ok' : 'med',
        title: 'Encrypted Connector Vault (AES-256-GCM)',
        detail: secSt.vault
          ? `AES-256-GCM vault initialized (${isVaultUnlocked() ? 'unlocked in RAM' : 'locked at rest'}).`
          : 'Connector vault not initialized yet.',
        fix: 'Unlock with a strong passphrase (12+ chars) before sealing any relay or HMAC signing key.'
      }
    ];
    return findings;
  }

  return {
    PIN_ALG,
    PBKDF2_ITERS,
    constantTimeHexEqual,
    ensureSecState,
    hashPinPBKDF2,
    setPin,
    verifyPin,
    unlockVault,
    lockVault,
    isVaultUnlocked,
    sealConnectorSecret,
    getConnectorSecret,
    listSealedKeyNames,
    purgePlaintextKeys,
    appendAudit,
    verifyAuditChain,
    signOrderEnvelope,
    auditCurrentSetup,
    getDeviceId,
    setHostResetCode,
    engageEmergencyKillSwitch,
    disengageLockdown,
    applyRemoteSyncSecurityFlags,
    getAppsScriptKillSwitchSnippet
  };
})();

window.SFAutoFund = (() => {
  const BROKERS = Object.freeze({
    paper: {
      id: 'paper',
      name: 'IBKR Paper Twin Sandbox (DU-Account Sim)',
      assets: 'CAD/USD Stocks, ETFs, Options, Spot Forex',
      tradeApi: true,
      custody: 'Simulated (Zero Real Capital)',
      note: 'Zero real money at risk. Mirrors Interactive Brokers Canada sleeve logic, drift rebalancing, and hard circuit breakers.'
    },
    ibkr: {
      id: 'ibkr',
      name: 'Interactive Brokers Canada (Live Selective Sleeve Relay)',
      assets: 'CAD/USD Stocks, ETFs, Options, Spot Forex',
      tradeApi: true,
      custody: 'CIRO / CIPF Regulated Broker',
      note: 'Recommended production path: browser sends HMAC-signed intent to a headless VPS running IBKR Client Portal Gateway / IB Gateway.'
    }
  });

  const DEFAULT_SLEEVE = () => ([
    { ticker: 'XEQT', assetClass: 'ETF', targetPct: 50, price: 34, units: 0 },
    { ticker: 'VOO', assetClass: 'Equity ETF', targetPct: 25, price: 520, units: 0 },
    { ticker: 'CBIL', assetClass: 'T-Bill Cash', targetPct: 15, price: 50, units: 0 },
    { ticker: 'USD.CAD', assetClass: 'Forex', targetPct: 10, price: 1.38, units: 0 }
  ]);

  function ensureFundState() {
    S.finance = S.finance || {};
    const def = {
      enabled: false,
      killSwitch: false,
      broker: 'paper',
      rolloutPhase: 1,
      ibkrAccount: 'DU0000000',
      mode: 'approval', // 'approval' | 'auto_paper' | 'relay'
      relayUrl: '',
      fundCapital: 2500,
      paperCash: 2500,
      highWaterMark: 2500,
      reserveMonths: 3,
      enforceReserveFloor: false,
      maxOrderAmt: 500,
      maxDailyAmt: 1000,
      maxDrawdownPct: 12,
      rebalanceBandPct: 4,
      sleeve: DEFAULT_SLEEVE(),
      fundingTransfers: [],
      stagedOrders: [],
      orderHistory: [],
      dailyOutflow: {}
    };
    const af = Object.assign(def, S.finance.autoFund || {});
    if (!BROKERS[af.broker]) af.broker = 'paper';
    if (![1, 2, 3].includes(+af.rolloutPhase)) af.rolloutPhase = 1;
    af.rolloutPhase = +af.rolloutPhase;
    af.ibkrAccount = String(af.ibkrAccount || 'DU0000000');
    if (!['approval', 'auto_paper', 'relay'].includes(af.mode)) af.mode = 'approval';
    af.paperCash = Number.isFinite(+af.paperCash) ? +af.paperCash : 2500;
    af.fundCapital = Number.isFinite(+af.fundCapital) ? +af.fundCapital : 2500;
    af.highWaterMark = Math.max(1, +af.highWaterMark || af.paperCash || 2500);
    af.reserveMonths = Math.max(0, Math.min(12, +af.reserveMonths || 3));
    af.maxOrderAmt = Math.max(10, +af.maxOrderAmt || 500);
    af.maxDailyAmt = Math.max(af.maxOrderAmt, +af.maxDailyAmt || 1000);
    af.maxDrawdownPct = Math.max(1, Math.min(50, +af.maxDrawdownPct || 12));
    af.rebalanceBandPct = Math.max(0.5, Math.min(25, +af.rebalanceBandPct || 4));
    af.sleeve = Array.isArray(af.sleeve) && af.sleeve.length ? af.sleeve : DEFAULT_SLEEVE();
    af.fundingTransfers = Array.isArray(af.fundingTransfers) ? af.fundingTransfers : [];
    af.stagedOrders = Array.isArray(af.stagedOrders) ? af.stagedOrders : [];
    af.orderHistory = Array.isArray(af.orderHistory) ? af.orderHistory : [];
    af.dailyOutflow = af.dailyOutflow && typeof af.dailyOutflow === 'object' ? af.dailyOutflow : {};
    S.finance.autoFund = af;
    return af;
  }

  function sleeveEquity(af) {
    const a = af || ensureFundState();
    const holdingsVal = a.sleeve.reduce((s, row) => s + Math.max(0, +row.units || 0) * Math.max(0, +row.price || 0), 0);
    return Math.round((holdingsVal + Math.max(0, +a.paperCash || 0)) * 100) / 100;
  }

  function drawdownPct(af) {
    const a = af || ensureFundState();
    const eq = sleeveEquity(a);
    if (eq > a.highWaterMark) a.highWaterMark = eq;
    const hwm = Math.max(1, a.highWaterMark);
    return Math.round(Math.max(0, ((hwm - eq) / hwm) * 100) * 100) / 100;
  }

  function evaluateGuardrails() {
    const af = ensureFundState();
    const broker = BROKERS[af.broker] || BROKERS.paper;
    const eq = sleeveEquity(af);
    const dd = drawdownPct(af);
    const fin = S.finance || {};
    const liquidReserve = Math.max(0, +fin.cash || 0) + Math.max(0, +fin.savingsSaved || 0);
    const floorAmt = Math.max(0, +fin.monthlyBudget || 1500) * af.reserveMonths;
    const weightSum = Math.round(af.sleeve.reduce((s, x) => s + (+x.targetPct || 0), 0) * 100) / 100;
    const dKey = logicalDay();
    const usedToday = +af.dailyOutflow[dKey] || 0;

    if (dd >= af.maxDrawdownPct && !af.killSwitch) {
      af.killSwitch = true;
      if (window.SFSecurity) SFSecurity.appendAudit('fund:drawdown_halt', `Auto-engaged Kill Switch: drawdown ${dd}% >= ${af.maxDrawdownPct}%`);
    }

    const checks = [
      { id: 'kill', pass: !af.killSwitch, label: 'Kill Switch', detail: af.killSwitch ? 'HALTED — manual reset required' : 'Armed & Clear' },
      { id: 'weights', pass: Math.abs(weightSum - 100) < 0.05, label: 'Target Allocation Sum', detail: `${weightSum}% (must equal 100%)` },
      { id: 'drawdown', pass: dd < af.maxDrawdownPct, label: 'Max Drawdown Gate', detail: `${dd}% / ${af.maxDrawdownPct}% limit (HWM $${Math.round(af.highWaterMark).toLocaleString()})` },
      { id: 'reserve', pass: !af.enforceReserveFloor || liquidReserve >= floorAmt, label: 'Emergency Reserve Floor', detail: `$${Math.round(liquidReserve).toLocaleString()} vs $${Math.round(floorAmt).toLocaleString()} (${af.reserveMonths} mo)${af.enforceReserveFloor ? '' : ' · Advisory'}` },
      { id: 'daily', pass: usedToday < af.maxDailyAmt, label: 'Daily Order Cap', detail: `$${Math.round(usedToday).toLocaleString()} / $${Math.round(af.maxDailyAmt).toLocaleString()} today` },
      { id: 'broker', pass: true, label: 'Broker Execution Mode', detail: broker.tradeApi ? `${broker.name}` : `${broker.name} — Ticket-Only (No Public Trade API)` }
    ];
    const blocked = checks.filter(c => !c.pass);
    return {
      ok: blocked.length === 0,
      ticketOnly: !broker.tradeApi,
      equity: eq,
      drawdownPct: dd,
      weightSum,
      usedToday,
      remainingDaily: Math.max(0, af.maxDailyAmt - usedToday),
      checks,
      reasons: blocked.map(c => `${c.label}: ${c.detail}`)
    };
  }

  function computeRebalanceOrders() {
    const af = ensureFundState();
    const guard = evaluateGuardrails();
    if (!guard.ok) return { orders: [], guard };
    const eq = guard.equity;
    if (eq <= 0) return { orders: [], guard };
    const allowSet = new Set(af.sleeve.map(s => String(s.ticker || '').toUpperCase()));
    let budgetLeft = guard.remainingDaily;
    const orders = [];
    const anyHeld = af.sleeve.some(s => (+s.units || 0) > 0);

    af.sleeve.forEach(row => {
      const tk = String(row.ticker || '').toUpperCase();
      if (!tk || !allowSet.has(tk)) return;
      const price = Math.max(0.01, +row.price || 1);
      const curVal = Math.max(0, +row.units || 0) * price;
      const curPct = (curVal / eq) * 100;
      const targetVal = eq * ((+row.targetPct || 0) / 100);
      const diffVal = targetVal - curVal;
      const driftPct = Math.round((curPct - (+row.targetPct || 0)) * 100) / 100;

      const needsDeploy = !anyHeld && diffVal >= 25;
      const needsRebal = Math.abs(driftPct) >= af.rebalanceBandPct && Math.abs(diffVal) >= 25;
      if (!needsDeploy && !needsRebal) return;

      const side = diffVal > 0 ? 'BUY' : 'SELL';
      let estAmt = Math.min(Math.abs(diffVal), af.maxOrderAmt, budgetLeft);
      if (side === 'BUY') estAmt = Math.min(estAmt, Math.max(0, af.paperCash));
      if (estAmt < 10) return;

      const units = Math.round((estAmt / price) * 10000) / 10000;
      if (units <= 0) return;
      const roundedAmt = Math.round(units * price * 100) / 100;
      budgetLeft = Math.max(0, budgetLeft - roundedAmt);
      orders.push({
        id: 'ord_' + rid(),
        d: logicalDay(),
        ts: new Date().toISOString(),
        ticker: tk,
        assetClass: row.assetClass || 'ETF',
        side,
        units,
        price,
        estAmount: roundedAmt,
        driftPct,
        broker: af.broker,
        reason: needsDeploy ? `Initial target deployment (${row.targetPct}%)` : `Drift ${driftPct > 0 ? '+' : ''}${driftPct}% exceeds ±${af.rebalanceBandPct}% band`
      });
    });

    return { orders, guard };
  }

  function applyPaperOrder(af, order) {
    const row = af.sleeve.find(s => String(s.ticker || '').toUpperCase() === order.ticker);
    if (!row) return { ok: false, msg: 'Ticker not in allowlist.' };
    if (order.side === 'BUY') {
      if (af.paperCash < order.estAmount - 0.01) return { ok: false, msg: 'Insufficient sleeve cash.' };
      af.paperCash = Math.round((af.paperCash - order.estAmount) * 100) / 100;
      row.units = Math.round(((+row.units || 0) + order.units) * 10000) / 10000;
    } else {
      const sellUnits = Math.min(+row.units || 0, order.units);
      if (sellUnits <= 0) return { ok: false, msg: 'No units held to sell.' };
      const proceeds = Math.round(sellUnits * order.price * 100) / 100;
      row.units = Math.round(((+row.units || 0) - sellUnits) * 10000) / 10000;
      af.paperCash = Math.round((af.paperCash + proceeds) * 100) / 100;
      order.units = sellUnits;
      order.estAmount = proceeds;
    }
    const dKey = logicalDay();
    af.dailyOutflow[dKey] = Math.round(((+af.dailyOutflow[dKey] || 0) + order.estAmount) * 100) / 100;
    order.status = 'FILLED_PAPER';
    af.orderHistory.push(order);
    if (af.orderHistory.length > 120) af.orderHistory = af.orderHistory.slice(-120);
    drawdownPct(af);
    return { ok: true, msg: `Filled ${order.side} ${order.units} ${order.ticker} ($${order.estAmount.toFixed(2)})` };
  }

  async function runCycle({ executePaper = false, audit = true } = {}) {
    const af = ensureFundState();
    const { orders, guard } = computeRebalanceOrders();
    if (!guard.ok) {
      if (audit && window.SFSecurity) await SFSecurity.appendAudit('fund:cycle_blocked', guard.reasons.join('; '));
      return { ok: false, status: 'blocked', reasons: guard.reasons, staged: 0, filled: 0 };
    }
    if (!orders.length) {
      if (audit && window.SFSecurity) await SFSecurity.appendAudit('fund:cycle_noop', 'Portfolio within drift band; no orders needed.');
      return { ok: true, status: 'noop', staged: 0, filled: 0 };
    }
    let filled = 0, staged = 0;
    const autoPaper = executePaper || (af.mode === 'auto_paper' && af.broker === 'paper');
    for (const o of orders) {
      if (autoPaper && !guard.ticketOnly) {
        const res = applyPaperOrder(af, o);
        if (res.ok) filled++;
      } else {
        o.status = guard.ticketOnly ? 'MANUAL_TICKET' : 'STAGED_APPROVAL';
        af.stagedOrders.push(o);
        staged++;
      }
    }
    if (af.stagedOrders.length > 40) af.stagedOrders = af.stagedOrders.slice(-40);
    if (audit && window.SFSecurity) {
      await SFSecurity.appendAudit('fund:cycle_ran', `Broker=${af.broker} mode=${af.mode} filled=${filled} staged=${staged}`);
    }
    return { ok: true, status: filled ? 'filled' : 'staged', filled, staged };
  }

  async function approveStagedOrder(orderId) {
    const af = ensureFundState();
    const idx = af.stagedOrders.findIndex(o => o.id === orderId);
    if (idx < 0) return { ok: false, msg: 'Order not found.' };
    const guard = evaluateGuardrails();
    if (!guard.ok) return { ok: false, msg: guard.reasons[0] || 'Blocked by guardrails.' };
    const order = af.stagedOrders.splice(idx, 1)[0];
    const broker = BROKERS[af.broker] || BROKERS.paper;
    if (!broker.tradeApi) {
      order.status = 'TICKET_CONFIRMED_MANUAL';
      af.orderHistory.push(order);
      if (window.SFSecurity) await SFSecurity.appendAudit('fund:ticket_logged', `Manual IBKR ticket confirmed: ${order.side} ${order.ticker} $${order.estAmount}`);
      return { ok: true, msg: `Logged manual ticket for ${order.ticker}. Execute in IBKR Client Portal.` };
    }
    // If relay mode with live IBKR target, require Vault unlock + relay_hmac_key + Relay URL and dispatch signed POST
    if (af.broker === 'ibkr' && af.mode === 'relay') {
      if (!af.relayUrl) {
        af.stagedOrders.unshift(order);
        return { ok: false, msg: 'Set your VPS Relay URL (e.g. https://.../ibkr/orders) and Save Config first.' };
      }
      const hmacKey = (window.SFSecurity && SFSecurity.isVaultUnlocked()) ? SFSecurity.getConnectorSecret('relay_hmac_key') : '';
      if (!hmacKey) {
        af.stagedOrders.unshift(order);
        return { ok: false, msg: 'Unlock AES-256-GCM Vault and seal `relay_hmac_key` before live relay dispatch.' };
      }
      const env = await SFSecurity.signOrderEnvelope(order, hmacKey, { commitSeq: false });
      order.signed = true;
      order.sigPrefix = env.signature.slice(0, 12);
      try {
        const resp = await fetch(af.relayUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payload: env.payload, signature: env.signature })
        });
        if (typeof env.commitSeq === 'function') env.commitSeq();
        const rj = await resp.json().catch(() => ({}));
        if (resp.status === 423 && window.SFSecurity) {
          await SFSecurity.engageEmergencyKillSwitch('IBKR VPS Relay', rj.blocked || 'Relay Kill Switch latched', { fullFreeze: false });
          af.stagedOrders.unshift(order);
          return { ok: false, msg: `Blocked by VPS Relay (${rj.blocked || 423})` };
        }
        if (!resp.ok || !rj.ok) {
          af.stagedOrders.unshift(order);
          return { ok: false, msg: rj.error || `Relay rejected order (HTTP ${resp.status})` };
        }
        order.status = 'DISPATCHED_IBKR_RELAY';
        af.orderHistory.push(order);
        if (af.orderHistory.length > 120) af.orderHistory = af.orderHistory.slice(-120);
        if (window.SFSecurity) await SFSecurity.appendAudit('fund:relay_dispatched', `${order.side} ${order.ticker} $${order.estAmount.toFixed(2)} [HMAC ${order.sigPrefix}]`);
        return { ok: true, msg: `Signed order dispatched to IBKR VPS Relay (${order.ticker})` };
      } catch (err) {
        af.stagedOrders.unshift(order);
        return { ok: false, msg: `Relay unreachable (${err && err.message ? err.message : 'network error'}) — order kept staged.` };
      }
    }
    const res = applyPaperOrder(af, order);
    if (window.SFSecurity) {
      await SFSecurity.appendAudit('fund:order_approved', `${res.msg}${order.signed ? ' [HMAC ' + order.sigPrefix + ']' : ''}`);
    }
    return res;
  }

  function rejectStagedOrder(orderId) {
    const af = ensureFundState();
    af.stagedOrders = af.stagedOrders.filter(o => o.id !== orderId);
    if (window.SFSecurity) SFSecurity.appendAudit('fund:order_rejected', `Rejected staged order ${orderId}`);
  }

  function recordFundingTransfer({ method = 'Interac e-Transfer -> Broker', amount = 0, brokerRef = '' } = {}) {
    const af = ensureFundState();
    const amt = Math.round(Math.max(0, +amount || 0) * 100) / 100;
    if (amt <= 0) return { ok: false, msg: 'Enter a positive deposit amount.' };
    const rec = {
      id: 'dep_' + rid(),
      d: logicalDay(),
      method: String(method || 'Interac e-Transfer -> Broker'),
      amount: amt,
      broker: af.broker,
      brokerRef: String(brokerRef || 'DIRECT-' + rid().toUpperCase()),
      status: af.broker === 'paper' ? 'CREDITED_PAPER' : 'LOGGED_EXTERNAL'
    };
    af.fundingTransfers.push(rec);
    if (af.fundingTransfers.length > 80) af.fundingTransfers = af.fundingTransfers.slice(-80);
    af.paperCash = Math.round((af.paperCash + amt) * 100) / 100;
    af.fundCapital = Math.round((af.fundCapital + amt) * 100) / 100;
    if (sleeveEquity(af) > af.highWaterMark) af.highWaterMark = sleeveEquity(af);
    if (window.SFSecurity) SFSecurity.appendAudit('fund:deposit_logged', `${rec.method} $${amt.toFixed(2)} ref=${rec.brokerRef}`);
    return { ok: true, rec };
  }

  async function checkRelayHealth() {
    const af = ensureFundState();
    const base = String(af.relayUrl || '').trim().replace(/\/orders\/?$/, '');
    if (!base) return { ok: false, msg: 'Enter VPS Relay URL first.' };
    const healthUrl = /\/health$/.test(base) ? base : `${base}/health`;
    try {
      const r = await fetch(healthUrl, { method: 'GET' });
      const j = await r.json().catch(() => ({}));
      if (r.status === 423) return { ok: false, msg: `Relay latched CLOSED (${j.blocked || 'Kill Switch'})` };
      if (!r.ok) return { ok: false, msg: `HTTP ${r.status}` };
      return { ok: true, msg: `Online · Account ${j.account || '—'} · Cap $${j.maxOrderCad || '—'}` };
    } catch (e) {
      return { ok: false, msg: 'Unreachable: ' + (e && e.message ? e.message : 'network') };
    }
  }

  return {
    BROKERS,
    ensureFundState,
    sleeveEquity,
    drawdownPct,
    evaluateGuardrails,
    computeRebalanceOrders,
    runCycle,
    approveStagedOrder,
    rejectStagedOrder,
    recordFundingTransfer,
    checkRelayHealth
  };
})();
