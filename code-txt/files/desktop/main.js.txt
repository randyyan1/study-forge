const { app, BrowserWindow, Menu, globalShortcut, shell, ipcMain } = require('electron');
const crypto = require('crypto');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DESKTOP_TOKEN = crypto.randomBytes(24).toString('hex');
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

const BACKUP_DIR = path.join(app.getPath('documents'), 'StudyForge Backups');
const WIN_STATE_PATH = path.join(app.getPath('userData'), 'window-state.json');
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const WEEKLY_MS = 7 * 86400 * 1000;

let server = null;
let mainWindow = null;
let backupTimer = null;

function ensureBackupDir() {
  try { fs.mkdirSync(BACKUP_DIR, { recursive: true }); } catch (_) {}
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
  const info = getBackupInfo();
  if (!force && info.lastBackupTs && (Date.now() - info.lastBackupTs) < WEEKLY_MS) {
    return { saved: false, skipped: true, file: info.lastBackupFile, dir: BACKUP_DIR, ts: info.lastBackupTs };
  }
  const str = typeof rawData === 'string' ? rawData : JSON.stringify(rawData);
  const parsed = JSON.parse(str);
  if (!parsed || !Array.isArray(parsed.cards)) {
    throw new Error('Invalid StudyForge backup payload (missing cards array)');
  }
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const timeStr = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const file = force
    ? `studyforge-manual-${dateStr}-${timeStr}.json`
    : `studyforge-auto-${dateStr}.json`;
  const target = path.join(BACKUP_DIR, file);
  fs.writeFileSync(target, str, 'utf8');
  if (!force) pruneOldAutoBackups(12);
  return { saved: true, file, dir: BACKUP_DIR, ts: Date.now() };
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
    fs.mkdirSync(path.dirname(WIN_STATE_PATH), { recursive: true });
    fs.writeFileSync(WIN_STATE_PATH, JSON.stringify(payload), 'utf8');
  } catch (_) {}
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function isAuthorizedLoopback(req) {
  const origin = String(req.headers.origin || '');
  const referer = String(req.headers.referer || '');
  const host = String(req.headers.host || '');
  const tok = String(req.headers['x-sf-desktop-token'] || '');
  if (tok !== DESKTOP_TOKEN) return false;
  if (origin && !/^https?:\/\/127\.0\.0\.1:\d+$/.test(origin)) return false;
  if (!origin && referer && !/^https?:\/\/127\.0\.0\.1:\d+\//.test(referer)) return false;
  if (!/^127\.0\.0\.1:\d+$/.test(host)) return false;
  return true;
}

const DESKTOP_CSP = "default-src 'self'; script-src 'self' 'unsafe-eval' blob: https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; worker-src 'self' blob:; connect-src 'self' https: http://127.0.0.1:* http://localhost:*; frame-src 'self' https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self';";

function startLocalServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

      // Loopback-only desktop bridge endpoints (Origin-guarded; prefer IPC SFDesktopBridge)
      if (urlPath === '/__desktop/status' && req.method === 'GET') {
        if (!isAuthorizedLoopback(req)) { sendJson(res, 403, { error: 'Forbidden origin' }); return; }
        sendJson(res, 200, getBackupInfo());
        return;
      }

      if (urlPath === '/__desktop/backup' && req.method === 'POST') {
        if (!isAuthorizedLoopback(req)) { sendJson(res, 403, { error: 'Forbidden origin' }); return; }
        let size = 0;
        const chunks = [];
        let aborted = false;
        req.on('data', chunk => {
          size += chunk.length;
          if (size > MAX_BACKUP_BYTES) {
            aborted = true;
            sendJson(res, 413, { error: 'Backup payload too large (max 25 MB)' });
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => {
          if (aborted) return;
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const result = handleBackupWrite(body.data, !!body.force);
            sendJson(res, 200, result);
          } catch (err) {
            sendJson(res, 400, { error: err.message || 'Backup failed' });
          }
        });
        return;
      }

      const safeRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.resolve(appDir, safeRel);

      if (!fullPath.startsWith(path.resolve(appDir))) {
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
          'X-Frame-Options': 'SAMEORIGIN'
        };
        if (ext === '.html') hdrs['Content-Security-Policy'] = DESKTOP_CSP;
        res.writeHead(200, hdrs);
        res.end(data);
      });
    });

    // Fixed localhost port preserves localStorage/IndexedDB across app restarts
    srv.on('error', () => srv.listen(0, '127.0.0.1', () => resolve(srv)));
    srv.listen(4173, '127.0.0.1', () => resolve(srv));
  });
}

function sendCmd(cmd) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send('sf:cmd', cmd);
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
          label: 'Decision Matrix',
          accelerator: 'CmdOrCtrl+2',
          click: () => sendCmd('route:plan:matrix')
        },
        {
          label: 'Flashcard Review',
          accelerator: 'CmdOrCtrl+3',
          click: () => sendCmd('route:study:review')
        },
        {
          label: 'Reader',
          accelerator: 'CmdOrCtrl+4',
          click: () => sendCmd('route:read:reader')
        },
        {
          label: 'Journal',
          accelerator: 'CmdOrCtrl+5',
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
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.once('did-finish-load', () => {
    setTimeout(() => sendCmd('backup:auto'), 8000);
    if (backupTimer) clearInterval(backupTimer);
    backupTimer = setInterval(() => {
      sendCmd('backup:auto');
    }, 6 * 3600 * 1000);
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(() => {
  ipcMain.handle('sf:desktop-status', () => getBackupInfo());
  ipcMain.handle('sf:desktop-backup', (_ev, { data, force }) => handleBackupWrite(data, !!force));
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
