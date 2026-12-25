/**
 * Link to the Unity Spark GM game on the same computer.
 *
 * Reads the summary file the game writes and writes one summary file for the game to read.
 * It never writes inside the game's folder and never touches a save on either side.
 * Requests are answered only for a page opened on this computer from the same address.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const MAX_BYTES = 256 * 1024;
export const GAME_SCHEMA = 'bm-signals/2';
export const SF_SCHEMA = 'study-forge-signals/2';
const GAME_DIRS = ['Unity Spark GM', 'unity-spark-gm'];

export function appDataDir() {
  if (process.env.SF_APP_DATA) return process.env.SF_APP_DATA;
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support');
  if (process.platform === 'win32') return process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
}

export function studyForgeFile() {
  return path.join(appDataDir(), 'StudyForge', 'exports', 'study-forge-signals.json');
}

export function readGameSignals() {
  const found = GAME_DIRS.map(dir => {
    const file = path.join(appDataDir(), dir, 'exports', 'bm-signals.json');
    try {
      const st = fs.lstatSync(file);
      return st.isFile() && st.size <= MAX_BYTES ? { file, at: st.mtimeMs } : null;
    } catch (_) {
      return null;
    }
  }).filter(Boolean).sort((a, b) => b.at - a.at);
  for (const { file } of found) {
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data && data.schema === GAME_SCHEMA) return data;
    } catch (_) { /* try the next one */ }
  }
  return null;
}

export function writeStudyForgeSignals(payload) {
  if (!payload || payload.schema !== SF_SCHEMA) throw new Error('Unknown schema');
  const file = studyForgeFile();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function isLocalPage(req) {
  const host = String(req.headers.host || '').toLowerCase();
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return false;
  const remote = String((req.socket && req.socket.remoteAddress) || '');
  if (!/^(::ffff:)?127\.|^::1$/.test(remote)) return false;
  if (req.headers['x-sf-game'] !== '1') return false;
  const origin = req.headers.origin;
  return !origin || origin.toLowerCase() === `http://${host}`;
}

export async function handleGameLinkHttp(req, res) {
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (!isLocalPage(req)) return send(403, { ok: false });
  if (req.method === 'GET') return send(200, { ok: true, game: readGameSignals() });
  if (req.method !== 'POST') return send(405, { ok: false });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) return send(413, { ok: false });
    chunks.push(chunk);
  }
  try {
    writeStudyForgeSignals(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    return send(200, { ok: true });
  } catch (_) {
    return send(400, { ok: false });
  }
}
