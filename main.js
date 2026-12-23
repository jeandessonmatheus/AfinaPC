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
let quitting = false, background = null;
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
  const proc = sampler = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', U.psPath('sampler.ps1')], { windowsHide: true });
  let buf = '';
  sampler.stdout.on('data', d => {
    buf += d.toString('utf8'); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (line.startsWith('{')) { try { onSample(JSON.parse(line)); } catch { /* linha incompleta */ } }
    }
  });
  proc.on('exit', () => { if (sampler === proc) sampler = null; });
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
  if (clipProc && cfgRef.clips && cfgRef.clips.key) {
    try { globalShortcut.register(cfgRef.clips.key, () => { saveClip().then(r => { if (r.ok) send('toast', { msg: 'Clipe salvo.', kind: '' }); else send('toast', { msg: r.error, kind: 'warn' }); }); }); } catch { /* tecla inválida */ }
  }
}

// ───────────── Clipes (buffer rotativo de tela via FFmpeg) ─────────────
let clipProc = null;
const fsp = require('fs');

async function findFfmpeg() {
  const where = await U.run('where', ['ffmpeg']);
  if (where.code === 0) { const p = where.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0]; if (p) return p; }
  const guesses = [
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'ffmpeg.exe'),
    'C:\\ffmpeg\\bin\\ffmpeg.exe',
  ];
  for (const g of guesses) { try { if (g && fsp.existsSync(g)) return g; } catch { /* ignora */ } }
  return null;
}
function clipBufDir() { const d = path.join(U.getDataDir(), 'clip-buffer'); fsp.mkdirSync(d, { recursive: true }); return d; }
function clipOutDir() {
  const custom = cfgRef && cfgRef.clips && cfgRef.clips.folder;
  const d = custom || path.join(app.getPath('videos'), 'AfinaPC');
  fsp.mkdirSync(d, { recursive: true }); return d;
}
function clipWrap() { const c = cfgRef.clips; return Math.ceil(c.seconds / c.segment) + 2; }

async function startClips() {
  if (clipProc) return { ok: true, running: true };
  const ff = await findFfmpeg();
  if (!ff) return { ok: false, error: 'FFmpeg não encontrado. Instale pelo botão Instalar FFmpeg.' };
  const c = cfgRef.clips, buf = clipBufDir();
  for (const f of fsp.readdirSync(buf)) { if (/^buffer_\d+\.ts$/.test(f)) { try { fsp.unlinkSync(path.join(buf, f)); } catch { /* ignora */ } } }
  const args = [
    '-y', '-f', 'gdigrab', '-framerate', String(c.fps), '-i', 'desktop',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', String(c.fps),
    '-f', 'segment', '-segment_time', String(c.segment), '-segment_wrap', String(clipWrap()),
    '-reset_timestamps', '1', path.join(buf, 'buffer_%03d.ts'),
  ];
  clipProc = spawn(ff, args, { windowsHide: true });
  clipProc.stderr.on('data', d => send('job:log', { job: 'clips', text: d.toString('utf8') }));
  clipProc.on('exit', () => { clipProc = null; registerKey(); send('clips:state', { running: false }); });
  registerKey();
  send('clips:state', { running: true });
  return { ok: true, running: true };
}
function stopClips() { if (clipProc) { clipProc.kill('SIGINT'); setTimeout(() => { if (clipProc) clipProc.kill(); }, 1500); } return { ok: true, running: false }; }

