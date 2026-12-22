'use strict';
const { app, BrowserWindow, ipcMain, Tray, Menu, globalShortcut, dialog, shell, nativeImage, screen } = require('electron');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const U = require('./src/util');
const { create } = require('./src/handlers');
const { FpsMeter } = require('./src/fps');

app.setName('AfinaPC');
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, overlay = null, tray = null, sampler = null, samplerUsers = 0;
let quitting = false;
const fps = new FpsMeter();
const startHidden = process.argv.includes('--hidden');
const APP_URL_PREFIX = 'file://';

function send(ch, p) {
  for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send(ch, p);
}

// ───────────── Sampler (CPU/GPU/RAM) ─────────────
function startSampler() {
  samplerUsers++;
  if (sampler || !U.isWin) return;
  sampler = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', U.psPath('sampler.ps1')], { windowsHide: true });
  let buf = '';
  sampler.stdout.on('data', d => {
    buf += d.toString('utf8'); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (line.startsWith('{')) { try { onSample(JSON.parse(line)); } catch { /* linha incompleta */ } }
    }
  });
  sampler.on('exit', () => { sampler = null; });
}
function stopSampler() {
  samplerUsers = Math.max(0, samplerUsers - 1);
  if (!samplerUsers && sampler) { sampler.kill(); sampler = null; fps.stop(); }
}
function onSample(s) {
  const t = os.totalmem(), f = os.freemem();
  s.ram = Math.round(100 * (1 - f / t)); s.ramUsed = t - f; s.ramTotal = t;
  if (overlayOn()) fps.setTarget(s.fg);
  s.fps = fps.value;
  send('sampler:data', s);
}

// ───────────── Overlay ─────────────
let cfgRef = null;
const overlayOn = () => overlay && !overlay.isDestroyed() && overlay.isVisible();

function placeOverlay() {
  if (!overlay || overlay.isDestroyed() || !cfgRef) return;
  const d = screen.getPrimaryDisplay().workArea; const b = overlay.getBounds(); const m = 12;
  const pos = cfgRef.overlay.pos;
  const x = pos.endsWith('r') ? d.x + d.width - b.width - m : d.x + m;
  const y = pos.startsWith('b') ? d.y + d.height - b.height - m : d.y + m;
  overlay.setPosition(Math.round(x), Math.round(y));
}
function ensureOverlay() {
  if (overlay && !overlay.isDestroyed()) return;
  overlay = new BrowserWindow({
    width: 260, height: 220, transparent: true, frame: false, alwaysOnTop: true, skipTaskbar: true, focusable: false,
    resizable: false, hasShadow: false, show: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  overlay.on('closed', () => { overlay = null; });
}
function showOverlay(on) {
  if (on) {
    ensureOverlay();
    const go = () => { placeOverlay(); overlay.showInactive(); startSampler(); overlay.webContents.send('overlay:settings', cfgRef.overlay); };
    if (overlay.webContents.isLoading()) overlay.webContents.once('did-finish-load', go); else go();
  } else if (overlay && !overlay.isDestroyed()) { overlay.hide(); stopSampler(); fps.stop(); }
}
function registerKey() {
  globalShortcut.unregisterAll();
  if (!cfgRef) return;
  try {
    globalShortcut.register(cfgRef.overlay.key, () => {
      const on = !overlayOn(); showOverlay(on);
      cfgRef.overlay.enabled = on; U.writeJson('config.json', cfgRef);
      send('overlay:settings', cfgRef.overlay);
    });
  } catch { /* tecla inválida */ }
}

// ───────────── Janela principal ─────────────
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640, show: !startHidden, backgroundColor: '#11111B',
    title: 'AfinaPC', autoHideMenuBar: true, icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (!quitting && cfgRef && cfgRef.closeToTray && (cfgRef.overlay.enabled || cfgRef.startWithWindows)) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; });
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('AfinaPC');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir AfinaPC', click: () => { if (win) { win.show(); win.focus(); } else createWindow(); } },
    { label: 'Mostrar/ocultar overlay', click: () => { const on = !overlayOn(); showOverlay(on); cfgRef.overlay.enabled = on; U.writeJson('config.json', cfgRef); send('overlay:settings', cfgRef.overlay); } },
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('double-click', () => { if (win) { win.show(); win.focus(); } });
}

