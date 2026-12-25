'use strict';
const { app, BrowserWindow, ipcMain, Tray, Menu, globalShortcut, dialog, shell, nativeImage, screen } = require('electron');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const U = require('./src/util');
const { create } = require('./src/handlers');
const { FpsMeter } = require('./src/fps');
const { createClips } = require('./src/clips');
const { createUpdates } = require('./src/update');

app.setName('AfinaPC');
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null, overlay = null, tray = null, sampler = null, pageSampler = false;
let quitting = false, background = null;
const fps = new FpsMeter();
const startHidden = process.argv.includes('--hidden');
const APP_URL_PREFIX = 'file://';

function send(ch, p) {
  for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send(ch, p);
}

// ───────────── Sampler (CPU/GPU/RAM) ─────────────
// O medidor é um powershell.exe à parte: só roda com o overlay ligado ou com uma tela que mostra os números à vista.
function syncSampler() {
  const need = overlayShown || (pageSampler && win && !win.isDestroyed() && win.isVisible() && !win.isMinimized());
  if (!need && sampler) { sampler.kill(); sampler = null; fps.stop(); }
  if (!need || sampler || !U.isWin) return;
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
function onSample(s) {
  const t = os.totalmem(), f = os.freemem();
  s.ram = Math.round(100 * (1 - f / t)); s.ramUsed = t - f; s.ramTotal = t;
  if (overlayOn()) fps.setTarget(s.fg);
  s.fps = fps.value;
  send('sampler:data', s);
}

// ───────────── Overlay ─────────────
let cfgRef = null;
let overlayShown = false, setCfg = null;
const overlayOn = () => overlay && !overlay.isDestroyed() && overlay.isVisible();

// Ajustes do overlay valendo agora: os gerais, com os do jogo aberto por cima.
let gameOverlay = null, dragging = false;
function overlayCfg() {
  const o = cfgRef.overlay, g = gameOverlay || {};
  return { ...o, pos: g.pos || o.pos, metrics: g.metrics || o.metrics };
}
function pushOverlay() {
  if (overlay && !overlay.isDestroyed()) { overlay.webContents.send('overlay:settings', overlayCfg()); placeOverlay(); }
  if (win && !win.isDestroyed()) win.webContents.send('overlay:settings', cfgRef.overlay);
}
function onGame(g) {
  gameOverlay = g;
  showOverlay(g && g.mode ? g.mode === 'on' : cfgRef.overlay.enabled);
  pushOverlay();
}
// Arrastar: o overlay normalmente ignora o mouse; aqui ele passa a aceitar até a pessoa concluir.
function dragOverlay(on) {
  if (on === dragging) return cfgRef.overlay;
  if (on) {
    showOverlay(true); dragging = true;
    overlay.setIgnoreMouseEvents(false);
    overlay.webContents.send('overlay:drag', true);
    return cfgRef.overlay;
  }
  dragging = false;
  if (!overlay || overlay.isDestroyed()) return cfgRef.overlay;
  const b = overlay.getBounds(), d = screen.getDisplayMatching(b), s = d.workArea;
  const part = (v, room) => room > 0 ? Math.max(0, Math.min(1, v / room)) : 0;
  overlay.setIgnoreMouseEvents(true);
  overlay.webContents.send('overlay:drag', false);
  setCfg({ overlay: { pos: 'xy', xy: { display: d.id, x: part(b.x - s.x, s.width - b.width), y: part(b.y - s.y, s.height - b.height) } } });
  if (!(gameOverlay && gameOverlay.mode ? gameOverlay.mode === 'on' : cfgRef.overlay.enabled)) showOverlay(false);
  return cfgRef.overlay;
}

function placeOverlay() {
  if (!overlay || overlay.isDestroyed() || !cfgRef) return;
  if (dragging) return;
  const b = overlay.getBounds(); const m = 12; const { pos, xy } = overlayCfg();
  if (pos === 'xy' && xy) {
    const s = (screen.getAllDisplays().find(x => x.id === xy.display) || screen.getPrimaryDisplay()).workArea;
    return overlay.setPosition(Math.round(s.x + xy.x * Math.max(0, s.width - b.width)), Math.round(s.y + xy.y * Math.max(0, s.height - b.height)));
  }
  const d = screen.getPrimaryDisplay().workArea;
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
  overlay.on('closed', () => { overlay = null; overlayShown = false; syncSampler(); });
}
function showOverlay(on) {
  if (on === overlayShown) return;
  overlayShown = on;
  if (on) {
    ensureOverlay();
    const go = () => { if (!overlayShown || !overlay) return; placeOverlay(); overlay.showInactive(); syncSampler(); overlay.webContents.send('overlay:settings', overlayCfg()); if (dragging) overlay.webContents.send('overlay:drag', true); };
    if (overlay.webContents.isLoading()) overlay.webContents.once('did-finish-load', go); else go();
  } else if (overlay && !overlay.isDestroyed()) { overlay.hide(); syncSampler(); fps.stop(); }
}
function registerKey() {
  globalShortcut.unregisterAll();
  if (!cfgRef) return;
  try {
    globalShortcut.register(cfgRef.overlay.key, () => {
      const on = !overlayOn();
      // Num jogo com regra própria, a tecla vale só para esta partida.
      if (gameOverlay && gameOverlay.mode) return showOverlay(on);
      setCfg({ overlay: { enabled: on } });
    });
  } catch { /* tecla inválida */ }
  if (clips.state().running) {
    // O bipe avisa quem está no jogo, sem ver a janela do app.
    const done = r => { shell.beep(); send('toast', r.ok ? { msg: r.recording ? 'Gravando sem limite.' : 'Clipe salvo.', kind: '' } : { msg: r.error, kind: 'warn' }); };
    for (const [key, fn] of [[cfgRef.clips.key, clips.save], [cfgRef.clips.recKey, clips.record]]) { try { globalShortcut.register(key, () => { fn().then(done); }); } catch { /* tecla inválida */ } }
  }
}

// ───────────── Clipes (gravação em src/clips.js) ─────────────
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

// O FFmpeg não capta o som do Windows; o Chromium capta. Uma janela oculta faz isso e manda o PCM.
let audioWin = null, onPcm = null;
const clipAudio = {
  async start(cb) {
    clipAudio.stop();
    const w = audioWin = new BrowserWindow({ show: false, width: 200, height: 100, webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: 'clip-audio', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
    // O vídeo é obrigatório no pedido: entrega a própria janela vazia, que é descartada em seguida.
    w.webContents.session.setDisplayMediaRequestHandler((req, done) => done({ video: req.frame, audio: 'loopback' }));
    onPcm = cb;
    try {
      await w.loadFile(path.join(__dirname, 'renderer', 'audio.html'));
      await Promise.race([w.webContents.executeJavaScript('window.startCapture()', true), new Promise((_, no) => setTimeout(() => no(new Error('tempo esgotado')), 8000))]);
    } catch (e) { clipAudio.stop(); throw e; }
  },
  stop() { onPcm = null; if (audioWin && !audioWin.isDestroyed()) audioWin.destroy(); audioWin = null; },
};
const clips = createClips({ getCfg: () => cfgRef.clips, bufDir: clipBufDir, outDir: clipOutDir, findFfmpeg, audio: clipAudio, send: (ch, p) => { if (ch === 'clips:state') registerKey(); send(ch, p); }, toast: (msg, kind) => send('toast', { msg, kind }) });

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
  for (const e of ['show', 'hide', 'minimize', 'restore']) win.on(e, syncSampler);
  win.on('closed', () => { win = null; pageSampler = false; syncSampler(); });
}

// O que só funciona com o app aberto: com algo disso ligado, fechar a janela deixa o app na bandeja.
const worksInTray = c => clips.state().running || c.overlay.enabled || c.startWithWindows || c.ramAuto || Object.values(c.gameSettings).some(g => g && (g.color || g.overlay));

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
    send, isPackaged: app.isPackaged, exePath: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, version: app.getVersion(),
    appDir: app.isPackaged ? path.dirname(process.execPath) : __dirname,
    openExternal: url => shell.openExternal(url),
    showSave: async o => { const r = await dialog.showSaveDialog(win, o); return r.canceled ? null : r.filePath; },
    showOpen: async o => { const r = await dialog.showOpenDialog(win, { ...o, properties: ['openFile'] }); return r.canceled ? null : r.filePaths[0]; },
    onConfig: (cfg, patch) => {
      cfgRef = cfg;
      if ('theme' in patch && win && !win.isDestroyed()) win.setTitleBarOverlay(titleBar());
      if (patch.clips) registerKey();
      if (patch.overlay) {
        if ('enabled' in patch.overlay) showOverlay(!!patch.overlay.enabled);
        if (patch.overlay.key) registerKey();
        pushOverlay();
      }
    },
  };
  ctx.onGame = onGame;
  const H = create(ctx);
  setCfg = H['cfg:set'];
  cfgRef = H['cfg:get']();

  // Handlers que dependem do Electron
  H['overlay:resize'] = (w, h) => { if (overlay && !overlay.isDestroyed()) { const s = [Math.max(80, Math.min(900, Math.ceil(w))), Math.max(40, Math.min(900, Math.ceil(h)))]; if (String(overlay.getSize()) !== String(s)) { overlay.setResizable(true); overlay.setSize(...s); overlay.setResizable(false); } placeOverlay(); } return true; };
  H['overlay:get'] = () => overlayCfg();
  H['overlay:drag'] = on => dragOverlay(!!on);
  H['sampler:start'] = () => { pageSampler = true; syncSampler(); return true; };
  H['sampler:stop'] = () => { pageSampler = false; syncSampler(); return true; };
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
    fps.exe = null; fps.stop(); // esquece o jogo atual, para medir sem precisar reabri-lo
    return { ok: r.code === 0, out: (r.stdout + r.stderr).trim().slice(-500), exe: await fps.findExe() };
  };

  // Temperatura da CPU: driver opcional PawnIO, instalado só pelo clique da pessoa.
  const cpuDriver = () => require('fs').existsSync(path.join(process.env.ProgramFiles || 'C:\\Program Files', 'PawnIO', 'PawnIOLib.dll'));
  H['cputemp:status'] = () => ({ driver: cpuDriver() });
  H['cputemp:install'] = async () => {
    const r = await U.run('winget', ['install', '--id', 'namazso.PawnIO', '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], { timeout: 180000 });
    if (cpuDriver() && sampler) { sampler.kill(); sampler = null; syncSampler(); } // o medidor só procura o driver ao abrir
    return { ok: r.code === 0, driver: cpuDriver() };
  };

  H['clips:status'] = async () => ({ ffmpeg: await findFfmpeg(), ...clips.state(), outDir: clipOutDir(), cfg: cfgRef.clips });
  H['clips:installFfmpeg'] = async () => {
    const r = await U.run('winget', ['install', '--id', 'Gyan.FFmpeg', '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], { timeout: 300000 });
    return { ok: r.code === 0, out: (r.stdout + r.stderr).trim().slice(-500), ffmpeg: await findFfmpeg() };
  };
  H['clips:start'] = () => clips.start();
  H['clips:pcm'] = pcm => { if (onPcm && pcm instanceof Int16Array) onPcm(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)); };
  H['clips:record'] = () => clips.record();
  H['clips:stop'] = () => clips.stop();
  H['clips:save'] = () => clips.save();
  H['clips:list'] = () => listClips();
  H['clips:open'] = () => shell.openPath(clipOutDir());
  H['clips:pickFolder'] = async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); if (r.canceled || !r.filePaths[0]) return clipOutDir(); cfgRef = H['cfg:set']({ clips: { ...cfgRef.clips, folder: r.filePaths[0] } }); return clipOutDir(); };
  H['clips:delete'] = name => { if (!/[\\/]/.test(name) && name.toLowerCase().endsWith('.mp4')) { try { require('fs').unlinkSync(path.join(clipOutDir(), name)); } catch { /* ignora */ } } return listClips(); };

  const updates = createUpdates({
    // Carregado só no app instalado: fora dele não há o que atualizar.
    updater: app.isPackaged ? require('electron-updater').autoUpdater : null,
    portable: !!process.env.PORTABLE_EXECUTABLE_FILE, getCfg: () => cfgRef, send, beforeInstall: cleanup,
  });
  H['update:state'] = () => updates.state();
  H['update:check'] = () => updates.check();
  H['update:install'] = () => updates.install();

  ipcMain.handle('api', async (e, name, ...args) => {
    if (!validSender(e)) throw new Error('Origem não permitida.');
    const fn = Object.hasOwn(H, name) && H[name];
    if (!fn) throw new Error('Chamada desconhecida: ' + name);
    return fn(...args);
  });

  createWindow();
  createTray();
  registerKey();
  if (cfgRef.overlay.enabled) showOverlay(true);
  if (cfgRef.color && cfgRef.color.enabled) H['color:applySaved']().catch(() => {});
  background = ctx.background; background.start();
  updates.start();
});

// Antes de sair ou atualizar: devolve as cores do jogo e salva a gravação em curso.
function cleanup() {
  quitting = true;
  const bg = background; background = null;
  if (!bg) return Promise.resolve();
  return Promise.race([Promise.all([bg.stop().catch(() => {}), clips.stop().catch(() => {})]), new Promise(r => setTimeout(r, clips.state().recording ? 60000 : 8000))]);
}
app.on('before-quit', e => {
  quitting = true;
  if (!background) return;
  // O Electron não espera promessas ao sair: segura a saída até a limpeza terminar.
  e.preventDefault();
  cleanup().then(() => app.quit());
});
app.on('will-quit', () => { globalShortcut.unregisterAll(); if (sampler) sampler.kill(); clips.kill(); fps.stop(); });
app.on('window-all-closed', () => { if (quitting || !cfgRef || !cfgRef.overlay.enabled) app.quit(); });
