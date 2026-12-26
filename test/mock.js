// Simula o backend para testar a interface fora do Windows.
(function () {
  const listeners = {};
  const T = window.__TWEAKS__;
  const st = {};
  const hw = { os: 'Microsoft Windows 11 Pro', build: '26100', arch: '64 bits', cpu: { name: 'AMD Ryzen 5 7600', cores: 6, threads: 12, mhz: 3800 }, gpus: [{ name: 'AMD Radeon RX 7600', driver: '32.0.1', w: 1920, h: 1080, hz: 240 }], mem: [{ cap: 17179869184, speed: 6000, man: 'Kingston', part: 'FURY', slot: 'DIMM1' }, { cap: 8589934592, speed: 6000, man: 'Kingston', part: 'FURY', slot: 'DIMM2' }], board: { man: 'ASUS', product: 'B650M' }, bios: { ver: '1.2' }, disks: [{ model: 'NVMe 512GB', size: 512e9, iface: 'SCSI' }], vols: [{ id: 'C:', size: 475.8e9, free: 250.8e9 }], battery: false };
  const list = page => T.filter(t => !page || t.pages.includes(page)).map(t => ({ ...t, basic: t.level === 'essential' || (t.level === 'recommended' && t.group !== 'IA'), on: !!st[t.id], unavailable: t.id === 'ai_recall_feature', source: st[t.id] ? 'app' : null }));
  const H = {

    'sys:summary': () => ({ lastBoost: null, lastClean: new Date(Date.now()-864e5).toISOString(), lastTweak: null, applied: Object.keys(st).length }),
    'maint:history': () => [{ id: 'weekly', name: 'Revisão semanal', at: new Date(Date.now()-3*864e5).toISOString(), end: new Date(Date.now()-3*864e5+900000).toISOString(), ok: true, steps: [{ label: 'SFC', code: 0 }, { label: 'DISM', code: 0 }] }],
    'startup:history': () => [{ at: new Date().toISOString(), name: 'Discord', loc: 'HKCU', enabled: false }],
    'clean:history': () => [], 'clean:run': ids => ({ freed: 1.6e9, at: new Date().toISOString(), report: ids.map(id => ({ id, name: id, freed: 1e8 })) }),
    'input:get': () => ({ mouseSpeed: 10, wheelLines: 3, kbDelay: 1, kbSpeed: 31, dblClick: 500 }), 'input:set': () => ({ mouseSpeed: 10, wheelLines: 3, kbDelay: 1, kbSpeed: 31, dblClick: 500 }),
    'appx:list': () => ({ ok: true, items: [{ name: 'Microsoft.BingNews', label: 'Notícias (Microsoft Start)', rec: true, version: '4.1' }, { name: 'Microsoft.WindowsAlarms', label: 'Alarmes e Relógio', rec: false, version: '11.2' }] }),
    'boost:run': () => { const L = window.__L || {}; ['restore','tweaks','clean','ram'].forEach(s => (L['job:step']||[]).forEach(cb => cb({ job: 'boost', step: s, state: 'done', detail: 'ok' }))); return { at: new Date().toISOString(), results: [{ id: 'a', ok: true, name: 'Desligar Copilot' }, { id: 'b', ok: false, name: 'Widgets', error: 'bloqueado por política' }], freed: 2.1e9, ram: { before: 1e10, after: 1.3e10 }, restore: { ok: true }, needsReboot: true }; },
    'update:state': () => window.__UPDATE__ || { status: 'idle', version: null, percent: 0, error: null, portable: false, page: 'https://example.com' },
    'update:check': () => { const u = { status: 'available', version: '1.2.0', percent: 0, error: null, portable: false, page: '' }; (listeners['update:state'] || []).forEach(cb => cb(u)); return u; }, 'update:install': () => true,
    'maint:run': () => ({ ok: true, steps: [] }),
    'cfg:get': () => window.__cfg, 'cfg:set': p => Object.assign(window.__cfg, p, p.overlay ? { overlay: { ...window.__cfg.overlay, ...p.overlay, metrics: { ...window.__cfg.overlay.metrics, ...(p.overlay.metrics || {}) } } } : {}),
    'sys:info': () => ({ hw, admin: false, win: true, packaged: false, version: '1.1.0', user: 'Voce', host: 'PC-TESTE', dataDir: 'C:\\Users\\voce\\AppData\\Roaming\\AfinaPC' }), 'sys:hw': () => hw,
    'tweaks:list': list, 'tweaks:details': id => ({ id, name: 'X', desc: 'd', lines: ['Registro: HKCU\\A = 1'] }),
    'tweaks:apply': ids => ids.map(id => (st[id] = 1, { id, ok: true })), 'tweaks:revert': ids => ids.map(id => (delete st[id], { id, ok: true })),
    'tweaks:recommended': p => list(p).filter(t => !t.on && t.level !== 'optional').map(t => t.id), 'tweaks:history': () => Object.keys(st).map(id => ({ id, at: new Date().toISOString(), name: id, group: 'Geral' })), 'tweaks:revertAll': () => [],
    'ram:info': () => ({ total: 25.6e9, free: 17e9, used: 8.6e9 }), 'ram:procs': () => [{ name: 'chrome', count: 22, ws: 2.1e9, can: true }, { name: 'Discord', count: 6, ws: 6e8 }], 'ram:close': () => 'background', 'ram:free': () => ({ before: 1e10, after: 1.2e10 }),
    'maint:jobs': () => [{ id: 'sfc', name: 'SFC', desc: 'repara', slow: true }, { id: 'dns', name: 'DNS', desc: 'limpa' }, { id: 'video', name: 'Reiniciar o driver de vídeo', desc: 'Usa o atalho do próprio Windows (Win+Ctrl+Shift+B). Resolve tela preta ou congelada sem fechar os programas.', confirm: 'A tela pisca por alguns segundos. Se houver um jogo aberto, ele pode travar ou fechar: salve antes.' }],
    'profiles:list': () => ({ builtin: [{ id: 'equilibrado', name: 'Equilibrado', icon: 'scale', bullets: ['Só essenciais', 'Sem telemetria'], count: 14 }, { id: 'desempenho', name: 'Desempenho', icon: 'gauge', bullets: ['a', 'b'], count: 40 }, { id: 'jogos', name: 'Jogos', icon: 'gamepad-2', bullets: ['a'], count: 47 }, { id: 'economia', name: 'Economia', icon: 'battery', bullets: ['a'], count: 0, revert: true }, { id: 'noai', name: 'Sem IA', icon: 'bot-off', bullets: ['c'], count: 8 }, { id: 'default', name: 'Padrão do Windows', icon: 'rotate-ccw', bullets: ['d'], count: 0, revert: true, danger: true }], custom: [{ name: 'Meu', ids: ['kb_sticky'] }] }),
    'apps:act': () => true,
    'profiles:apply': () => ({ results: [{ id: 'a', ok: true }] }),
    'games:list': () => [{ id: 'steam:1', store: 'Steam', name: 'It Takes Two', settings: {} }, { id: 'epic:2', store: 'Battle.net', name: 'League of Legends', settings: { fso: true } }, { id: 'exe:c', store: 'Adicionado', name: 'FC27', settings: {} }],
    'games:cover': () => null, 'games:play': () => true, 'games:setting': (id, k, v) => ({ [k]: v }),
    'apps:list': () => window.__apps, 'apps:installed': () => ({ ok: true, ids: ['Discord.Discord', 'Git.Git'] }),
    'clean:scan': () => ({ items: [{ id: 'tmpuser', name: 'Temporários do usuário', desc: 'x', bytes: 1.2e6 }, { id: 'browsers', name: 'Cache dos navegadores', desc: 'y', bytes: 1.6e9 }], free: 250.8e9, total: 475.8e9, last: null }),
    'startup:list': () => [{ name: 'EpicGamesLauncher', cmd: '"C:\\Program Files\\Epic\\x.exe" -silent', loc: 'HKCU', enabled: true }, { name: 'SecurityHealth', cmd: '%windir%\\system32\\SecurityHealthSystray.exe', loc: 'HKLM', enabled: false }],
    'checkup:run': () => ({ at: new Date().toISOString(), items: [{ k: 'disk', v: 'C: 250 GB livres', s: 'ok' }, { k: 'tpm', v: { present: true, ready: true, man: 'AMD' }, s: 'ok' }, { k: 'shutdowns', v: 40, s: 'bad' }, { k: 'recycle', v: { bytes: 0, count: 0 }, s: 'ok' }, { k: 'memspeed', v: { cur: 2133, max: 3200 }, s: 'warn' }, { k: 'memkit', v: false, s: 'warn' }, { k: 'memchan', v: { n: 3, ch: 2 }, s: 'ok' }, { k: 'pcie', v: { gpu: 'RX 7600', cur: 8, max: 8, gen: 4, inner: true }, s: 'info' }, { k: 'virt', v: null, s: 'info' }] }),
    'restore:info': () => ({ last: { at: new Date().toISOString(), desc: 'AfinaPC: Revisão semanal' }, history: [] }),
    'def:status': () => ({ dir: 'C:\\Program Files\\AfinaPC', exe: 'C:\\Program Files\\AfinaPC\\AfinaPC.exe', excluded: false, av: ['Windows Defender'] }),
    'gpus:list': () => window.__gpus, 'cputemp:status': () => ({ driver: false }), 'cputemp:install': () => ({ ok: true, driver: true }), 'sampler:start': () => true, 'sampler:stop': () => true,
    'net:packets': () => ({ packets: Array.from({ length: 150 }, (_, i) => ({ i, ms: i % 37 === 0 ? -1 : 20 + (i % 9) * 3 + (i % 50 === 0 ? 240 : 0) })) }),
    'color:get': () => ({ enabled: false, saved: {}, monitors: [{ dev: '\\\\.\\DISPLAY1', name: 'AOC 27G2G8 (240 Hz)', primary: true }, { dev: '\\\\.\\DISPLAY2', name: 'Dell S2721', primary: false }], def: { bright: 1, contrast: 1, gamma: 1, temp: 0 } }),
    'color:apply': () => ({ ok: true }), 'color:reset': () => ({ ok: true }), 'color:resetAll': () => ({ ok: true }),
    'clips:status': () => ({ ffmpeg: 'C:\\ffmpeg\\bin\\ffmpeg.exe', running: false, outDir: 'C:\\Users\\voce\\Videos\\AfinaPC', cfg: { enabled: false, seconds: 30, fps: 60, quality: 'equilibrada', audio: true, key: 'Alt+F10', recKey: 'Alt+F9', folder: null } }),
    'clips:installFfmpeg': () => ({ ok: true, ffmpeg: 'C:\\ffmpeg\\bin\\ffmpeg.exe' }), 'clips:start': () => ({ ok: true, running: true, encoder: 'AMD AMF', gpu: true, audio: true }), 'clips:record': () => ({ ok: true, recording: true }), 'games:overlay': (id, o) => ({ overlay: o }), 'overlay:drag': () => window.__cfg.overlay, 'clips:stop': () => ({ ok: true, running: false }),
    'games:color': (id, c) => ({ color: c }),
    'clips:save': () => ({ ok: true, file: 'clipe.mp4' }), 'clips:list': () => [{ name: 'clipe-2026.mp4', path: 'x', size: 4.2e7, at: new Date().toISOString() }], 'clips:open': () => true, 'clips:delete': () => [], 'clips:pickFolder': () => 'C:\\Users\\voce\\Videos\\AfinaPC',
  };
  window.__L = listeners;
  window.afina = {
    call: async (n, ...a) => { if (!H[n]) throw new Error('mock sem ' + n); return H[n](...a); },
    on: (e, cb) => { (listeners[e] = listeners[e] || []).push(cb); return () => { listeners[e] = listeners[e].filter(x => x !== cb); }; },
  };
  let k = 0; const wave = (base, amp, f) => Math.round(base + amp * Math.sin(k / f) + amp * .4 * Math.sin(k / (f * .37)));
  setInterval(() => { k++; (listeners['sampler:data'] || []).forEach(cb => cb({ cpu: wave(24, 12, 4), gpu: wave(45, 18, 6), ram: wave(36, 3, 9), ramUsed: 8.9e9, ramTotal: 25.6e9, cpuT: wave(52, 5, 7), gpuT: 51, mhz: 3700, vram: 3.2e9, disk: wave(20, 14, 3), down: wave(420, 300, 5) * 1000, up: wave(60, 30, 4) * 1000 })); }, window.__TICK__ || 800);
})();
