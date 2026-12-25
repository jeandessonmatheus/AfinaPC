'use strict';
const box = document.getElementById('box');
let cfg = null, last = {};

function fmt(v, suf) { return v === null || v === undefined || Number.isNaN(v) ? '—' : v + (suf || ''); }

function render() {
  if (!cfg) return;
  const m = cfg.metrics, s = last;
  const f = s.fps || {};
  const items = [];
  if (m.game) items.push(['JOGO', fmt(s.fg).replace(/[<>&]/g, '')]);
  if (f.blocked && (m.fps || m.frametime || m.low)) items.push(['FPS', 'bloqueado']);
  if (m.fps && !f.blocked) items.push(['FPS', fmt(f.fps)]);
  if (m.frametime && !f.blocked) items.push(['FRAME', f.ms !== undefined ? f.ms + ' ms' : '—']);
  if (m.low && !f.blocked && !f.driver) items.push(['1% LOW', fmt(f.low)]);
  if (m.cpu) items.push(['CPU', fmt(s.cpu, '%')]);
  if (m.cpuT) items.push(['CPU °C', fmt(s.cpuT)]);
  if (m.cpuMhz) items.push(['CPU MHz', fmt(s.mhz)]);
  if (m.gpu) items.push(['GPU', fmt(s.gpu, '%')]);
  if (m.gpuT) items.push(['GPU °C', fmt(s.gpuT)]);
  if (m.gpuW) items.push(['GPU W', fmt(s.gpuW)]);
  if (m.vram) items.push(['VRAM', s.vram !== undefined ? (s.vram / 1073741824).toFixed(1) + ' GB' : '—']);
  if (m.ram) items.push(['RAM', fmt(s.ram, '%')]);
  box.style.setProperty('--op', (cfg.opacity || 70) / 100);
  box.style.setProperty('--z', (cfg.size || 100) / 100);
  box.innerHTML = '<div class="' + (cfg.format === 'h' ? 'h' : 'v') + '">' + items.map(([k, v]) => '<div class="it"><span class="k">' + k + '</span><span class="val">' + v + '</span></div>').join('') + '</div>';
  const r = box.getBoundingClientRect();
  const z = (cfg.size || 100) / 100;
  window.afina.call('overlay:resize', r.width * z + 4, r.height * z + 4).catch(() => {});
}

window.afina.on('overlay:settings', c => { cfg = c; render(); });
window.afina.on('sampler:data', s => { last = s; render(); });
window.afina.on('overlay:drag', on => document.body.classList.toggle('drag', on));
window.afina.call('overlay:get').then(c => { cfg = c; render(); });
