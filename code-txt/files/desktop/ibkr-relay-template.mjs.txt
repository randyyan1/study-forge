/**
 * Interactive Brokers Canada (IBKR) — Headless VPS Trade-Only Relay Template
 * Run on a dedicated private Linux VPS behind Tailscale + Caddy + IBKR Client Portal Gateway.
 * NEVER run inside the browser; NEVER grant withdrawal permissions on IBKR API credentials.
 *
 * Environment variables (/etc/studyforge/relay.env):
 *   PORT                   = 8787
 *   RELAY_HMAC_SECRET      = shared secret sealed in Study Forge's AES-256-GCM Vault (relay_hmac_key)
 *   APPS_SCRIPT_STATUS_URL = your Apps Script GET ?status endpoint to check SF_KILL_SWITCH remotely
 *   HOST_KILL_FILE         = /etc/studyforge/HOST_KILL_SWITCH
 *   IBKR_GATEWAY_URL       = https://127.0.0.1:5000/v1/api
 *   IBKR_ACCOUNT_ID        = DU... (Paper) or U... (Live)
 *   MAX_ORDER_CAD          = 500
 *   ALLOWED_TICKERS        = XEQT,VOO,CBIL,USD.CAD
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

const PORT = +(process.env.PORT || 8787);
const HMAC_SECRET = process.env.RELAY_HMAC_SECRET || '';
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_STATUS_URL || '';
const KILL_FILE = process.env.HOST_KILL_FILE || '/etc/studyforge/HOST_KILL_SWITCH';
const IBKR_GATEWAY_URL = (process.env.IBKR_GATEWAY_URL || 'https://127.0.0.1:5000/v1/api').replace(/\/+$/, '');
const IBKR_ACCOUNT_ID = process.env.IBKR_ACCOUNT_ID || '';
const MAX_ORDER_CAD = +(process.env.MAX_ORDER_CAD || 500);
const ALLOWED_TICKERS = new Set(
  String(process.env.ALLOWED_TICKERS || 'XEQT,VOO,CBIL,USD.CAD')
    .split(',')
    .map(s => s.trim().toUpperCase())
    .filter(Boolean)
);
const seenNonces = new Set();

function timingSafeHexEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  return ba.length > 0 && ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

async function isKilledRemotely() {
  if (fs.existsSync(KILL_FILE)) return 'HOST_SENTINEL_FILE';
  if (!APPS_SCRIPT_URL) return '';
  try {
    const res = await fetch(APPS_SCRIPT_URL, { signal: AbortSignal.timeout(4000) });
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
  if (req.method === 'GET' && req.url === '/ibkr/health') {
    const killReason = await isKilledRemotely();
    sendJson(res, killReason ? 423 : 200, {
      ok: !killReason,
      blocked: killReason || null,
      account: IBKR_ACCOUNT_ID || 'UNSET',
      maxOrderCad: MAX_ORDER_CAD,
      allowedTickers: [...ALLOWED_TICKERS],
      ts: new Date().toISOString()
    });
    return;
  }

  if (req.method !== 'POST' || req.url !== '/ibkr/orders') {
    sendJson(res, 404, { ok: false, error: 'Not found' });
    return;
  }

  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 32768) { sendJson(res, 413, { ok: false, error: 'Payload too large' }); return; }
  }

  let body;
  try { body = JSON.parse(raw); } catch (_) { sendJson(res, 400, { ok: false, error: 'Bad JSON' }); return; }

  // 1. Fail-closed Kill Switch check (local VPS sentinel + Apps Script remote latch)
  const killReason = await isKilledRemotely();
  if (killReason) {
    sendJson(res, 423, { ok: false, blocked: killReason });
    return;
  }

  // 2. Verify HMAC-SHA256 envelope & replay protection
  if (!HMAC_SECRET || !body.payload || !body.signature) {
    sendJson(res, 401, { ok: false, error: 'Missing HMAC auth' });
    return;
  }
  const expectedSig = crypto.createHmac('sha256', HMAC_SECRET).update(body.payload).digest('hex');
  if (!timingSafeHexEqual(expectedSig, body.signature)) {
    sendJson(res, 403, { ok: false, error: 'Invalid HMAC signature' });
    return;
  }

  let env;
  try { env = JSON.parse(body.payload); } catch (_) { sendJson(res, 400, { ok: false, error: 'Bad envelope' }); return; }
  const ageMs = Math.abs(Date.now() - Date.parse(env.ts || 0));
  if (!Number.isFinite(ageMs) || ageMs > 120000 || seenNonces.has(env.nonce)) {
    sendJson(res, 409, { ok: false, error: 'Stale or replayed nonce' });
    return;
  }
  seenNonces.add(env.nonce);
  if (seenNonces.size > 1000) seenNonces.clear();

  // 3. Server-side hard risk validation before forwarding to IBKR Client Portal Gateway
  const ord = env.order || {};
  const ticker = String(ord.ticker || '').toUpperCase();
  const estAmt = +ord.estAmount || 0;
  if (!ALLOWED_TICKERS.has(ticker) || estAmt <= 0 || estAmt > MAX_ORDER_CAD) {
    sendJson(res, 422, { ok: false, error: 'Order blocked by server-side allowlist or max order cap' });
    return;
  }

  // 4. Forward validated order to local IBKR Client Portal Gateway:
  // Map ticker -> contract conid cleanly before turning on real capital.
  // POST `${IBKR_GATEWAY_URL}/iserver/account/${IBKR_ACCOUNT_ID}/orders`
  sendJson(res, 200, {
    ok: true,
    gatewayConfigured: !!IBKR_ACCOUNT_ID && !!IBKR_GATEWAY_URL,
    idempotencyKey: env.idempotencyKey,
    accepted: ticker,
    estAmount: estAmt
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`IBKR relay listening on 127.0.0.1:${PORT}`);
});
