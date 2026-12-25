const { app, BrowserWindow, Menu, globalShortcut, shell, ipcMain, session } = require('electron');
const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const CRASH_LOG_PATH = path.join(app.getPath('userData'), 'crash.log');

function logCrash(kind, err) {
  try {
    const msg = `[${new Date().toISOString()}] ${kind}: ${(err && (err.stack || err.message)) || String(err)}\n`;
    fs.mkdirSync(path.dirname(CRASH_LOG_PATH), { recursive: true });
    fs.appendFileSync(CRASH_LOG_PATH, msg.slice(0, 4000), 'utf8');
  } catch (_) {}
}
process.on('uncaughtException', err => logCrash('uncaughtException', err));
process.on('unhandledRejection', err => logCrash('unhandledRejection', err));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.icns': 'image/icns',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json'
};

// Packaged builds place web assets under ./app; local dev uses parent folder
const appDir = fs.existsSync(path.join(__dirname, 'app', 'index.html'))
  ? path.join(__dirname, 'app')
  : path.join(__dirname, '..');
const appRoot = path.resolve(appDir) + path.sep;

const BACKUP_DIR = path.join(app.getPath('documents'), 'StudyForge Backups');
const WIN_STATE_PATH = path.join(app.getPath('userData'), 'window-state.json');
const BM_SIGNALS_PATH = path.join(app.getPath('userData'), 'exports', 'study-forge-signals.json');
const MAX_BM_SIGNALS_BYTES = 16 * 1024;
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const WEEKLY_MS = 7 * 86400 * 1000;
const ALLOWED_PERMISSIONS = new Set(['media', 'fullscreen', 'clipboard-sanitized-write']);

let server = null;
let mainWindow = null;
let backupTimer = null;
let allowedOrigin = '';

function ensureBackupDir() {
  try { fs.mkdirSync(BACKUP_DIR, { recursive: true }); } catch (_) {}
}

function writeFileAtomicSync(targetPath, utf8Content) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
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

