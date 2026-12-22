/**
 * Interactive Brokers Canada (IBKR) — Hardened Headless VPS Trade-Only Relay Template
 * Run on a dedicated private Linux VPS behind Tailscale + Caddy + IBKR Client Portal Gateway.
 * NEVER run inside the browser; NEVER grant withdrawal permissions on IBKR API credentials.
 *
 * Environment variables (/etc/studyforge/relay.env):
 *   PORT                   = 8787
 *   RELAY_HMAC_SECRET      = shared secret sealed in Study Forge's AES-256-GCM Vault (relay_hmac_key)
 *   APPS_SCRIPT_STATUS_URL = your Apps Script GET ?mode=status endpoint to check SF_KILL_SWITCH remotely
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
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_STATUS_URL || '';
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
const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// TTL-evicting nonce Map<nonce, expiresAtMs> (never flushes valid nonces on burst)
const seenNonces = new Map();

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
      spendLedger: (parsed && Array.isArray(parsed.spendLedger)) ? parsed.spendLedger : []
    };
  } catch (_) {
    return { idempotency: {}, spendLedger: [] };
  }
}

const relayState = loadState();

function pruneState(now = Date.now()) {
  let dirty = false;
  for (const [k, v] of Object.entries(relayState.idempotency)) {
    if (!v || !Number.isFinite(v.ts) || now - v.ts > IDEMPOTENCY_TTL_MS) {
      delete relayState.idempotency[k];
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
  const sum = relayState.spendLedger.reduce((acc, x) => acc + Math.max(0, +x.amount || 0), 0);
  return Math.round(sum * 100) / 100;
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

function evictExpiredNonces(now = Date.now()) {
  for (const [nonce, exp] of seenNonces.entries()) {
    if (exp <= now) seenNonces.delete(nonce);
  }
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

async function isKilledRemotely() {
  if (fs.existsSync(KILL_FILE)) return 'HOST_SENTINEL_FILE';
  const pollUrl = buildStatusPollUrl(APPS_SCRIPT_URL);
  if (!pollUrl) return '';
  try {
    const res = await fetch(pollUrl, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-store' },
      signal: AbortSignal.timeout(4000)
    });
    const j = await res.json();
    if (j && (j.killSwitch || j.fullFreeze)) return 'APPS_SCRIPT_KILL_SWITCH';
  } catch (_) {
    // Fail-closed: if Apps Script status cannot be verified, block live orders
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

  // 1. Fail-closed Kill Switch check (local VPS sentinel + Apps Script remote status latch)
  const killReason = await isKilledRemotely();
  if (killReason) {
    appendAudit({ event: 'order_blocked', httpStatus: 423, blockedReason: killReason });
    sendJson(res, 423, { ok: false, blocked: killReason });
    return;
  }

  // 2. Verify HMAC-SHA256 envelope & TTL-evicting replay protection
  if (!HMAC_SECRET || !body.payload || !body.signature) {
    appendAudit({ event: 'order_rejected', httpStatus: 401, blockedReason: 'MISSING_HMAC_AUTH' });
    sendJson(res, 401, { ok: false, error: 'Missing HMAC auth' });
    return;
  }
  const expectedSig = crypto.createHmac('sha256', HMAC_SECRET).update(body.payload).digest('hex');
  if (!timingSafeHexEqual(expectedSig, body.signature)) {
    appendAudit({ event: 'order_rejected', httpStatus: 403, blockedReason: 'INVALID_HMAC_SIGNATURE' });
    sendJson(res, 403, { ok: false, error: 'Invalid HMAC signature' });
    return;
  }

  let env;
  try { env = JSON.parse(body.payload); } catch (_) {
    appendAudit({ event: 'order_rejected', httpStatus: 400, blockedReason: 'BAD_ENVELOPE' });
    sendJson(res, 400, { ok: false, error: 'Bad envelope' });
    return;
  }

  const now = Date.now();
  evictExpiredNonces(now);

  const ord = env.order || {};
  const ticker = String(ord.ticker || '').toUpperCase();
  const side = String(ord.side || 'BUY').toUpperCase();
  const estAmt = Math.round((+ord.estAmount || 0) * 100) / 100;
  const nonce = String(env.nonce || '').trim();
  const idempotencyKey = String(env.idempotencyKey || '').trim();

  const ageMs = Math.abs(now - Date.parse(env.ts || 0));
  if (!nonce || !Number.isFinite(ageMs) || ageMs > 120000 || seenNonces.has(nonce)) {
    appendAudit({ event: 'order_rejected', idempotencyKey, ticker, side, amount: estAmt, httpStatus: 409, blockedReason: 'STALE_OR_REPLAYED_NONCE' });
    sendJson(res, 409, { ok: false, error: 'Stale or replayed nonce' });
    return;
  }
  if (seenNonces.size >= MAX_NONCES) {
    appendAudit({ event: 'order_rejected', idempotencyKey, ticker, side, amount: estAmt, httpStatus: 429, blockedReason: 'NONCE_CACHE_FULL' });
    sendJson(res, 429, { ok: false, error: 'Rate limit: nonce window full' });
    return;
  }
  seenNonces.set(nonce, now + NONCE_TTL_MS);

  // 3. Validate & check persistent idempotency store across restarts
  if (!/^[A-Za-z0-9_.:-]{6,128}$/.test(idempotencyKey)) {
    appendAudit({ event: 'order_rejected', idempotencyKey, ticker, side, amount: estAmt, httpStatus: 400, blockedReason: 'INVALID_IDEMPOTENCY_KEY' });
    sendJson(res, 400, { ok: false, error: 'Missing or invalid idempotencyKey' });
    return;
  }
  pruneState(now);
  const existing = relayState.idempotency[idempotencyKey];
  if (existing && existing.response) {
    appendAudit({ event: 'order_deduplicated', idempotencyKey, ticker, side, amount: estAmt, httpStatus: existing.status || 200 });
    sendJson(res, existing.status || 200, Object.assign({}, existing.response, { deduplicated: true }));
    return;
  }

  // 4. Server-side hard risk validation: allowlist, per-order cap, and rolling 24h CAD notional cap
  if (!ALLOWED_TICKERS.has(ticker) || !Number.isFinite(estAmt) || estAmt <= 0 || estAmt > MAX_ORDER_CAD) {
    appendAudit({ event: 'order_blocked', idempotencyKey, ticker, side, amount: estAmt, httpStatus: 422, blockedReason: 'ALLOWLIST_OR_ORDER_CAP' });
    sendJson(res, 422, { ok: false, error: 'Order blocked by server-side allowlist or max order cap' });
    return;
  }

  const used24h = rolling24hSpend(now);
  if (used24h + estAmt > MAX_DAILY_CAD) {
    appendAudit({ event: 'order_blocked', idempotencyKey, ticker, side, amount: estAmt, httpStatus: 422, blockedReason: 'DAILY_CAP_EXCEEDED' });
    sendJson(res, 422, {
      ok: false,
      error: `Order blocked by rolling 24h CAD cap ($${used24h.toFixed(2)} + $${estAmt.toFixed(2)} > $${MAX_DAILY_CAD.toFixed(2)})`
    });
    return;
  }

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

server.listen(PORT, '127.0.0.1', () => {
  console.log(`IBKR relay listening on 127.0.0.1:${PORT} (maxOrder=$${MAX_ORDER_CAD}, maxDaily24h=$${MAX_DAILY_CAD})`);
});