function validSender(e) {
  const u = (e.senderFrame && e.senderFrame.url) || '';
  return u.startsWith(APP_URL_PREFIX);
}

app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });

app.whenReady().then(() => {
  U.setDataDir(app.getPath('userData'));

  const ctx = {
    send, isPackaged: app.isPackaged, exePath: process.execPath, version: app.getVersion(),
    appDir: app.isPackaged ? path.dirname(process.execPath) : __dirname,
    openExternal: url => shell.openExternal(url),
    showSave: async o => { const r = await dialog.showSaveDialog(win, o); return r.canceled ? null : r.filePath; },
    showOpen: async o => { const r = await dialog.showOpenDialog(win, { ...o, properties: ['openFile'] }); return r.canceled ? null : r.filePaths[0]; },
    onConfig: (cfg, patch) => {
      cfgRef = cfg;
      if (patch.overlay) {
        if ('enabled' in patch.overlay) showOverlay(!!patch.overlay.enabled);
        if (patch.overlay.key) registerKey();
        if (overlay && !overlay.isDestroyed()) { overlay.webContents.send('overlay:settings', cfg.overlay); placeOverlay(); }
        send('overlay:settings', cfg.overlay);
      }
    },
  };
  const H = create(ctx);
  cfgRef = H['cfg:get']();

  // Handlers que dependem do Electron
  H['overlay:resize'] = (w, h) => { if (overlay && !overlay.isDestroyed()) { overlay.setSize(Math.max(80, Math.min(900, Math.round(w))), Math.max(40, Math.min(900, Math.round(h)))); placeOverlay(); } return true; };
  H['sampler:start'] = () => { startSampler(); return true; };
  H['sampler:stop'] = () => { stopSampler(); return true; };
  H['shell:openData'] = () => shell.openPath(U.getDataDir());
  H['shell:openApp'] = () => shell.openPath(ctx.appDir);
  H['shell:copy'] = t => { require('electron').clipboard.writeText(String(t)); return true; };
  H['shell:openUrl'] = u => { if (/^https:\/\//.test(u)) shell.openExternal(u); return true; };
  H['sys:relaunchAdmin'] = () => {
    const q = s => String(s).replace(/'/g, "''");
    const extra = app.isPackaged ? '' : ` -ArgumentList '"${q(app.getAppPath())}"'`;
    spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath '${q(process.execPath)}'${extra} -Verb RunAs`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    quitting = true; app.quit(); return true;
  };
  H['fps:status'] = async () => ({ exe: await fps.findExe() });
  H['fps:install'] = async () => {
    const r = await U.run('winget', ['install', '--id', 'Intel.PresentMon.Console', '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], { timeout: 180000 });
    fps.exe = null;
    return { ok: r.code === 0, out: (r.stdout + r.stderr).trim().slice(-500), exe: await fps.findExe() };
  };

  ipcMain.handle('api', async (e, name, ...args) => {
    if (!validSender(e)) throw new Error('Origem não permitida.');
    const fn = H[name];
    if (!fn) throw new Error('Chamada desconhecida: ' + name);
    return fn(...args);
  });

  createWindow();
  createTray();
  registerKey();
  if (cfgRef.overlay.enabled) showOverlay(true);
  if (cfgRef.color && cfgRef.color.enabled) H['color:applySaved']().catch(() => {});
});

app.on('before-quit', () => { quitting = true; });
app.on('will-quit', () => { globalShortcut.unregisterAll(); if (sampler) sampler.kill(); fps.stop(); });
app.on('window-all-closed', () => { if (quitting || !cfgRef || !cfgRef.overlay.enabled) app.quit(); });