function getBackupInfo() {
  ensureBackupDir();
  try {
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => /^studyforge-.*\.json$/i.test(f))
      .map(f => {
        const full = path.join(BACKUP_DIR, f);
        const st = fs.statSync(full);
        return { name: f, full, mtimeMs: st.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    const latest = files[0] || null;
    return {
      desktop: true,
      platform: process.platform,
      backupDir: BACKUP_DIR,
      lastBackupFile: latest ? latest.name : '',
      lastBackupTs: latest ? latest.mtimeMs : 0
    };
  } catch (_) {
    return {
      desktop: true,
      platform: process.platform,
      backupDir: BACKUP_DIR,
      lastBackupFile: '',
      lastBackupTs: 0
    };
  }
}

function pruneOldAutoBackups(keepCount = 12) {
  try {
    const autos = fs.readdirSync(BACKUP_DIR)
      .filter(f => /^studyforge-auto-.*\.json$/i.test(f))
      .map(f => ({ name: f, full: path.join(BACKUP_DIR, f), mtimeMs: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    autos.slice(keepCount).forEach(x => {
      try { fs.unlinkSync(x.full); } catch (_) {}
    });
  } catch (_) {}
}

function handleBackupWrite(rawData, force) {
  ensureBackupDir();
  const mode = force ? 'manual' : 'auto';
  const info = getBackupInfo();
  if (!force && info.lastBackupTs && (Date.now() - info.lastBackupTs) < WEEKLY_MS) {
    return {
      ok: true,
      mode,
      saved: false,
      skipped: true,
      file: info.lastBackupFile,
      dir: BACKUP_DIR,
      ts: info.lastBackupTs
    };
  }
  const str = typeof rawData === 'string' ? rawData : JSON.stringify(rawData);
  if (Buffer.byteLength(str, 'utf8') > MAX_BACKUP_BYTES) {
    throw new Error('Backup payload too large (max 25 MB)');
  }
  const parsed = JSON.parse(str);
  if (!parsed || !Array.isArray(parsed.cards)) {
    throw new Error('Invalid StudyForge backup payload (missing cards array)');
  }
  const canonicalData = JSON.stringify(parsed);
  const sha256 = crypto.createHash('sha256').update(canonicalData, 'utf8').digest('hex');
  const schemaVersion = +parsed._schemaVersion || 9;
  const createdAt = new Date().toISOString();
  const envelope = JSON.stringify({
    sfBackupEnvelope: 1,
    schemaVersion,
    createdAt,
    cardCount: parsed.cards.length,
    sha256,
    data: parsed
  });
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timeStr = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const file = force
    ? `studyforge-manual-${dateStr}-${timeStr}.json`
    : `studyforge-auto-${dateStr}.json`;
  const target = path.join(BACKUP_DIR, file);
  writeFileAtomicSync(target, envelope);
  if (!force) pruneOldAutoBackups(12);
  return {
    ok: true,
    mode,
    saved: true,
    skipped: false,
    file,
    dir: BACKUP_DIR,
    schemaVersion,
    sha256,
    ts: Date.now()
  };
}

// Tuning numbers for the BM project (Unity Spark GM), which reads this file when it starts.
function writeBmSignals(signals) {
  if (!signals || typeof signals !== 'object' || !signals.generation || !signals.generation.angleWeights) {
    throw new Error('Invalid BM signals');
  }
  const json = JSON.stringify(signals, null, 2);
  if (Buffer.byteLength(json, 'utf8') > MAX_BM_SIGNALS_BYTES) throw new Error('BM signals too large');
  writeFileAtomicSync(BM_SIGNALS_PATH, json);
  return { ok: true, path: BM_SIGNALS_PATH };
}

function loadWindowState() {
  const defaults = { width: 1280, height: 840, isMaximized: false };
  try {
    const raw = fs.readFileSync(WIN_STATE_PATH, 'utf8');
    const st = JSON.parse(raw);
    if (typeof st.width === 'number' && typeof st.height === 'number') {
      return Object.assign({}, defaults, st);
    }
  } catch (_) {}
  return defaults;
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? loadWindowState() : win.getBounds();
    const payload = {
      width: Math.max(380, bounds.width || 1280),
      height: Math.max(600, bounds.height || 840),
      x: typeof bounds.x === 'number' ? bounds.x : undefined,
      y: typeof bounds.y === 'number' ? bounds.y : undefined,
      isMaximized
    };
    writeFileAtomicSync(WIN_STATE_PATH, JSON.stringify(payload));
  } catch (_) {}
}

function assertTrustedIpcSender(event) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    throw new Error('Untrusted IPC sender (no active window)');
  }
  if (!event || event.sender !== mainWindow.webContents) {
    throw new Error('Untrusted IPC sender (webContents mismatch)');
  }
  const frame = event.senderFrame;
  if (!frame || frame !== mainWindow.webContents.mainFrame) {
    throw new Error('Untrusted IPC sender (subframe rejected)');
  }
  let frameOrigin = '';
  try { frameOrigin = new URL(frame.url).origin; } catch (_) {}
  if (!allowedOrigin || frameOrigin !== allowedOrigin) {
    throw new Error('Untrusted IPC sender (origin mismatch)');
  }
}

function isSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl || rawUrl.length > 2048) return false;
  if (/[\u0000-\u001f\u007f]/.test(rawUrl)) return false;
  let u;
  try { u = new URL(rawUrl); } catch (_) { return false; }
  if (u.username || u.password) return false;
  const isLocalHttp = u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  if (u.protocol !== 'https:' && !isLocalHttp) return false;
  const googleOauth = u.protocol === 'https:' && (u.hostname === 'accounts.google.com' || u.hostname === 'oauth2.googleapis.com');
  if (!googleOauth && /[?&](redirect_uri|return_to|continue|next|callback|url|target)=(https?:|%2f%2f|https?%3a)/i.test(u.search)) {
    return false;
  }
  return true;
}

function isDriveOauthNavigation(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'https:' && (u.hostname === 'accounts.google.com' || u.hostname === 'oauth2.googleapis.com' || u.hostname === 'accounts.youtube.com')) return true;
    if (allowedOrigin && u.origin === allowedOrigin) return true;
  } catch (_) {}
  return false;
}

const DESKTOP_CSP = (() => {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'csp-policy.json'), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.csp === 'string' && parsed.csp.trim()) {
      return parsed.csp.trim();
    }
  } catch (_) {}
  return "default-src 'self'; script-src 'self' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://www.jobbank.gc.ca; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; worker-src 'self' blob:; connect-src 'self' https://www.jobbank.gc.ca https://nominatim.openstreetmap.org https://ipwho.is https://get.geojs.io https://remotive.com https://api.allorigins.win https://corsproxy.org https://generativelanguage.googleapis.com https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com https://api.dictionaryapi.dev https://en.wiktionary.org https://fr.wiktionary.org https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://fonts.googleapis.com https://fonts.gstatic.com https://raw.githubusercontent.com https://*.ts.net http://127.0.0.1:11434 http://localhost:11434 http://127.0.0.1:8787 http://localhost:8787; frame-src 'self' https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self';";
})();