async function saveClip() {
  if (!clipProc) return { ok: false, error: 'A gravação não está ligada.' };
  const ff = await findFfmpeg(); if (!ff) return { ok: false, error: 'FFmpeg não encontrado.' };
  const c = cfgRef.clips, buf = clipBufDir();
  const segs = fsp.readdirSync(buf).filter(f => /^buffer_\d+\.ts$/.test(f))
    .map(f => ({ f, t: fsp.statSync(path.join(buf, f)).mtimeMs })).sort((a, b) => a.t - b.t);
  if (segs.length < 2) return { ok: false, error: 'Buffer ainda vazio. Espere alguns segundos.' };
  const wanted = Math.ceil(c.seconds / c.segment);
  const chosen = segs.slice(0, -1).slice(-wanted); // ignora o segmento em gravação
  const listPath = path.join(buf, 'concat.txt');
  fsp.writeFileSync(listPath, chosen.map(s => `file '${path.join(buf, s.f).replace(/'/g, "'\\''")}'`).join('\n'), 'utf8');
  const out = path.join(clipOutDir(), `clipe-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`);
  const r = await U.run(ff, ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', out], { anyOS: true, timeout: 60000 });
  if (r.code !== 0 || !fsp.existsSync(out)) return { ok: false, error: 'Falha ao salvar o clipe.' };
  send('clips:saved', { file: out });
  return { ok: true, file: out };
}
function listClips() {
  const d = clipOutDir();
  return fsp.readdirSync(d).filter(f => f.toLowerCase().endsWith('.mp4'))
    .map(f => { const st = fsp.statSync(path.join(d, f)); return { name: f, path: path.join(d, f), size: st.size, at: st.mtime.toISOString() }; })
    .sort((a, b) => new Date(b.at) - new Date(a.at));
}

// ───────────── Janela principal ─────────────
// Botões da janela na cor do tema (a barra de título é desenhada pelo app).
const LIGHT_THEMES = ['roxo-claro', 'rosa-claro', 'claro'];
const titleBar = () => ({ color: '#00000000', symbolColor: LIGHT_THEMES.includes(cfgRef && cfgRef.theme) ? '#17132b' : '#F5F5FF', height: 34 });
function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640, show: !startHidden, backgroundColor: '#080817',
    title: 'AfinaPC', autoHideMenuBar: true, titleBarStyle: 'hidden', titleBarOverlay: titleBar(), icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (!quitting && cfgRef && cfgRef.closeToTray && worksInTray(cfgRef)) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; });
}

// O que só funciona com o app aberto: com algo disso ligado, fechar a janela deixa o app na bandeja.
const worksInTray = c => c.overlay.enabled || c.startWithWindows || c.ramAuto || Object.values(c.gameSettings).some(g => g && g.color);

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
      if ('theme' in patch && win && !win.isDestroyed()) win.setTitleBarOverlay(titleBar());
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

  H['clips:status'] = async () => ({ ffmpeg: await findFfmpeg(), running: !!clipProc, outDir: clipOutDir(), cfg: cfgRef.clips });
  H['clips:installFfmpeg'] = async () => {
    const r = await U.run('winget', ['install', '--id', 'Gyan.FFmpeg', '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], { timeout: 300000 });
    return { ok: r.code === 0, out: (r.stdout + r.stderr).trim().slice(-500), ffmpeg: await findFfmpeg() };
  };
  H['clips:start'] = () => startClips();
  H['clips:stop'] = () => stopClips();
  H['clips:save'] = () => saveClip();
  H['clips:list'] = () => listClips();
  H['clips:open'] = () => shell.openPath(clipOutDir());
  H['clips:pickFolder'] = async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled || !r.filePaths[0]) return clipOutDir(); cfgRef = H['cfg:set']({ clips: { ...cfgRef.clips, folder: r.filePaths[0] } }); return clipOutDir(); };
  H['clips:delete'] = name => { if (!/[\\/]/.test(name) && name.toLowerCase().endsWith('.mp4')) { try { require('fs').unlinkSync(path.join(clipOutDir(), name)); } catch { /* ignora */ } } return listClips(); };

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
  background = ctx.background; background.start();
});

app.on('before-quit', e => {
  quitting = true;
  if (!background) return;
  // O Electron não espera promessas ao sair: segura a saída até as cores do jogo voltarem (no máximo 8 s).
  e.preventDefault();
  const bg = background; background = null;
  Promise.race([bg.stop().catch(() => {}), new Promise(r => setTimeout(r, 8000))]).then(() => app.quit());
});
app.on('will-quit', () => { globalShortcut.unregisterAll(); if (sampler) sampler.kill(); if (clipProc) clipProc.kill(); fps.stop(); });
app.on('window-all-closed', () => { if (quitting || !cfgRef || !cfgRef.overlay.enabled) app.quit(); });
