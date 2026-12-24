/**
 * Interactive Brokers Canada (IBKR) — Hardened Headless VPS Trade-Only Relay Template
 * Run on a dedicated private Linux VPS behind Tailscale + Caddy + IBKR Client Portal Gateway.
 * NEVER run inside the browser; NEVER grant withdrawal permissions on IBKR API credentials.
 *
 * Environment variables (/etc/studyforge/relay.env):
 *   PORT                   = 8787
 *   RELAY_HMAC_SECRET      = shared secret sealed in Study Forge's AES-256-GCM Vault (relay_hmac_key)
 *   KILL_SWITCH_STATUS_URL = optional GET ?mode=status endpoint for the Study Forge kill switch
 *   HOST_KILL_FILE         = /etc/studyforge/HOST_KILL_SWITCH
 *   IBKR_GATEWAY_URL       = https://127.0.0.1:5000/v1/api
 *   IBKR_ACCOUNT_ID        = DU... (Paper) or U... (Live)
 *   MAX_ORDER_CAD          = 500
 *   MAX_DAILY_CAD          = 1000
 *   ALLOWED_TICKERS        = XEQT,VOO,CBIL,USD.CAD
 *   RELAY_STATE_FILE       = /var/lib/studyforge/relay-state.json
 *   RELAY_AUDIT_LOG        = /var/log/studyforge/ibkr-audit.jsonl
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PORT = +(process.env.PORT || 8787);
const HMAC_SECRET = process.env.RELAY_HMAC_SECRET || '';
function killSwitchStatusUrl() {
  return process.env.KILL_SWITCH_STATUS_URL || process.env.APPS_SCRIPT_STATUS_URL || '';
}

function isAppsScriptHost(rawUrl) {
  try {
    const host = new URL(String(rawUrl || '')).hostname.toLowerCase();
    return host === 'script.google.com' || host.endsWith('.script.google.com') || host.includes('script.googleusercontent.com');
  } catch (_) {
    return /script\.google(?:usercontent)?\.com/i.test(String(rawUrl || ''));
  }
}
const KILL_FILE = process.env.HOST_KILL_FILE || '/etc/studyforge/HOST_KILL_SWITCH';
const IBKR_GATEWAY_URL = (process.env.IBKR_GATEWAY_URL || 'https://127.0.0.1:5000/v1/api').replace(/\/+$/, '');
const IBKR_ACCOUNT_ID = process.env.IBKR_ACCOUNT_ID || '';
const MAX_ORDER_CAD = Math.max(1, +(process.env.MAX_ORDER_CAD || 500));
const MAX_DAILY_CAD = Math.max(MAX_ORDER_CAD, +(process.env.MAX_DAILY_CAD || 1000));
const STATE_FILE = process.env.RELAY_STATE_FILE || '/var/lib/studyforge/relay-state.json';
const AUDIT_LOG_FILE = process.env.RELAY_AUDIT_LOG || '/var/log/studyforge/ibkr-audit.jsonl';
const ALLOWED_TICKERS = new Set(
  String(process.env.ALLOWED_TICKERS || 'XEQT,VOO,CBIL,USD.CAD')
    .split(',')
    .map(s => s.trim().toUpperCase())
    .filter(Boolean)
);

const NONCE_TTL_MS = 5 * 60 * 1000;
const MAX_NONCES = 10000;
export const MAX_SKEW_MS = 45 * 1000;
const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function ensureSafeLogPath(filePath) {
  const resolved = path.resolve(filePath);
  if (resolved.startsWith('/var/www' + path.sep) || resolved === '/var/www') {
    throw new Error('RELAY_AUDIT_LOG must reside outside /var/www web root');
  }
  return resolved;
}

const SAFE_AUDIT_LOG = ensureSafeLogPath(AUDIT_LOG_FILE);

function writeFileAtomicSync(targetPath, utf8Content) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'w', 0o600);
    fs.writeFileSync(fd, utf8Content, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    if (fd !== null) { try { fs.closeSync(fd); } catch (_) {} }
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_) {}
    throw err;
  }
}

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      idempotency: (parsed && parsed.idempotency && typeof parsed.idempotency === 'object') ? parsed.idempotency : {},
      spendLedger: (parsed && Array.isArray(parsed.spendLedger)) ? parsed.spendLedger : [],
      nonces: (parsed && parsed.nonces && typeof parsed.nonces === 'object') ? parsed.nonces : {},
      lastSeq: (parsed && parsed.lastSeq && typeof parsed.lastSeq === 'object') ? parsed.lastSeq : {}
    };
  } catch (_) {
    return { idempotency: {}, spendLedger: [], nonces: {}, lastSeq: {} };
  }
}

const relayState = loadState();

function pruneState(now = Date.now()) {
  let dirty = false;
  if (!relayState.nonces || typeof relayState.nonces !== 'object') relayState.nonces = {};
  if (!relayState.lastSeq || typeof relayState.lastSeq !== 'object') relayState.lastSeq = {};
  for (const [k, v] of Object.entries(relayState.idempotency)) {
    if (!v || !Number.isFinite(v.ts) || now - v.ts > IDEMPOTENCY_TTL_MS) {
      delete relayState.idempotency[k];
      dirty = true;
    }
  }
  for (const [n, exp] of Object.entries(relayState.nonces)) {
    if (!Number.isFinite(+exp) || +exp <= now) {
      delete relayState.nonces[n];
      dirty = true;
    }
  }
  const before = relayState.spendLedger.length;
  relayState.spendLedger = relayState.spendLedger.filter(
    x => x && Number.isFinite(x.ts) && Number.isFinite(x.amount) && now - x.ts < DAY_MS
  );
  if (relayState.spendLedger.length !== before) dirty = true;
  return dirty;
}

export function computeRolling24hSpend(spendLedger, now = Date.now()) {
  const sum = (Array.isArray(spendLedger) ? spendLedger : [])
    .filter(x => x && Number.isFinite(x.ts) && Number.isFinite(x.amount) && now - x.ts < DAY_MS)
    .reduce((acc, x) => acc + Math.max(0, +x.amount || 0), 0);
  return Math.round(sum * 100) / 100;
}

export function validateSignedOrderEnvelope({
  body,
  hmacSecret,
  state,
  now = Date.now(),
  allowedTickers = ALLOWED_TICKERS,
  maxOrderCad = MAX_ORDER_CAD,
  maxDailyCad = MAX_DAILY_CAD,
  maxSkewMs = MAX_SKEW_MS
}) {
  if (!hmacSecret || !body || typeof body.payload !== 'string' || typeof body.signature !== 'string') {
    return { ok: false, status: 401, reason: 'MISSING_HMAC_AUTH', error: 'Missing HMAC auth' };
  }
  const expectedSig = crypto.createHmac('sha256', hmacSecret).update(body.payload).digest('hex');
  if (!timingSafeHexEqual(expectedSig, body.signature)) {
    return { ok: false, status: 403, reason: 'INVALID_HMAC_SIGNATURE', error: 'Invalid HMAC signature' };
  }
  let env;
  try { env = JSON.parse(body.payload); } catch (_) {
    return { ok: false, status: 400, reason: 'BAD_ENVELOPE', error: 'Bad envelope' };
  }
  if (!env || typeof env !== 'object') {
    return { ok: false, status: 400, reason: 'BAD_ENVELOPE', error: 'Bad envelope' };
  }
  const ord = env.order || {};
  const ticker = String(ord.ticker || '').toUpperCase();
  const side = String(ord.side || 'BUY').toUpperCase();
  const estAmt = Math.round((+ord.estAmount || 0) * 100) / 100;
  const nonce = String(env.nonce || '').trim();
  const idempotencyKey = String(env.idempotencyKey || '').trim();
  const dev = String(env.dev || '').trim();
  const seq = env.seq != null ? Number(env.seq) : null;

  const nonces = state.nonces || (state.nonces = {});
  const lastSeq = state.lastSeq || (state.lastSeq = {});
  for (const [k, exp] of Object.entries(nonces)) {
    if (!Number.isFinite(+exp) || +exp <= now) delete nonces[k];
  }

  const parsedTs = typeof env.ts === 'string' ? Date.parse(env.ts) : NaN;
  const ageMs = Number.isFinite(parsedTs) ? Math.abs(now - parsedTs) : NaN;
  if (!nonce || !Number.isFinite(ageMs) || ageMs > maxSkewMs || Object.prototype.hasOwnProperty.call(nonces, nonce)) {
    return { ok: false, status: 409, reason: 'STALE_OR_REPLAYED_NONCE', error: 'Stale or replayed nonce', idempotencyKey, ticker, side, estAmt };
  }
  if (dev && seq !== null) {
    if (!Number.isInteger(seq) || seq <= (+lastSeq[dev] || 0)) {
      return { ok: false, status: 409, reason: 'NON_MONOTONIC_SEQ', error: 'Sequence counter rejected (replay or out-of-order)', idempotencyKey, ticker, side, estAmt };
    }
  }
  if (Object.keys(nonces).length >= MAX_NONCES) {
    return { ok: false, status: 429, reason: 'NONCE_CACHE_FULL', error: 'Rate limit: nonce window full', idempotencyKey, ticker, side, estAmt };
  }
  if (!/^[A-Za-z0-9_.:-]{6,128}$/.test(idempotencyKey)) {
    return { ok: false, status: 400, reason: 'INVALID_IDEMPOTENCY_KEY', error: 'Missing or invalid idempotencyKey', idempotencyKey, ticker, side, estAmt };
  }
  const existing = state.idempotency && state.idempotency[idempotencyKey];
  if (existing && existing.response) {
    nonces[nonce] = now + NONCE_TTL_MS;
    if (dev && seq !== null) lastSeq[dev] = seq;
    return { ok: true, status: existing.status || 200, deduplicated: true, response: Object.assign({}, existing.response, { deduplicated: true }), idempotencyKey, ticker, side, estAmt };
  }
  if (!allowedTickers.has(ticker) || !Number.isFinite(estAmt) || estAmt <= 0 || estAmt > maxOrderCad) {
    return { ok: false, status: 422, reason: 'ALLOWLIST_OR_ORDER_CAP', error: 'Order blocked by server-side allowlist or max order cap', idempotencyKey, ticker, side, estAmt };
  }
  const used24h = computeRolling24hSpend(state.spendLedger, now);
  if (used24h + estAmt > maxDailyCad) {
    return {
      ok: false,
      status: 422,
      reason: 'DAILY_CAP_EXCEEDED',
      error: `Order blocked by rolling 24h CAD cap ($${used24h.toFixed(2)} + $${estAmt.toFixed(2)} > $${maxDailyCad.toFixed(2)})`,
      idempotencyKey, ticker, side, estAmt
    };
  }
  nonces[nonce] = now + NONCE_TTL_MS;
  if (dev && seq !== null) lastSeq[dev] = seq;
  return { ok: true, status: 200, deduplicated: false, used24h, idempotencyKey, ticker, side, estAmt };
}

function saveState() {
  try {
    pruneState();
    writeFileAtomicSync(STATE_FILE, JSON.stringify(relayState));
  } catch (err) {
    console.error('Failed to persist relay state:', err && err.message ? err.message : err);
  }
}

function rolling24hSpend(now = Date.now()) {
  pruneState(now);
  return computeRolling24hSpend(relayState.spendLedger, now);
}

// Structured, redaction-safe JSONL audit log (never logs HMAC secrets, signatures, tokens, or auth headers)
function appendAudit(entry) {
  try {
    fs.mkdirSync(path.dirname(SAFE_AUDIT_LOG), { recursive: true });
    const clean = {
      ts: new Date().toISOString(),
      event: String(entry.event || 'order_event'),
      idempotencyKey: entry.idempotencyKey ? String(entry.idempotencyKey).slice(0, 128) : '',
      ticker: entry.ticker ? String(entry.ticker).toUpperCase().slice(0, 24) : '',
      side: entry.side ? String(entry.side).toUpperCase().slice(0, 8) : '',
      amount: Number.isFinite(+entry.amount) ? Math.round(+entry.amount * 100) / 100 : 0,
      httpStatus: +entry.httpStatus || 0,
      blockedReason: entry.blockedReason ? String(entry.blockedReason).slice(0, 120) : ''
    };
    fs.appendFileSync(SAFE_AUDIT_LOG, JSON.stringify(clean) + '\n', { encoding: 'utf8', mode: 0o600 });
  } catch (_) {}
}

function timingSafeHexEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function buildStatusPollUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has('mode')) u.searchParams.set('mode', 'status');
    return u.toString();
  } catch (_) {
    return rawUrl;
  }
}

export async function isKilledRemotely() {
  const killFile = process.env.HOST_KILL_FILE || KILL_FILE;
  if (fs.existsSync(killFile)) return 'HOST_SENTINEL_FILE';
  const raw = killSwitchStatusUrl();
  if (!raw) return '';
  if (isAppsScriptHost(raw)) return 'KILL_SWITCH_UNVERIFIABLE';
  const pollUrl = buildStatusPollUrl(raw);
  if (!pollUrl) return '';
  try {
    const res = await fetch(pollUrl, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-store' },
      signal: AbortSignal.timeout(4000)
    });
    const j = await res.json();
    if (j && (j.killSwitch || j.fullFreeze)) return 'REMOTE_KILL_SWITCH';
  } catch (_) {
    // Fail-closed: if the configured status poll cannot be verified, block live orders
    return 'KILL_SWITCH_UNVERIFIABLE';
  }
  return '';
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
  } catch (_) {
    sendJson(res, 400, { ok: false, error: 'Bad URL' });
    return;
  }

  if (req.method === 'GET' && pathname === '/ibkr/health') {
    const killReason = await isKilledRemotely();
    const used24h = rolling24hSpend();
    sendJson(res, killReason ? 423 : 200, {
      ok: !killReason,
      blocked: killReason || null,
      account: IBKR_ACCOUNT_ID || 'UNSET',
      maxOrderCad: MAX_ORDER_CAD,
      maxDailyCad: MAX_DAILY_CAD,
      rolling24hUsedCad: used24h,
      remainingDailyCad: Math.max(0, Math.round((MAX_DAILY_CAD - used24h) * 100) / 100),
      allowedTickers: [...ALLOWED_TICKERS],
      ts: new Date().toISOString()
    });
    return;
  }

  if (req.method !== 'POST' || pathname !== '/ibkr/orders') {
    sendJson(res, 404, { ok: false, error: 'Not found' });
    return;
  }

  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 32768) {
      appendAudit({ event: 'order_rejected', httpStatus: 413, blockedReason: 'PAYLOAD_TOO_LARGE' });
      sendJson(res, 413, { ok: false, error: 'Payload too large' });
      return;
    }
  }

  let body;
  try { body = JSON.parse(raw); } catch (_) {
    appendAudit({ event: 'order_rejected', httpStatus: 400, blockedReason: 'BAD_JSON' });
    sendJson(res, 400, { ok: false, error: 'Bad JSON' });
    return;
  }

  // 1. Fail-closed Kill Switch check (local VPS sentinel + optional remote status latch)
  const killReason = await isKilledRemotely();
  if (killReason) {
    appendAudit({ event: 'order_blocked', httpStatus: 423, blockedReason: killReason });
    sendJson(res, 423, { ok: false, blocked: killReason });
    return;
  }

  // 2-4. Verify HMAC-SHA256 envelope, persisted nonce + monotonic sequence, idempotency, allowlist, and caps
  const now = Date.now();
  pruneState(now);
  const check = validateSignedOrderEnvelope({
    body,
    hmacSecret: HMAC_SECRET,
    state: relayState,
    now,
    allowedTickers: ALLOWED_TICKERS,
    maxOrderCad: MAX_ORDER_CAD,
    maxDailyCad: MAX_DAILY_CAD,
    maxSkewMs: MAX_SKEW_MS
  });
  if (!check.ok) {
    appendAudit({ event: check.status === 422 ? 'order_blocked' : 'order_rejected', idempotencyKey: check.idempotencyKey, ticker: check.ticker, side: check.side, amount: check.estAmt, httpStatus: check.status, blockedReason: check.reason });
    sendJson(res, check.status, { ok: false, error: check.error });
    return;
  }
  const { idempotencyKey, ticker, side, estAmt } = check;
  if (check.deduplicated) {
    saveState();
    appendAudit({ event: 'order_deduplicated', idempotencyKey, ticker, side, amount: estAmt, httpStatus: check.status });
    sendJson(res, check.status, check.response);
    return;
  }
  const used24h = check.used24h;

  // 5. Forward validated order to local IBKR Client Portal Gateway:
  // Map ticker -> contract conid cleanly before turning on real capital.
  // POST `${IBKR_GATEWAY_URL}/iserver/account/${IBKR_ACCOUNT_ID}/orders`
  const responseBody = {
    ok: true,
    gatewayConfigured: !!IBKR_ACCOUNT_ID && !!IBKR_GATEWAY_URL,
    idempotencyKey,
    accepted: ticker,
    side,
    estAmount: estAmt,
    rolling24hUsedCad: Math.round((used24h + estAmt) * 100) / 100,
    maxDailyCad: MAX_DAILY_CAD
  };

  relayState.idempotency[idempotencyKey] = { ts: now, status: 200, response: responseBody };
  relayState.spendLedger.push({ ts: now, amount: estAmt, idempotencyKey, ticker });
  saveState();
  appendAudit({ event: 'order_accepted', idempotencyKey, ticker, side, amount: estAmt, httpStatus: 200 });

  sendJson(res, 200, responseBody);
});

server.headersTimeout = 10000;
server.requestTimeout = 15000;
server.keepAliveTimeout = 5000;
server.maxHeadersCount = 64;

if (!process.env.SF_TEST_IMPORT) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`IBKR relay listening on 127.0.0.1:${PORT} (maxOrder=$${MAX_ORDER_CAD}, maxDaily24h=$${MAX_DAILY_CAD}, skew=±${MAX_SKEW_MS / 1000}s)`);
  });
}