function startLocalServer() {
  return new Promise((resolve) => {
    const srv = http.createServer(async (req, res) => {
      let urlPath = '/';
      try {
        urlPath = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
      } catch (_) {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }

      if (urlPath.startsWith('/__desktop/')) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      if (urlPath === '/sf-cloud') {
        try {
          const cloud = await import(pathToFileURL(path.join(__dirname, 'sf-cloud.mjs')).href);
          await cloud.handleSfCloudHttp(req, res);
        } catch (_) {
          res.writeHead(500);
          res.end('Cloud handler failed');
        }
        return;
      }

      if (urlPath === '/job-proxy') {
        let target = '';
        try { target = new URL(req.url || '/', 'http://127.0.0.1').searchParams.get('url') || ''; } catch (_) {}
        let okHost = false;
        try {
          const parsed = new URL(target);
          okHost = parsed.protocol === 'https:' && /(^|\.)jobbank\.gc\.ca$/i.test(parsed.hostname);
        } catch (_) {}
        if (!okHost) {
          res.writeHead(400);
          res.end('Bad job URL');
          return;
        }
        fetch(target).then(r => r.text().then(text => {
          res.writeHead(r.ok ? 200 : r.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(text);
        })).catch(() => {
          res.writeHead(502);
          res.end('Job fetch failed');
        });
        return;
      }

      const safeRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.resolve(appDir, safeRel);

      if (!fullPath.startsWith(appRoot)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.readFile(fullPath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        const hdrs = {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'no-referrer'
        };
        if (ext === '.html') hdrs['Content-Security-Policy'] = DESKTOP_CSP;
        res.writeHead(200, hdrs);
        res.end(data);
      });
    });

    srv.headersTimeout = 10000;
    srv.requestTimeout = 60000;
    srv.keepAliveTimeout = 5000;

    // Stable localhost ports preserve localStorage/IndexedDB across app restarts.
    // Never fall back to a random port: a new port is a new origin and looks like data loss.
    const fixedPorts = [4173, 4174, 4175, 4176, 4177, 4178, 4179, 4180];
    let portAttempt = 0;
    const tryListen = () => {
      const port = fixedPorts[portAttempt];
      if (port == null) {
        srv.listen(0, '127.0.0.1', () => resolve(srv));
        return;
      }
      portAttempt++;
      srv.once('error', tryListen);
      srv.listen(port, '127.0.0.1', () => {
        srv.removeListener('error', tryListen);
        resolve(srv);
      });
    };
    tryListen();
  });
}

function sendCmd(cmd) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('sf:cmd', cmd);
}

function emitBackupResult(targetWebContents, result) {
  try {
    if (targetWebContents && !targetWebContents.isDestroyed()) {
      targetWebContents.send('sf:backup-result', result);
    }
  } catch (_) {}
}

function focusOrCreateAndRun(cmd) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow().then(() => {
      mainWindow.webContents.once('did-finish-load', () => setTimeout(() => sendCmd(cmd), 250));
    });
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  sendCmd(cmd);
}

