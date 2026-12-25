'use strict';
// Medidor de FPS: usa o PresentMon (Intel, código aberto), que vai junto em ps/presentmon.
// Ele lê os eventos de vídeo do Windows, sem entrar no processo do jogo. Precisa de administrador.
const { spawn } = require('child_process');
const path = require('path');
const U = require('./util');

const IGNORE = new Set(['explorer', 'afinapc', 'electron', 'searchhost', 'startmenuexperiencehost', 'shellexperiencehost', 'applicationframehost', 'textinputhost', 'dwm', 'taskmgr', 'cmd', 'powershell', 'windowsterminal', 'code', 'chrome', 'msedge', 'firefox', 'brave']);

const EXE = U.psPath(path.join('presentmon', 'PresentMon.exe'));
const SESSION = ['--session_name', 'AfinaPC']; // nome próprio: não derruba a captura de outros programas

class FpsMeter {
  constructor() { this.proc = null; this.target = ''; this.frames = []; this.value = null; this.timer = null; this.closing = null; }

  async setTarget(name) {
    name = (name || '').toLowerCase();
    if (name === this.target) return;
    this.stop();
    this.target = name;
    if (!name || IGNORE.has(name)) return;
    await this.closing;
    if (this.target === name && !this.proc) this.start(); // a janela pode ter mudado durante a espera
  }

  start() {
    const args = ['--process_name', this.target + '.exe', ...SESSION, '--output_stdout', '--stop_existing_session', '--no_console_stats', '--terminate_on_proc_exit'];
    let p;
    try { p = spawn(EXE, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return; }
    this.proc = p; this.frames = []; let buf = '', idx = -1;
    p.stdout.on('data', d => {
      buf += d.toString('utf8'); let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        const cols = line.split(',');
        if (idx < 0) { idx = cols.indexOf('MsBetweenPresents'); if (idx < 0) idx = cols.indexOf('FrameTime'); continue; }
        const ms = parseFloat(cols[idx]);
        if (ms > 0 && ms < 1000) this.frames.push({ t: Date.now(), ms });
      }
    });
    p.on('error', () => {}); // antivírus pode bloquear: o overlay segue sem FPS
    p.on('exit', code => {
      if (this.proc !== p) return; // encerrado por nós, em stop()
      this.proc = null;
      // 6 = o Windows negou a captura. Acontece com o anti-cheat da EA rodando; não tentar contornar.
      if (code === 6) { clearInterval(this.timer); this.value = { blocked: true }; }
    });
    clearInterval(this.timer);
    this.timer = setInterval(() => this.compute(), 500);
  }

  compute() {
    const now = Date.now();
    this.frames = this.frames.filter(f => now - f.t < 10000);
    const last = this.frames.filter(f => now - f.t < 1000);
    if (!last.length) { this.value = null; return; }
    const avg = last.reduce((a, f) => a + f.ms, 0) / last.length;
    const sorted = this.frames.map(f => f.ms).sort((a, b) => a - b);
    const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))];
    this.value = { fps: Math.round(1000 / avg), ms: Math.round(avg * 10) / 10, low: p99 ? Math.round(1000 / p99) : null };
  }

  // Com a captura negada, vale o FPS que o driver da placa informa (AMD). É uma média: não dá para tirar o 1% low dela.
  read(drvFps) {
    if (!(this.value && this.value.blocked && drvFps)) return this.value;
    return { fps: drvFps, ms: Math.round(10000 / drvFps) / 10, driver: true };
  }

  stop() {
    clearInterval(this.timer); this.timer = null;
    if (this.proc) {
      try { this.proc.kill(); } catch { /* ignora */ }
      this.proc = null;
      // Encerrar o programa não encerra a captura do Windows, que ficaria aberta até reiniciar o PC
      this.closing = new Promise(done => {
        try { spawn(EXE, [...SESSION, '--terminate_existing_session'], { windowsHide: true, stdio: 'ignore' }).on('exit', done).on('error', done); } catch { done(); }
      });
    }
    this.value = null; this.frames = []; this.target = '';
  }
}

module.exports = { FpsMeter };
