/**
 * Interactive Brokers Canada (IBKR) — Headless VPS Trade-Only Relay Template
 * Run on a dedicated private VPS / Mac mini behind Tailscale/SSH + IBKR Client Portal Gateway.
 * NEVER run inside the browser; NEVER grant withdrawal permissions on IBKR API credentials.
 *
 * Environment variables required:
 *   RELAY_HMAC_SECRET     = shared secret sealed in Study Forge's AES-256-GCM Vault (relay_hmac_key)
 *   APPS_SCRIPT_STATUS_URL = your Apps Script GET ?status endpoint to check SF_KILL_SWITCH remotely
 *   IBKR_GATEWAY_URL      = https://127.0.0.1:5000/v1/api (local IBKR Client Portal Gateway)
 *   IBKR_ACCOUNT_ID       = U... (Live) or DU... (Paper)
 *   MAX_ORDER_CAD         = 500
 */

import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';

const PORT = +(process.env.PORT || 8787);
const HMAC_SECRET = process.env.RELAY_HMAC_SECRET || '';
const APPS_SCRIPT_URL = process.env.APPS_SCRIPT_STATUS_URL || '';
const KILL_FILE = process.env.HOST_KILL_FILE || '/tmp/sf_host_kill';
const MAX_ORDER_CAD = +(process.env.MAX_ORDER_CAD || 500);
const ALLOWED_TICKERS = new Set(['XEQT', 'VOO', 'CBIL', 'USD.CAD']);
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

const server = http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/ibkr/orders') {
    res.writeHead(404).end('Not found');
    return;
  }
  let raw = '';
  for await (const chunk of req) raw += chunk;
  let body;
  try { body = JSON.parse(raw); } catch (_) { res.writeHead(400).end('Bad JSON'); return; }

  // 1. Fail-closed Kill Switch check (local host sentinel + Apps Script remote latch)
  const killReason = await isKilledRemotely();
  if (killReason) {
    res.writeHead(423, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, blocked: killReason }));
    return;
  }

  // 2. Verify HMAC-SHA256 envelope & replay protection
  if (!HMAC_SECRET || !body.payload || !body.signature) {
    res.writeHead(401).end('Missing auth');
    return;
  }
  const expectedSig = crypto.createHmac('sha256', HMAC_SECRET).update(body.payload).digest('hex');
  if (!timingSafeHexEqual(expectedSig, body.signature)) {
    res.writeHead(403).end('Invalid signature');
    return;
  }
  const env = JSON.parse(body.payload);
  const ageMs = Math.abs(Date.now() - Date.parse(env.ts || 0));
  if (!Number.isFinite(ageMs) || ageMs > 120000 || seenNonces.has(env.nonce)) {
    res.writeHead(409).end('Stale or replayed nonce');
    return;
  }
  seenNonces.add(env.nonce);

  // 3. Server-side hard risk validation before forwarding to IBKR Client Portal Gateway
  const ord = env.order || {};
  if (!ALLOWED_TICKERS.has(String(ord.ticker || '').toUpperCase()) || +ord.estAmount > MAX_ORDER_CAD || +ord.estAmount <= 0) {
    res.writeHead(422).end('Order blocked by server-side allowlist or max cap');
    return;
  }

  // 4. Forward validated order to local IBKR Client Portal Gateway (implement conid lookup for your account):
  // POST `${IBKR_GATEWAY_URL}/iserver/account/${IBKR_ACCOUNT_ID}/orders`
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, idempotencyKey: env.idempotencyKey, accepted: ord.ticker }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`IBKR relay listening on 127.0.0.1:${PORT}`);
});