function configureSessionPermissions() {
  const ses = session.defaultSession;
  if (!ses) return;
  const isAllowedOriginUrl = raw => {
    if (!raw || !allowedOrigin) return false;
    try { return new URL(raw).origin === allowedOrigin; } catch (_) { return false; }
  };
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const reqUrl = (details && details.requestingUrl) || (webContents && webContents.getURL()) || '';
    if (!isAllowedOriginUrl(reqUrl)) { callback(false); return; }
    callback(ALLOWED_PERMISSIONS.has(permission));
  });
  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    const reqUrl = requestingOrigin || (webContents && webContents.getURL()) || '';
    if (!isAllowedOriginUrl(reqUrl)) return false;
    return ALLOWED_PERMISSIONS.has(permission);
  });
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const appMenuSubmenu = [
    ...(isMac ? [{ role: 'about' }, { type: 'separator' }] : []),
    {
      label: 'Back Up Now to Documents',
      accelerator: 'CmdOrCtrl+Shift+B',
      click: () => sendCmd('backup:now')
    },
    {
      label: 'Open Backups Folder',
      click: () => { ensureBackupDir(); shell.openPath(BACKUP_DIR); }
    },
    {
      label: 'Preferences…',
      accelerator: 'CmdOrCtrl+,',
      click: () => sendCmd('route:settings')
    },
    { type: 'separator' },
    ...(isMac
      ? [{ role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }]
      : [{ role: 'quit' }])
  ];

  const template = [
    { label: isMac ? 'StudyForge' : 'File', submenu: appMenuSubmenu },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'Go',
      submenu: [
        {
          label: 'Command Palette…',
          accelerator: 'CmdOrCtrl+K',
          click: () => sendCmd('palette')
        },
        {
          label: 'Quick Capture…',
          accelerator: 'CmdOrCtrl+Shift+F',
          click: () => sendCmd('quickcapture')
        },
        { type: 'separator' },
        {
          label: 'Today Hub',
          accelerator: 'CmdOrCtrl+1',
          click: () => sendCmd('route:plan:cal')
        },
        {
          label: 'Flashcard Review',
          accelerator: 'CmdOrCtrl+2',
          click: () => sendCmd('route:study:review')
        },
        {
          label: 'Reader',
          accelerator: 'CmdOrCtrl+3',
          click: () => sendCmd('route:read:reader')
        },
        {
          label: 'Journal',
          accelerator: 'CmdOrCtrl+4',
          click: () => sendCmd('route:journal:write')
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Window',
      submenu: isMac
        ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
        : [{ role: 'minimize' }, { role: 'close' }]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow() {
  if (!server) server = await startLocalServer();
  const { port } = server.address();
  allowedOrigin = `http://127.0.0.1:${port}`;
  const state = loadWindowState();

  const winOpts = {
    width: state.width,
    height: state.height,
    minWidth: 380,
    minHeight: 600,
    title: 'StudyForge',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#0f1215',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  };
  if (typeof state.x === 'number' && typeof state.y === 'number') {
    winOpts.x = state.x;
    winOpts.y = state.y;
  }
  if (process.platform !== 'darwin') {
    const pngIcon = path.join(appDir, 'icons', 'icon-512.png');
    if (fs.existsSync(pngIcon)) winOpts.icon = pngIcon;
  }

  mainWindow = new BrowserWindow(winOpts);
  if (state.isMaximized) mainWindow.maximize();

  let saveTimer = null;
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWindowState(mainWindow), 350);
  };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);
  mainWindow.on('close', () => saveWindowState(mainWindow));
  mainWindow.on('closed', () => {
    clearTimeout(saveTimer);
    mainWindow = null;
  });

  mainWindow.webContents.on('render-process-gone', (_ev, details) => {
    logCrash('render-process-gone', details && details.reason ? details.reason : 'unknown');
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isDriveOauthNavigation(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 480,
          height: 720,
          autoHideMenuBar: true,
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
        }
      };
    }
    if (isSafeExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (ev, navUrl) => {
    let navOrigin = '';
    try { navOrigin = new URL(navUrl).origin; } catch (_) {}
    if (navOrigin !== allowedOrigin && !isDriveOauthNavigation(navUrl)) {
      ev.preventDefault();
      if (isSafeExternalUrl(navUrl)) shell.openExternal(navUrl);
    }
  });

  mainWindow.webContents.on('did-create-window', child => {
    child.webContents.setWindowOpenHandler(({ url }) => {
      if (isDriveOauthNavigation(url)) return { action: 'allow' };
      if (isSafeExternalUrl(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    child.webContents.on('will-navigate', (ev, navUrl) => {
      if (!isDriveOauthNavigation(navUrl)) ev.preventDefault();
    });
  });

  mainWindow.webContents.once('did-finish-load', () => {
    setTimeout(() => sendCmd('backup:auto'), 8000);
    if (backupTimer) clearInterval(backupTimer);
    backupTimer = setInterval(() => {
      sendCmd('backup:auto');
    }, 6 * 3600 * 1000);
  });

  await mainWindow.loadURL(`${allowedOrigin}/`);
}

app.whenReady().then(() => {
  configureSessionPermissions();
  ipcMain.handle('sf:desktop-status', (event) => {
    assertTrustedIpcSender(event);
    return getBackupInfo();
  });
  ipcMain.handle('sf:bm-signals', (event, signals) => {
    assertTrustedIpcSender(event);
    try {
      return writeBmSignals(signals);
    } catch (err) {
      logCrash('bm-signals-failed', err);
      return { ok: false, error: (err && err.message) || 'Write failed' };
    }
  });
  ipcMain.handle('sf:desktop-backup', (event, payload) => {
    assertTrustedIpcSender(event);
    const data = payload && payload.data;
    const force = !!(payload && payload.force);
    let result;
    try {
      result = handleBackupWrite(data, force);
    } catch (err) {
      logCrash('desktop-backup-failed', err);
      result = {
        ok: false,
        mode: force ? 'manual' : 'auto',
        saved: false,
        skipped: false,
        error: (err && err.message) || 'Backup failed',
        ts: Date.now()
      };
    }
    emitBackupResult(event.sender, result);
    return result;
  });
  buildAppMenu();
  createWindow();

  try {
    globalShortcut.register('CommandOrControl+Shift+F', () => {
      focusOrCreateAndRun('quickcapture');
    });
  } catch (_) {}

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  if (backupTimer) { clearInterval(backupTimer); backupTimer = null; }
  try { globalShortcut.unregisterAll(); } catch (_) {}
});

app.on('window-all-closed', () => {
  if (server) { try { server.close(); } catch (_) {} server = null; }
  if (process.platform !== 'darwin') app.quit();
});
