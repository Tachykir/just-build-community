'use strict';
// Just Build Offline - the desktop app: Just Build and its wiki on this
// computer, no login and no internet.
//
//   backend.js   the Just Build server (server/index.js, unchanged) on its
//                own Postgres (PGlite, data in the user folder)
//   tools/optimizer/server.js   the Build Optimizer, if that folder is
//                there (an add-on): one engine per processor but one
//   proxy.js     what the windows load: all behind one local address,
//                the site made offline (session, CDN files, online parts)
//
// Everything listens on 127.0.0.1 only. Data (database, add-on
// results) lives in the app's user folder, so updates keep it.

const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const os = require('os');
const crypto = require('crypto');
const { fork } = require('child_process');
const { startProxy } = require('./proxy');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

const DATA = app.getPath('userData');
// The Build Optimizer add-on: part of the app only when its folder is.
const OPTIMIZER = path.join(__dirname, 'tools', 'optimizer', 'server.js');
const HAS_OPTIMIZER = fs.existsSync(OPTIMIZER);
const children = [];
let mainWin = null, optWin = null, base = null;

const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.unref();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const waitFor = (port, ms) => new Promise((resolve, reject) => {
  const end = Date.now() + ms;
  const tryOnce = () => {
    const c = net.connect(port, '127.0.0.1');
    c.once('connect', () => { c.end(); resolve(); });
    c.once('error', () => { if (Date.now() > end) reject(new Error(`port ${port} did not open`)); else setTimeout(tryOnce, 250); });
  };
  tryOnce();
});
// A child process run by Electron's own Node.
const run = (script, args, cwd, env) => {
  const logFile = fs.createWriteStream(path.join(DATA, `${path.basename(script, '.js')}.log`), { flags: 'w' });
  const child = fork(script, args, { cwd, env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' }, env || {}), stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  child.stdout.pipe(logFile); child.stderr.pipe(logFile);
  children.push(child);
  return child;
};
// The session key of the local server, made once.
function secret() {
  const f = path.join(DATA, 'secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { /* first start */ }
  const s = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(f, s);
  return s;
}

async function start() {
  fs.mkdirSync(DATA, { recursive: true });
  const [dbPort, jbPort, optPort, port] = await Promise.all([freePort(), freePort(), freePort(), freePort()]);
  const here = __dirname;
  const key = secret();
  const backend = run(path.join(here, 'backend.js'), [DATA, String(dbPort), String(jbPort), key], here, { NODE_ENV: 'production', BATTLE_SIM_IDLE_MS: String(10 * 60 * 1000) });
  backend.on('exit', (code) => { if (!app.isQuitting) dialog.showErrorBox('Just Build Offline', `The Just Build server stopped (code ${code}). See ${path.join(DATA, 'backend.log')}.`); });
  if (HAS_OPTIMIZER) {
    const workers = Math.max(1, os.cpus().length - 1);
    const resultsDir = path.join(DATA, 'optimizer-results');
    fs.mkdirSync(resultsDir, { recursive: true });
    run(OPTIMIZER, ['--port', String(optPort), '--workers', String(workers)], path.dirname(OPTIMIZER), { OPTIMIZER_RESULTS_DIR: resultsDir });
  }
  await startProxy({ port, jbPort, optPort: HAS_OPTIMIZER ? optPort : 0, assetsDir: path.join(here, 'assets'), secret: key });
  base = `http://127.0.0.1:${port}`;
  await waitFor(jbPort, 120000);
  return base;
}

function windowFor(url, opts) {
  const w = new BrowserWindow(Object.assign({ width: 1400, height: 900, backgroundColor: '#0b0b0f', autoHideMenuBar: false, icon: path.join(__dirname, 'public', 'icons', 'app', 'icon-512.png'), webPreferences: { contextIsolation: true, sandbox: true } }, opts || {}));
  // Pages of this app open in the app; anything else is not followed
  // (the app is offline) - a link out goes to the browser.
  w.webContents.setWindowOpenHandler(({ url: u }) => {
    if (HAS_OPTIMIZER && u.startsWith(base + '/optimizer')) { openOptimizer(); return { action: 'deny' }; }
    if (u.startsWith(base)) return { action: 'allow' };
    if (/^https?:\/\//.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, u) => { if (!u.startsWith(base)) { e.preventDefault(); if (/^https?:\/\//.test(u)) shell.openExternal(u); } });
  w.loadURL(url);
  return w;
}
function openOptimizer() {
  if (optWin && !optWin.isDestroyed()) { optWin.focus(); return; }
  optWin = windowFor(base + '/optimizer/', { title: 'Build Optimizer', width: 1250 });
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Just Build', submenu: [
      { label: 'Just Build', accelerator: 'CmdOrCtrl+1', click: () => { if (mainWin) mainWin.focus(); } },
      ...(HAS_OPTIMIZER ? [{ label: 'Optimizer', accelerator: 'CmdOrCtrl+2', click: openOptimizer }] : []),
      { type: 'separator' },
      { label: 'Open data folder', click: () => shell.openPath(DATA) },
      { type: 'separator' },
      { role: 'quit' },
    ] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
  ]));
}

app.on('second-instance', () => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } });
app.on('before-quit', () => { app.isQuitting = true; children.forEach((c) => { try { c.kill(); } catch (e) { /* gone */ } }); });
app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  menu();
  const splash = new BrowserWindow({ width: 420, height: 240, frame: false, resizable: false, backgroundColor: '#0b0b0f', show: true });
  splash.loadFile(path.join(__dirname, 'splash.html'));
  try {
    await start();
  } catch (e) {
    dialog.showErrorBox('Just Build Offline', `Could not start: ${e.message}\nLogs: ${DATA}`);
    app.quit();
    return;
  }
  mainWin = windowFor(base + '/', { title: 'Just Build Offline', show: false });
  mainWin.once('ready-to-show', () => { mainWin.show(); if (!splash.isDestroyed()) splash.close(); });
  mainWin.on('closed', () => { mainWin = null; app.quit(); });
});
