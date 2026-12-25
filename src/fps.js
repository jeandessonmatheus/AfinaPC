'use strict';
// Medidor de FPS opcional: usa o PresentMon (Intel, código aberto) se estiver instalado.
// Sem ele, o overlay mostra "—" no FPS e continua mostrando CPU, GPU e RAM normalmente.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const U = require('./util');

const IGNORE = new Set(['explorer', 'afinapc', 'electron', 'searchhost', 'startmenuexperiencehost', 'shellexperiencehost', 'applicationframehost', 'textinputhost', 'dwm', 'taskmgr', 'cmd', 'powershell', 'windowsterminal', 'code', 'chrome', 'msedge', 'firefox', 'brave']);

class FpsMeter {
  constructor() { this.proc = null; this.target = ''; this.frames = []; this.exe = null; this.value = null; this.timer = null; this.mode = 'v2'; }

  async findExe() {
    if (this.exe && fs.existsSync(this.exe)) return this.exe;
    const local = path.join(U.getDataDir(), 'tools');
    try { const f = fs.readdirSync(local).find(n => /^presentmon.*\.exe$/i.test(n)); if (f) return (this.exe = path.join(local, f)); } catch { /* sem pasta */ }
    const w = await U.run('where.exe', ['PresentMon*.exe']);
    const line = w.stdout.split(/\r?\n/).find(l => /presentmon.*\.exe$/i.test(l.trim()));
    if (line) return (this.exe = line.trim());
    return null;
  }

  async setTarget(name) {
    name = (name || '').toLowerCase();
    if (name === this.target) return;
    this.stop();
    this.target = name;
    if (!name || IGNORE.has(name)) return;
    const exe = await this.findExe();
    if (!exe || this.target !== name || this.proc) return; // a janela pode ter mudado durante a busca
    this.start(exe, this.mode);
  }

  start(exe, mode) {
    const args = mode === 'v2'
      ? ['--process_name', this.target + '.exe', '--session_name', 'AfinaPC', '--output_stdout', '--stop_existing_session', '--no_console_stats', '--terminate_on_proc_exit']
      : ['-process_name', this.target + '.exe', '-session_name', 'AfinaPC', '-output_stdout', '-stop_existing_session', '-no_top', '-terminate_on_proc_exit'];
    const t0 = Date.now();
    let p;
    try { p = spawn(exe, args, { windowsHide: true }); } catch { return; }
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
    p.on('exit', code => {
      if (this.proc !== p) return; // encerrado por nós, em stop()
      this.proc = null;
      if (code !== 0 && Date.now() - t0 < 4000 && mode === 'v2') { this.mode = 'v1'; if (this.target) this.start(exe, 'v1'); }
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

  stop() {
    clearInterval(this.timer); this.timer = null;
    if (this.proc) { try { this.proc.kill(); } catch { /* ignora */ } this.proc = null; }
    this.value = null; this.frames = []; this.target = '';
  }
}

module.exports = { FpsMeter };
