import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleSfCloudHttp } from './sf-cloud.mjs';
import { handleGameLinkHttp } from './sf-game-link.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = +process.env.SF_PORT || 8766;
const host = process.env.SF_HOST || '127.0.0.1';
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'model/gltf-binary'
};

const jobOk = href => {
  try {
    const u = new URL(href);
    return u.protocol === 'https:' && /(^|\.)jobbank\.gc\.ca$/i.test(u.hostname);
  } catch (_) {
    return false;
  }
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  if (url.pathname === '/sf-cloud') {
    await handleSfCloudHttp(req, res);
    return;
  }
  if (url.pathname === '/sf-game') {
    await handleGameLinkHttp(req, res);
    return;
  }
  if (url.pathname === '/job-proxy') {
    const target = url.searchParams.get('url') || '';
    if (!jobOk(target)) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad job URL');
      return;
    }
    try {
      const r = await fetch(target, { headers: { 'User-Agent': 'StudyForge/1.0' } });
      const text = await r.text();
      res.writeHead(r.ok ? 200 : r.status, {
        'Content-Type': 'text/html; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
      });
      res.end(text);
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(err && err.message || err));
    }
    return;
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const full = path.resolve(root, '.' + rel);
  if (!full.startsWith(root)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(full, (err, buf) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(full).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
});

server.listen(port, host, () => {
  console.log('Study Forge http://127.0.0.1:' + port);
  if (host !== '127.0.0.1' && host !== 'localhost') console.log('LAN bind ' + host + ':' + port);
});
