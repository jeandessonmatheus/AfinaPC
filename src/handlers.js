'use strict';
// Todas as chamadas que o renderer pode fazer. Nada aqui aceita comandos arbitrários vindos da interface:
// os comandos são fixos e os poucos parâmetros (ids, caminhos) são validados.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const U = require('./util');
const T = require('./tweaks');
const watch = require('./gamewatch');
const { run, ps, psFile } = U;

const DEFAULT_CFG = {
  theme: 'roxo', uiRev: 2, userName: '', userEmail: '', effects: true, restorePoint: true, closeToTray: true, startWithWindows: false, autoUpdate: true,
  ramAuto: false, games: [], gameSettings: {}, lastClean: null, lastBoost: null,
  color: { enabled: false, monitors: {} },
  clips: { seconds: 30, fps: 60, quality: 'equilibrada', audio: true, key: 'Alt+F10', recKey: 'Alt+F9', folder: null },
  navOrder: [], seenTour: false, lang: 'pt',
  overlay: {
    enabled: false, key: 'F7', pos: 'tl', format: 'v', opacity: 70, size: 100,
    xy: null, metrics: { game: false, fps: true, frametime: true, low: true, cpu: true, cpuT: true, cpuMhz: false, gpu: true, gpuT: true, gpuMhz: false, gpuW: false, vram: false, ram: true },
  },
};

// Cantos, ou 'xy': o ponto escolhido ao arrastar o overlay na tela.
const OVERLAY_POS = ['tl', 'tr', 'bl', 'br', 'xy'];

function create(ctx) {
  const send = (ch, p) => ctx.send(ch, p);

  // ───────────── Config ─────────────
  function getCfg() {
    const c = U.readJson('config.json', {});
    // O config salvo guarda o tema padrão antigo: quem estava no rosa de fábrica passa para o roxo uma única vez.
    if (!c.uiRev && c.theme === 'rosa') c.theme = 'roxo';
    return { ...DEFAULT_CFG, ...c, clips: { ...DEFAULT_CFG.clips, ...(c.clips || {}) }, overlay: { ...DEFAULT_CFG.overlay, ...(c.overlay || {}), metrics: { ...DEFAULT_CFG.overlay.metrics, ...((c.overlay || {}).metrics || {}) } } };
  }
  function setCfg(patch) {
    const cur = getCfg();
    const next = { ...cur, ...patch };
    if (patch.overlay) next.overlay = { ...cur.overlay, ...patch.overlay, metrics: { ...cur.overlay.metrics, ...(patch.overlay.metrics || {}) } };
    U.writeJson('config.json', next);
    if (ctx.onConfig) ctx.onConfig(next, patch);
    return next;
  }

  // ───────────── Hardware ─────────────
  let hwCache = null, hwAt = 0, hwJob = null;
  function hardware(force) {
    if (!force && hwCache && Date.now() - hwAt < 60000) return Promise.resolve(hwCache);
    return hwJob = hwJob || readHardware().finally(() => { hwJob = null; }); // quem pedir durante a leitura espera a mesma
  }
  async function readHardware() {
    const x = await psFile('hardware.ps1');
    const j = U.parseJson(x, null);
    if (j) { hwCache = j; hwAt = Date.now(); }
    return hwCache || { os: os.type(), cpu: { name: os.cpus()[0] ? os.cpus()[0].model : '', cores: os.cpus().length, threads: os.cpus().length }, gpus: [], mem: [], disks: [], vols: [], battery: false };
  }
  async function hasBattery() { try { return !!(await hardware()).battery; } catch { return false; } }

  // ───────────── Jobs de manutenção ─────────────
  const JOBS = {
    sfc: { name: 'Verificar arquivos do sistema (SFC)', desc: 'Procura e repara arquivos do Windows corrompidos. Leva alguns minutos.', cmd: 'sfc /scannow', slow: true },
    dism_check: { name: 'DISM: verificação rápida da imagem', desc: 'Checa rapidamente se a imagem do Windows está marcada como corrompida.', cmd: 'DISM /Online /Cleanup-Image /CheckHealth' },
    dism_scan: { name: 'DISM: verificação completa da imagem', desc: 'Varre a imagem do Windows em busca de corrupção (sem alterar nada).', cmd: 'DISM /Online /Cleanup-Image /ScanHealth', slow: true },
    dism_restore: { name: 'DISM: reparar a imagem do Windows', desc: 'Repara a imagem usando o Windows Update. Use antes do SFC se ele reclamar de arquivos que não consegue consertar.', cmd: 'DISM /Online /Cleanup-Image /RestoreHealth', slow: true },
    chkdsk: { name: 'Verificar e reparar o disco do sistema', desc: 'Roda o CHKDSK e corrige os erros do sistema de arquivos com o Windows ligado. O que não der para corrigir assim fica para a próxima vez que o PC ligar.', cmd: 'chkdsk %SystemDrive% /scan', slow: true, after: diskAfter,
      confirm: 'O AfinaPC corrige os erros que encontrar. Se algum só puder ser corrigido fora do Windows, o reparo fica agendado para a próxima vez que o PC ligar: pode demorar e não deve ser interrompido.' },
    dns: { name: 'Limpar o cache de DNS', desc: 'Resolve sites que não abrem depois de trocar de rede ou de provedor.', cmd: 'ipconfig /flushdns' },
    iprenew: { name: 'Renovar o IP', desc: 'Solta e renova o endereço IP recebido do roteador.', cmd: 'ipconfig /release & ipconfig /renew' },
    netreset: { name: 'Reiniciar a pilha de rede', desc: 'Reinicia Winsock e TCP/IP e limpa o DNS. Precisa reiniciar o PC depois.', cmd: 'netsh winsock reset & netsh int ip reset & ipconfig /flushdns', reboot: true },
    audio: { name: 'Reiniciar o serviço de áudio', desc: 'Resolve ausência de som ou dispositivos de áudio que sumiram.', cmd: 'net stop audiosrv /y & net stop AudioEndpointBuilder /y & net start AudioEndpointBuilder & net start audiosrv' },
    explorer: { name: 'Reiniciar o Explorer', desc: 'Reinicia a barra de tarefas e as janelas de pasta quando travam.', cmd: 'taskkill /f /im explorer.exe & start explorer.exe' },
    icons: { name: 'Refazer o cache de ícones', desc: 'Conserta ícones em branco ou trocados.', cmd: 'taskkill /f /im explorer.exe & del /a /q "%localappdata%\\IconCache.db" & del /a /f /q "%localappdata%\\Microsoft\\Windows\\Explorer\\iconcache*" & start explorer.exe' },
    spooler: { name: 'Limpar a fila de impressão', desc: 'Para o spooler, apaga trabalhos travados e liga o serviço de novo.', cmd: 'net stop spooler & del /q /f /s "%systemroot%\\System32\\spool\\PRINTERS\\*" & net start spooler' },
    wureset: { name: 'Reiniciar o Windows Update', desc: 'Renomeia as pastas de cache do Windows Update e reinicia os serviços, quando as atualizações travam.', cmd: 'net stop wuauserv & net stop bits & net stop cryptsvc & ren "%systemroot%\\SoftwareDistribution" SoftwareDistribution.bak & ren "%systemroot%\\System32\\catroot2" catroot2.bak & net start cryptsvc & net start bits & net start wuauserv' },
    trim: { name: 'Otimizar o SSD (TRIM)', desc: 'Envia o comando TRIM ao disco C:. Seguro; em HD mecânico não faz nada.', cmd: 'powershell -NoProfile -Command "Optimize-Volume -DriveLetter C -ReTrim -Verbose"' },
    video: { name: 'Reiniciar o driver de vídeo', desc: 'Usa o atalho do próprio Windows (Win+Ctrl+Shift+B). Resolve tela preta ou congelada sem fechar os programas.', file: 'fix-video.ps1', confirm: 'A tela pisca por alguns segundos. Se houver um jogo aberto, ele pode travar ou fechar: salve antes.' },
    bluetooth: { name: 'Reiniciar o Bluetooth', desc: 'Reinicia o serviço do Windows. Resolve fone, controle ou teclado que não conecta.', file: 'fix-bluetooth.ps1', confirm: 'Os aparelhos Bluetooth desconectam por alguns segundos, inclusive mouse e teclado sem fio.' },
    store: { name: 'Reparar a Microsoft Store e o menu Iniciar', desc: 'Registra de novo os dois na sua conta, quando não abrem. Nada é desinstalado.', file: 'fix-store.ps1', confirm: 'A Store e o menu Iniciar fecham durante o reparo e voltam em seguida.' },
    devices: { name: 'Procurar novos aparelhos', desc: 'Faz o Windows detectar de novo pendrives, monitores e webcams que não aparecem.', cmd: 'pnputil /scan-devices' },
  };
  // Códigos do CHKDSK: 0 sem erros, 1 corrigiu, 2 fez faxina, 3 sobrou erro ou não conseguiu verificar.
  // No 3, marca o disco para o Windows verificar e corrigir ao ligar. O "chkdsk /f" faria uma pergunta que muda com o idioma.
  async function diskAfter(id, code) {
    if (code === 1 || code === 2) return { code: 0 };
    if (code !== 3) return { code };
    const x = await run('fsutil', ['dirty', 'set', process.env.SystemDrive || 'C:']);
    if (x.code !== 0) { emit(id, 'Não foi possível agendar o reparo do disco.\n'); return { code }; }
    emit(id, 'Reparo do disco agendado: o Windows corrige na próxima vez que o PC ligar.\n');
    return { code: 0, reboot: true };
  }
  const children = {}; // tarefa → processo dela
  let maintId = null, cancelled = false;

  function emit(job, text) { send('job:log', { job, text }); }

  function streamCmd(job, cmdline) {
    return new Promise(resolve => {
      if (!U.isWin) { emit(job, 'Disponível apenas no Windows.\n'); return resolve(-1); }
      const child = spawn('cmd.exe', ['/d', '/s', '/c', `"chcp 65001>nul & ${cmdline}"`], { windowsHide: true, windowsVerbatimArguments: true });
      children[job] = child;
      const on = d => emit(job, U.decode(d));
      child.stdout.on('data', on); child.stderr.on('data', on);
      child.on('error', e => { emit(job, 'Erro: ' + e.message + '\n'); resolve(-1); });
      child.on('close', code => { delete children[job]; resolve(code); });
    });
  }
  async function streamProc(job, file, args) {
    return new Promise(resolve => {
      if (!U.isWin) { emit(job, 'Disponível apenas no Windows.\n'); return resolve(-1); }
      let child;
      try { child = spawn(file, args, { windowsHide: true }); } catch (e) { emit(job, 'Erro: ' + e.message + '\n'); return resolve(-1); }
      children[job] = child;
      const on = d => emit(job, U.decode(d));
      child.stdout.on('data', on); child.stderr.on('data', on);
      child.on('error', e => { emit(job, 'Erro: ' + e.message + '\n'); resolve(-1); });
      child.on('close', code => { delete children[job]; resolve(code); });
    });
  }

  async function maintRun(id) {
    if (maintId) throw new Error('Já há uma tarefa em andamento.');
    maintId = id;
    try { return await maintSteps(id); } finally { maintId = null; }
  }
  async function maintSteps(id) {
    cancelled = false;
    const steps = [];
    if (id === 'weekly') {
      steps.push({ label: 'Criando ponto de restauração', fn: async () => { const r = await T.restorePoint('Revisão semanal'); emit('weekly', r.ok ? 'Ponto criado.\n' : 'Aviso: ' + r.msg + '\n'); } });
      for (const j of ['sfc', 'dism_restore', 'chkdsk', 'dns', 'trim']) steps.push({ label: JOBS[j].name, cmd: JOBS[j].cmd, after: JOBS[j].after });
      steps.push({ label: 'Limpando arquivos temporários', fn: async () => { const r = await cleanRun(['tmpuser', 'tmpwin']); emit('weekly', `Liberado: ${fmtBytes(r.freed)}\n`); } });
    } else if (JOBS[id]) steps.push({ label: JOBS[id].name, cmd: JOBS[id].cmd, file: JOBS[id].file, after: JOBS[id].after });
    else throw new Error('Tarefa desconhecida.');
    let ok = true, reboot = false;
    const started = new Date().toISOString();
    const stepRes = [];
    for (let i = 0; i < steps.length; i++) {
      if (cancelled) { emit(id, '\nCancelado.\n'); ok = false; stepRes.push({ label: 'Cancelado', code: -2 }); break; }
      const s = steps[i];
      emit(id, `\n=== ${i + 1}/${steps.length}: ${s.label} ===\n`);
      send('job:step', { job: id, index: i, total: steps.length, label: s.label, state: 'run' });
      let code = 0;
      if (s.fn) { try { await s.fn(); } catch (e) { code = 1; emit(id, 'Erro: ' + e.message + '\n'); } } else { code = await (s.file ? streamProc(id, 'powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', U.psPath(s.file)]) : streamCmd(id, s.cmd)); if (s.after && !cancelled) { const r = await s.after(id, code); code = r.code; reboot = reboot || !!r.reboot; } if (code !== 0) emit(id, `(terminou com código ${code})\n`); }
      stepRes.push({ label: s.label, code });
      send('job:step', { job: id, index: i, total: steps.length, label: s.label, state: code === 0 ? 'done' : 'fail' });
    }
    const name = id === 'weekly' ? 'Revisão semanal' : JOBS[id].name;
    const hist = U.readJson('maint-history.json', []);
    hist.unshift({ id, name, at: started, end: new Date().toISOString(), ok: ok && stepRes.every(s => s.code === 0), steps: stepRes });
    U.writeJson('maint-history.json', hist.slice(0, 60));
    send('job:done', { job: id, ok });
    return { ok, steps: stepRes, reboot };
  }
  function maintCancel() {
    cancelled = true;
    const c = children[maintId]; // só o da manutenção: pode haver um app sendo instalado em outra tela
    if (c && c.pid) run('taskkill', ['/pid', String(c.pid), '/t', '/f']);
  }

  // ───────────── Limpeza ─────────────
  const B = '%LOCALAPPDATA%\\';
  const CLEAN = [
    { id: 'tmpuser', name: 'Arquivos temporários do usuário', desc: 'Pasta %TEMP%: sobras de instaladores e programas (arquivos com mais de 2 horas).', paths: ['%TEMP%'], age: 2 },
    { id: 'tmpwin', name: 'Arquivos temporários do Windows', desc: 'Pasta C:\\Windows\\Temp (arquivos com mais de 2 horas).', paths: ['%SystemRoot%\\Temp'], age: 2 },
    { id: 'recycle', name: 'Lixeira', desc: 'Esvazia a Lixeira de todas as unidades.', special: 'recycle' },
    { id: 'wu', name: 'Cache do Windows Update', desc: 'Atualizações já baixadas e instaladas. O serviço é parado durante a limpeza.', paths: ['%SystemRoot%\\SoftwareDistribution\\Download'], age: 0, services: ['wuauserv', 'bits'] },
    { id: 'do', name: 'Cache de Otimização de Entrega', desc: 'Cópias de atualizações compartilhadas com outros PCs.', paths: ['%SystemRoot%\\ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache'], age: 0 },
    { id: 'wer', name: 'Relatórios de erro do Windows', desc: 'Relatórios de falhas já enviados ou na fila.', paths: ['%ProgramData%\\Microsoft\\Windows\\WER\\ReportArchive', '%ProgramData%\\Microsoft\\Windows\\WER\\ReportQueue', B + 'Microsoft\\Windows\\WER'], age: 0 },
    { id: 'dumps', name: 'Despejos de memória de programas', desc: 'Arquivos de falha (minidump, MEMORY.DMP, CrashDumps).', paths: ['%SystemRoot%\\Minidump', '%SystemRoot%\\MEMORY.DMP', B + 'CrashDumps'], age: 0 },
    { id: 'shader', name: 'Cache de shaders (DirectX, NVIDIA, AMD)', desc: 'Os jogos recriam esse cache na próxima abertura (a primeira partida pode engasgar um pouco).', paths: [B + 'D3DSCache', B + 'NVIDIA\\DXCache', B + 'NVIDIA\\GLCache', B + 'AMD\\DxCache', B + 'AMD\\DxcCache', B + 'AMD\\GLCache'], age: 0 },
    { id: 'browsers', name: 'Cache dos navegadores', desc: 'Chrome, Edge, Brave e Firefox. Feche os navegadores antes. Senhas e histórico não são tocados.', paths: [
      B + 'Google\\Chrome\\User Data\\*\\Cache', B + 'Google\\Chrome\\User Data\\*\\Code Cache', B + 'Google\\Chrome\\User Data\\*\\GPUCache',
      B + 'Microsoft\\Edge\\User Data\\*\\Cache', B + 'Microsoft\\Edge\\User Data\\*\\Code Cache', B + 'Microsoft\\Edge\\User Data\\*\\GPUCache',
      B + 'BraveSoftware\\Brave-Browser\\User Data\\*\\Cache', B + 'BraveSoftware\\Brave-Browser\\User Data\\*\\Code Cache', B + 'BraveSoftware\\Brave-Browser\\User Data\\*\\GPUCache',
      B + 'Mozilla\\Firefox\\Profiles\\*\\cache2'], age: 0 },
    { id: 'thumbs', name: 'Cache de miniaturas', desc: 'Miniaturas e ícones do Explorer; são recriados sozinhos.', paths: [B + 'Microsoft\\Windows\\Explorer\\thumbcache_*.db', B + 'Microsoft\\Windows\\Explorer\\iconcache_*.db'], age: 0 },
    { id: 'prefetch', name: 'Arquivos Prefetch', desc: 'Dados de pré-carregamento de programas; o Windows recria.', paths: ['%SystemRoot%\\Prefetch'], age: 0 },
  ];
  const expandEnv = s => s.replace(/%([^%]+)%/g, (m, v) => process.env[v] || process.env[v.toUpperCase()] || m);
  async function glob(p) {
    const parts = expandEnv(p).split(/[\\/]/);
    let cur = [parts.shift() + '\\'];
    for (const seg of parts) {
      const next = [];
      for (const base of cur) {
        if (seg.includes('*')) {
          const re = new RegExp('^' + seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$', 'i');
          try { for (const e of await fsp.readdir(base)) if (re.test(e)) next.push(path.join(base, e)); } catch { /* ignora */ }
        } else next.push(path.join(base, seg));
      }
      cur = next;
    }
    return cur;
  }
  async function walk(p, minAge, del, depth, acc) {
    let st; try { st = await fsp.lstat(p); } catch { return; }
    // Cópia e extração mantêm a data de modificação antiga: vale a mais recente entre modificado, alterado e criado neste PC.
    const idle = Date.now() - Math.max(st.mtimeMs, st.ctimeMs, st.birthtimeMs) >= minAge;
    if (st.isDirectory()) {
      let ents = []; try { ents = await fsp.readdir(p, { withFileTypes: true }); } catch { return; }
      // Arquivos da mesma pasta em paralelo, pastas uma de cada vez: rápido sem abrir milhares de pastas juntas.
      const go = e => walk(path.join(p, e.name), minAge, del, depth + 1, acc);
      await Promise.all(ents.filter(e => !e.isDirectory()).map(go));
      for (const e of ents) if (e.isDirectory()) await go(e);
      if (del && depth > 0 && idle) { try { await fsp.rmdir(p); } catch { /* não vazio */ } }
    } else if (idle) {
      if (del) { try { await fsp.unlink(p); acc.bytes += st.size; } catch { /* em uso */ } } else acc.bytes += st.size;
    }
  }
  async function sizeOfCat(c, del) {
    const acc = { bytes: 0 };
    for (const pat of c.paths || []) for (const p of await glob(pat)) await walk(p, (c.age || 0) * 3600 * 1000, del, 0, acc);
    return acc.bytes;
  }
  async function recycleSize() {
    const x = await ps("$s=0;$sh=New-Object -ComObject Shell.Application;foreach($i in $sh.NameSpace(10).Items()){$s+=$i.Size};$s");
    return parseInt(x.stdout.trim(), 10) || 0;
  }
  async function cleanScan() {
    const out = await Promise.all(CLEAN.map(async c => ({ id: c.id, name: c.name, desc: c.desc, bytes: c.special === 'recycle' ? await recycleSize() : await sizeOfCat(c, false) })));
    let free = 0, total = 0;
    try { const s = await fsp.statfs(process.env.SystemDrive ? process.env.SystemDrive + '\\' : 'C:\\'); free = s.bavail * s.bsize; total = s.blocks * s.bsize; } catch { /* sem statfs */ }
    return { items: out, free, total, last: getCfg().lastClean };
  }
  async function cleanRun(ids) {
    let freed = 0; const report = [];
    for (const c of CLEAN.filter(x => ids.includes(x.id))) {
      let f = 0;
      if (c.special === 'recycle') { f = await recycleSize(); await ps('Clear-RecycleBin -Force -ErrorAction SilentlyContinue'); }
      else {
        if (c.services) for (const s of c.services) await run('net', ['stop', s]);
        f = await sizeOfCat(c, true);
        if (c.services) for (const s of c.services) await run('net', ['start', s]);
      }
      freed += f; report.push({ id: c.id, name: c.name, freed: f });
    }
    const at = new Date().toISOString();
    setCfg({ lastClean: at });
    const hist = U.readJson('clean-history.json', []); hist.unshift({ at, freed, report }); U.writeJson('clean-history.json', hist.slice(0, 30));
    return { freed, report, at };
  }
  const fmtBytes = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : (b / 1e6).toFixed(1) + ' MB';

  // ───────────── RAM ─────────────
  function ramInfo() { const t = os.totalmem(), f = os.freemem(); return { total: t, free: f, used: t - f }; }
  async function ramFree(auto) { const x = await psFile('free-ram.ps1', auto === true ? ['-Auto'] : []); return U.parseJson(x, { before: 0, after: 0 }); }
  const selfName = path.basename(ctx.exePath || process.execPath, '.exe');
  async function ramProcs() { const x = await psFile('ram-list.ps1', ['-Self', selfName]); return [].concat(U.parseJson(x, []) || []); }
  // Pede para o programa fechar (como clicar no X); quem decide o que pode ser fechado é o script.
  async function ramClose(name) {
    if (typeof name !== 'string' || !name || name.length > 120 || name.startsWith('-')) throw new Error('Programa inválido.');
    const r = U.parseJson(await psFile('ram-list.ps1', ['-Self', selfName, '-Close', name]), null);
    if (!r) throw new Error('Não foi possível fechar o programa.');
    if (r.state === 'denied') throw new Error('Este programa já fechou ou não pode ser fechado por aqui.');
    return r.state;
  }

  // ───────────── Inicialização ─────────────
  async function startupList() { const x = await psFile('startup-list.ps1'); return [].concat(U.parseJson(x, []) || []); }
  async function startupToggle(loc, name, enable) {
    if (!['HKCU', 'HKLM', 'HKLM32', 'FOLDERUSER', 'FOLDERALL'].includes(loc)) throw new Error('Local inválido.');
    const x = await psFile('startup-toggle.ps1', ['-Loc', loc, '-Name', String(name), '-Enable', enable ? '1' : '0']);
    if (x.code !== 0) throw new Error(x.stderr.trim() || 'Não foi possível alterar (execute como administrador).');
    const hist = U.readJson('startup-history.json', []);
    hist.unshift({ at: new Date().toISOString(), name: String(name), loc, enabled: !!enable });
    U.writeJson('startup-history.json', hist.slice(0, 100));
    return true;
  }

  // ───────────── Mouse e teclado (configurações nativas do Windows) ─────────────
  const INPUT_RANGE = { mouseSpeed: [1, 20], wheelLines: [1, 20], kbDelay: [0, 3], kbSpeed: [0, 31], dblClick: [200, 900] };
  async function inputGet() { const x = await psFile('input.ps1', ['-Action', 'get']); return U.parseJson(x, null); }
  async function inputSet(key, val) {
    const r = INPUT_RANGE[key]; if (!r) throw new Error('Configuração inválida.');
    val = Math.round(Number(val)); if (!(val >= r[0] && val <= r[1])) throw new Error('Valor fora do limite.');
    const x = await psFile('input.ps1', ['-Action', 'set', '-Key', key, '-Value', String(val)]);
    if (x.code !== 0) throw new Error('O Windows recusou a mudança.');
    return inputGet();
  }

  // ───────────── Apps pré-instalados (Appx) ─────────────
  const BLOAT = [
    ['Microsoft.BingNews', 'Notícias (Microsoft Start)', true], ['Microsoft.BingWeather', 'Clima', false], ['Microsoft.GetHelp', 'Obter Ajuda', true],
    ['Microsoft.Getstarted', 'Dicas', true], ['Microsoft.MicrosoftSolitaireCollection', 'Microsoft Solitaire Collection', true], ['Microsoft.WindowsFeedbackHub', 'Hub de Feedback', true],
    ['Microsoft.WindowsMaps', 'Mapas', true], ['Clipchamp.Clipchamp', 'Clipchamp', true], ['Microsoft.549981C3F5F10', 'Cortana', true],
    ['Microsoft.MicrosoftOfficeHub', 'Microsoft 365 (Office)', true], ['Microsoft.PowerAutomateDesktop', 'Power Automate', true], ['Microsoft.BingSearch', 'Pesquisa do Bing', true],
    ['Microsoft.Windows.DevHome', 'Dev Home', true], ['MicrosoftTeams', 'Teams (pessoal, antigo)', true], ['MSTeams', 'Microsoft Teams', false],
    ['Microsoft.People', 'Pessoas', false], ['Microsoft.Todos', 'Microsoft To Do', false], ['Microsoft.ZuneVideo', 'Filmes e TV', false],
    ['Microsoft.YourPhone', 'Vincular ao Celular', false], ['Microsoft.WindowsAlarms', 'Alarmes e Relógio', false], ['Microsoft.MicrosoftStickyNotes', 'Notas Autoadesivas', false],
    ['Microsoft.OutlookForWindows', 'Outlook (novo)', false], ['Microsoft.WindowsSoundRecorder', 'Gravador de Som', false], ['Microsoft.Copilot', 'Copilot', false],
  ];
  async function appxList() {
    const x = await ps('Get-AppxPackage | Select-Object Name, Version | ConvertTo-Json -Compress');
    const inst = [].concat(U.parseJson(x, []) || []);
    const map = new Map(inst.map(a => [a.Name, a.Version]));
    return { ok: x.code === 0, items: BLOAT.filter(([n]) => map.has(n)).map(([n, label, rec]) => ({ name: n, label, rec, version: map.get(n) })) };
  }
  async function appxRemove(names) {
    const valid = new Set(BLOAT.map(b => b[0]));
    const res = [];
    for (const n of (names || []).filter(x => valid.has(x))) {
      const x = await ps(`Get-AppxPackage -Name '${U.psq(n)}' | Remove-AppxPackage`);
      res.push({ name: n, ok: x.code === 0, error: x.code === 0 ? null : (x.stderr.trim().split('\n')[0] || 'falhou') });
    }
    const hist = U.readJson('appx-history.json', []); hist.unshift({ at: new Date().toISOString(), removed: res.filter(r => r.ok).map(r => r.name) }); U.writeJson('appx-history.json', hist.slice(0, 50));
    return res;
  }

  // ───────────── Check-up, restauração, defender ─────────────
  async function checkup() { const x = await psFile('checkup.ps1', [], { timeout: 180000 }); return { at: new Date().toISOString(), items: [].concat(U.parseJson(x, []) || []) }; }
  async function restoreInfo() {
    const x = await ps("$rp=Get-ComputerRestorePoint | Sort-Object SequenceNumber -Descending | Select-Object -First 1; if($rp){ @{ desc=$rp.Description; at=[Management.ManagementDateTimeConverter]::ToDateTime($rp.CreationTime).ToString('o') } | ConvertTo-Json -Compress } else { 'null' }");
    return { last: U.parseJson(x, null), history: T.history() };
  }
  const appDir = () => ctx.appDir;
  // A portátil fica numa pasta que qualquer programa altera: liberar no antivírus ou abrir como administrador dali abriria uma porta.
  const installedOnly = () => { if (process.env.PORTABLE_EXECUTABLE_FILE) throw new Error('Disponível só na versão instalada: a portátil fica numa pasta que outros programas podem alterar.'); };
  async function defStatus() {
    const dir = appDir();
    const x = await ps(`$p=Get-MpPreference; @{ excluded=[bool](@($p.ExclusionPath) -contains '${U.psq(dir)}'); av=@(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | ForEach-Object { $_.displayName }) } | ConvertTo-Json -Compress`);
    const j = U.parseJson(x, { excluded: false, av: [] }) || {};
    return { dir, exe: ctx.exePath, excluded: !!j.excluded, av: [].concat(j.av || []) };
  }
  async function defAllow(on) {
    if (on) installedOnly();
    const dir = U.psq(appDir());
    const x = await ps(on ? `Add-MpPreference -ExclusionPath '${dir}'` : `Remove-MpPreference -ExclusionPath '${dir}'`);
    if (x.code !== 0) throw new Error(x.stderr.trim() || 'O Defender recusou (outro antivírus pode estar no controle).');
    return defStatus();
  }

  // ───────────── Perfis e Boost ─────────────
  const OPT_PAGES = ['debloat', 'windows', 'mouse', 'keyboard', 'gpu'];
  async function basicIds() {
    const bat = await hasBattery();
    return T.C.filter(t => t.level !== 'optional' && !(t.group === 'IA' && t.level !== 'essential') && t.pages.some(p => OPT_PAGES.includes(p)) && !(bat && t.lap)).map(t => t.id);
  }
  const aiIds = () => T.C.filter(t => t.pages.includes('ai') && !['ai_apps', 'ai_chrome', 'ai_brave'].includes(t.id)).map(t => t.id);
  const POWER_IDS = ['win_powerplan', 'gpu_aspm', 'win_wifi_power', 'win_usb_suspend', 'win_parking', 'win_powerthrottle'];
  async function profileIds(id) {
    const bat = await hasBattery();
    if (id === 'equilibrado') return T.C.filter(t => t.level === 'essential' && t.pages.some(p => OPT_PAGES.includes(p))).map(t => t.id);
    if (id === 'desempenho' || id === 'basic') return basicIds();
    if (id === 'jogos') {
      const b = await basicIds();
      const extra = T.C.filter(t => t.pages.some(p => OPT_PAGES.includes(p)) && t.tags.some(x => x === 'FPS' || x === 'INPUT LAG') && !(bat && t.lap) && !['win_parking', 'win_memcomp', 'win_nagle', 'win_fso', 'kb_altshift'].includes(t.id)).map(t => t.id);
      return [...new Set([...b, ...extra])];
    }
    if (id === 'noai') return aiIds();
    return null;
  }
  async function profilesList() {
    const bat = await hasBattery();
    const [eq, de, jo] = await Promise.all([profileIds('equilibrado'), profileIds('desempenho'), profileIds('jogos')]);
    const applied = new Set(T.history().map(h => h.id));
    return {
      builtin: [
        { id: 'equilibrado', name: 'Equilibrado', icon: 'scale', bullets: ['Só os ajustes essenciais, seguros em qualquer PC', 'Menos telemetria e sem apps patrocinados', 'Não mexe em energia nem em desempenho'], count: eq.length },
        { id: 'desempenho', name: 'Desempenho', icon: 'gauge', bullets: ['Essenciais e recomendados de todas as páginas', 'Serviços inúteis em modo manual', 'Plano de energia AfinaPC' + (bat ? ' (fora no notebook)' : ''), 'Teclado e mouse sem atraso'], count: de.length },
        { id: 'jogos', name: 'Jogos', icon: 'gamepad-2', bullets: ['Tudo do Desempenho', 'Mais os opcionais de FPS e input lag', 'Sem captura da Game Bar, USB sem suspensão'], count: jo.length },
        { id: 'economia', name: 'Economia', icon: 'battery', bullets: ['Desfaz os ajustes que gastam mais energia', 'Volta o plano de energia Equilibrado do Windows', 'Bom para notebook na bateria'], count: POWER_IDS.filter(i => applied.has(i)).length, revert: true },
        { id: 'noai', name: 'Sem IA', icon: 'bot-off', bullets: ['Copilot e Recall desligados', 'Clique para Fazer desligado', 'Sem IA no Paint, Bloco de Notas e Edge', 'Pesquisa sem Bing e sem nuvem'], count: aiIds().length },
        { id: 'default', name: 'Padrão do Windows', icon: 'rotate-ccw', bullets: ['Desfaz tudo o que o AfinaPC aplicou', 'Volta os valores originais do histórico'], count: applied.size, revert: true, danger: true },
      ],
      custom: U.readJson('profiles.json', []),
    };
  }
  async function applyProfile(id) {
    const cfg = getCfg();
    emitBoost('Aplicando perfil…\n');
    if (id === 'default') { const ids = T.history().map(h => h.id); const r = await T.revertMany(ids, l => emitBoost(l + '\n')); return { results: r }; }
    if (id === 'economia') {
      const applied = new Set(T.history().map(h => h.id));
      const r = await T.revertMany(POWER_IDS.filter(i => applied.has(i)), l => emitBoost(l + '\n'));
      await run('powercfg', ['/setactive', '381b4222-f694-41f0-9685-ff5bb260df2e']);
      emitBoost('Plano de energia Equilibrado ativado.\n');
      return { results: r };
    }
    let ids = await profileIds(id);
    if (!ids) { const p = U.readJson('profiles.json', []).find(x => x.name === id); if (!p) throw new Error('Perfil não encontrado.'); ids = p.ids.filter(i => T.byId[i]); }
    const st = await T.readStates(ids.map(i => T.byId[i]));
    ids = ids.filter(i => !st[i].on && !st[i].unavailable);
    if (cfg.restorePoint && ids.length) { emitBoost('Criando ponto de restauração…\n'); const rp = await T.restorePoint('Antes do perfil'); emitBoost(rp.ok ? 'Ponto criado.\n' : 'Aviso: ' + rp.msg + '\n'); }
    const r = await T.applyMany(ids, l => emitBoost(l + '\n'));
    return { results: r };
  }
  function emitBoost(t) { send('job:log', { job: 'boost', text: t }); }
  const step = (s, state, detail) => send('job:step', { job: 'boost', step: s, state, detail: detail || '' });
  async function boostRun(opts) {
    opts = opts || {};
    const cfg = getCfg();
    emitBoost('Iniciando a otimização completa…\n');
    let results = [], ram = null, freed = 0, restore = null;
    let ids = [];
    if (opts.tweaks !== false) {
      ids = await basicIds();
      const st = await T.readStates(ids.map(i => T.byId[i]));
      ids = ids.filter(i => !st[i].on && !st[i].unavailable);
    }
    if (opts.restore !== false && cfg.restorePoint && ids.length) {
      step('restore', 'run'); emitBoost('Criando ponto de restauração…\n');
      restore = await T.restorePoint('Otimização completa');
      emitBoost(restore.ok ? 'Ponto criado.\n' : 'Aviso: ' + restore.msg + '\n');
      step('restore', restore.ok ? 'done' : 'fail', restore.ok ? 'Ponto criado' : restore.msg);
    } else step('restore', 'skip', ids.length ? 'Desligado nas configurações' : 'Nada a aplicar');
    if (opts.tweaks !== false) {
      step('tweaks', 'run', `0 de ${ids.length}`);
      emitBoost(`${ids.length} ajuste(s) a aplicar.\n`);
      let n = 0;
      for (const id of ids) {
        const r = await T.applyMany([id], l => emitBoost(l + '\n'));
        results.push(...r); n++;
        step('tweaks', 'run', `${n} de ${ids.length}`);
      }
      const ok = results.filter(r => r.ok).length;
      step('tweaks', results.length && ok < results.length ? 'fail' : 'done', ids.length ? `${ok} de ${ids.length} aplicados` : 'Tudo já estava ativo');
    } else step('tweaks', 'skip');
    if (opts.clean !== false) {
      step('clean', 'run'); emitBoost('Limpando arquivos temporários…\n');
      const c = await cleanRun(['tmpuser', 'tmpwin', 'wu', 'do', 'wer', 'dumps', 'thumbs']); freed = c.freed;
      emitBoost(`Liberado: ${fmtBytes(freed)}\n`); step('clean', 'done', fmtBytes(freed) + ' liberados');
    } else step('clean', 'skip');
    if (opts.ram !== false) {
      step('ram', 'run'); emitBoost('Liberando RAM…\n');
      ram = await ramFree(); emitBoost(`RAM livre: ${fmtBytes(ram.before)} → ${fmtBytes(ram.after)}\n`);
      step('ram', 'done', `${fmtBytes(Math.max(0, ram.after - ram.before))} recuperados`);
    } else step('ram', 'skip');
    emitBoost('\nConcluído.\n');
    const at = new Date().toISOString();
    setCfg({ lastBoost: at });
    send('job:done', { job: 'boost', ok: true });
    return { at, results: results.map(r => ({ ...r, name: T.byId[r.id] ? T.byId[r.id].name : r.id })), freed, ram, restore, needsReboot: results.some(r => r.ok && T.byId[r.id] && T.byId[r.id].reboot) };
  }

  // ───────────── Jogos ─────────────
  // Executáveis do jogo, do maior para o menor. Jogos em Unreal guardam o .exe em Jogo\Binaries\Win64.
  async function gameExes(dir) {
    const found = [];
    async function scan(d, depth) {
      let ents = []; try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        const p = path.join(d, e.name);
        if (e.isDirectory() && depth < 4) await scan(p, depth + 1);
        else if (e.isFile() && /\.exe$/i.test(e.name) && !/unins|crash|^crs-|redist|setup|installer|eac|battleye|vc_?redist|dxsetup|helper/i.test(e.name)) {
          try { found.push({ p, size: (await fsp.stat(p)).size }); } catch { /* ignora */ }
        }
      }
    }
    await scan(dir, 0);
    return found.sort((x, y) => y.size - x.size).map(x => x.p);
  }
  const exeGuess = async dir => (await gameExes(dir))[0] || null;
  // Nomes de processo que indicam que o jogo está aberto (launchers não contam).
  async function gameNames(g) {
    const exes = g.store === 'Adicionado' ? [g.exe] : [g.exe, ...await gameExes(g.dir)].filter(Boolean);
    const names = [...new Set(exes.map(e => path.basename(e).toLowerCase()))];
    const game = names.filter(n => !/launcher|server|config/.test(n));
    return game.length ? game : names;
  }
  async function detectGames() {
    const games = [];
    // Steam
    try {
      const q = await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath']);
      const sp = (q.stdout.match(/SteamPath\s+REG_SZ\s+(.+)/) || [])[1];
      if (sp) {
        const libs = new Set([path.normalize(sp.trim())]);
        try {
          const vdf = await fsp.readFile(path.join(sp.trim(), 'steamapps', 'libraryfolders.vdf'), 'utf8');
          for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.add(path.normalize(m[1].replace(/\\\\/g, '\\')));
        } catch { /* sem vdf */ }
        for (const lib of libs) {
          const sa = path.join(lib, 'steamapps');
          let files = []; try { files = (await fsp.readdir(sa)).filter(f => /^appmanifest_\d+\.acf$/.test(f)); } catch { continue; }
          for (const f of files) {
            try {
              const t = await fsp.readFile(path.join(sa, f), 'utf8');
              const appid = (t.match(/"appid"\s+"(\d+)"/) || [])[1]; const name = (t.match(/"name"\s+"([^"]+)"/) || [])[1]; const idir = (t.match(/"installdir"\s+"([^"]+)"/) || [])[1];
              if (appid && name && !/Steamworks|Redistributable|Proton|Steam Linux/i.test(name)) games.push({ id: 'steam:' + appid, store: 'Steam', name, dir: path.join(sa, 'common', idir || ''), launch: { type: 'steam', appid } });
            } catch { /* ignora */ }
          }
        }
      }
    } catch { /* sem steam */ }
    // Epic
    try {
      const md = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
      for (const f of (await fsp.readdir(md)).filter(f => f.endsWith('.item'))) {
        try {
          const j = JSON.parse(await fsp.readFile(path.join(md, f), 'utf8'));
          if (!j.DisplayName || !j.InstallLocation || j.bIsIncompleteInstall) continue;
          if (j.AppCategories && !j.AppCategories.includes('games')) continue;
          games.push({ id: 'epic:' + j.AppName, store: 'Epic', name: j.DisplayName, dir: j.InstallLocation, exe: j.LaunchExecutable ? path.join(j.InstallLocation, j.LaunchExecutable) : null, launch: { type: 'epic', uri: `com.epicgames.launcher://apps/${j.CatalogNamespace}%3A${j.CatalogItemId}%3A${j.AppName}?action=launch&silent=true` } });
        } catch { /* ignora */ }
      }
    } catch { /* sem epic */ }
    for (const g of await storeGames()) {
      // O mesmo jogo pode aparecer em duas lojas (jogo da EA comprado na Steam): fica o primeiro.
      if (games.some(x => inside(g.dir, x.dir))) continue;
      const launch = g.store !== 'Xbox' ? { type: 'exe' } : g.aumid ? { type: 'app', aumid: g.aumid } : { type: 'exe' };
      games.push({ id: `${g.store.toLowerCase()}:${g.id}`, store: g.store, name: g.name, dir: g.dir, exe: g.exe || null, launch });
    }
    return games;
  }
  const inside = (p, dir) => { const r = path.relative(dir, p); return !r || (!r.startsWith('..') && !path.isAbsolute(r)); };
  // A leitura pelo PowerShell leva mais de 1 s: vale por 1 minuto.
  let storeCache = null, storeAt = 0;
  async function storeGames() {
    if (!storeCache || Date.now() - storeAt > 60000) { storeCache = [].concat(U.parseJson(await psFile('games.ps1'), []) || []); storeAt = Date.now(); }
    return storeCache;
  }
  // Capa que a própria Steam já guardou no disco (algumas versões usam uma subpasta com hash).
  async function steamCover(id) {
    const m = /^steam:(\d+)$/.exec(String(id)); if (!m) return null;
    const q = await run('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath']);
    const sp = (q.stdout.match(/SteamPath\s+REG_SZ\s+(.+)/) || [])[1]; if (!sp) return null;
    const dir = path.join(sp.trim(), 'appcache', 'librarycache', m[1]);
    const subs = (await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])).filter(d => d.isDirectory()).map(d => path.join(dir, d.name));
    for (const d of [dir, ...subs]) for (const f of ['library_600x900.jpg', 'library_capsule.jpg']) {
      const buf = await fsp.readFile(path.join(d, f)).catch(() => null);
      if (buf) return { src: 'data:image/jpeg;base64,' + buf.toString('base64') };
    }
    return null;
  }
  // Jogos com o anti-cheat da EA trazem uma arte deitada na própria pasta.
  async function gameCover(id) {
    const steam = await steamCover(id); if (steam) return steam;
    const g = (await gamesList()).find(x => x.id === id); if (!g || !g.dir) return null;
    const f = path.join(g.dir, 'EAAntiCheat.splash.png'), st = await fsp.stat(f).catch(() => null);
    if (!st || !st.isFile() || st.size > 8e6) return null;
    const buf = await fsp.readFile(f).catch(() => null);
    return buf && { src: 'data:image/png;base64,' + buf.toString('base64'), wide: true };
  }
  async function gamesList() {
    const cfg = getCfg();
    // Jogo que a pessoa adicionou à mão continua sendo dela: a versão detectada na mesma pasta não aparece de novo.
    const games = (await detectGames()).filter(d => d.store === 'Steam' || d.store === 'Epic' || !cfg.games.some(g => inside(g.exe, d.dir)));
    for (const g of cfg.games) games.push({ id: g.id, store: 'Adicionado', name: g.name, dir: path.dirname(g.exe), exe: g.exe, launch: { type: 'exe', exe: g.exe } });
    for (const g of games) { g.settings = cfg.gameSettings[g.id] || {}; }
    return games.sort((a, b) => a.name.localeCompare(b.name));
  }
  async function resolveGame(id) { const l = await gamesList(); const g = l.find(x => x.id === id); if (!g) throw new Error('Jogo não encontrado.'); if (!g.exe && g.dir) g.exe = await exeGuess(g.dir); return g; }
  async function gameAdd(exe) {
    if (typeof exe !== 'string' || !/\.exe$/i.test(exe) || !fs.existsSync(exe)) throw new Error('Escolha um arquivo .exe válido.');
    const cfg = getCfg(); const id = 'exe:' + exe.toLowerCase();
    if (!cfg.games.find(g => g.id === id)) { cfg.games.push({ id, name: path.basename(exe, path.extname(exe)), exe }); setCfg({ games: cfg.games }); }
    return true;
  }
  async function gameRemove(id) { const cfg = getCfg(); setCfg({ games: cfg.games.filter(g => g.id !== id) }); return true; }
  async function gameSetting(id, key, val) {
    if (!['priority', 'fso', 'gpu', 'profile'].includes(key)) throw new Error('Ajuste inválido.');
    const g = await resolveGame(id); const cfg = getCfg();
    const s = { ...(cfg.gameSettings[id] || {}), [key]: !!val };
    if ((key === 'fso' || key === 'gpu') && !g.exe) throw new Error('Não encontrei o executável deste jogo. Use "Adicionar jogo (.exe)".');
    if (key === 'fso') { if (val) await U.regAdd('HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Layers', g.exe, 'REG_SZ', '~ DISABLEDXMAXIMIZEDWINDOWEDMODE'); else await U.regDel('HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\AppCompatFlags\\Layers', g.exe); }
    if (key === 'gpu') { if (val) await U.regAdd('HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', g.exe, 'REG_SZ', 'GpuPreference=2;'); else await U.regDel('HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', g.exe); }
    setCfg({ gameSettings: { ...cfg.gameSettings, [id]: s } });
    return s;
  }
  async function gameColor(id, color) {
    if (color && !(await gameNames(await resolveGame(id))).length) throw new Error('Não encontrei o executável deste jogo. Use "Adicionar jogo (.exe)".');
    const cfg = getCfg();
    const s = { ...(cfg.gameSettings[id] || {}), color: color ? sanitizeColor(color) : null };
    setCfg({ gameSettings: { ...cfg.gameSettings, [id]: s } });
    return s;
  }
  // Overlay próprio do jogo: ligar/desligar sozinho, posição e itens. null volta ao geral.
  async function gameOverlay(id, o) {
    let overlay = null;
    if (o) {
      overlay = { mode: ['on', 'off'].includes(o.mode) ? o.mode : null, pos: OVERLAY_POS.includes(o.pos) ? o.pos : null, metrics: null };
      if (o.metrics) overlay.metrics = Object.fromEntries(Object.keys(DEFAULT_CFG.overlay.metrics).map(k => [k, !!o.metrics[k]]));
      if (!overlay.mode && !overlay.pos && !overlay.metrics) overlay = null;
    }
    if (overlay && !(await gameNames(await resolveGame(id))).length) throw new Error('Não encontrei o executável deste jogo. Use "Adicionar jogo (.exe)".');
    const cfg = getCfg();
    const s = { ...(cfg.gameSettings[id] || {}), overlay };
    setCfg({ gameSettings: { ...cfg.gameSettings, [id]: s } });
    return s;
  }
  async function gamePlay(id) {
    const g = await resolveGame(id); const cfg = getCfg(); const s = cfg.gameSettings[id] || {};
    if (s.profile) {
      const ids = await profileIds('jogos');
      const st = await T.readStates(ids.map(i => T.byId[i]));
      const todo = ids.filter(i => !st[i].on && !st[i].unavailable);
      if (todo.length) await T.applyMany(todo);
    }
    await ramFree();
    if (g.launch.type === 'steam') await ctx.openExternal('steam://rungameid/' + g.launch.appid);
    else if (g.launch.type === 'epic') await ctx.openExternal(g.launch.uri);
    else if (g.launch.type === 'app') await run('explorer.exe', ['shell:AppsFolder\\' + g.launch.aumid]);
    else if (g.exe) await run('explorer.exe', [g.exe]);
    else throw new Error('Não encontrei o executável deste jogo. Use "Adicionar jogo (.exe)".');
    if (s.priority && g.exe) {
      const name = path.basename(g.exe, '.exe').replace(/[^A-Za-z0-9._ -]/g, '');
      if (name) ps(`for($i=0;$i -lt 18;$i++){ $p=Get-Process -Name '${name}' -ErrorAction SilentlyContinue; if($p){ $p | ForEach-Object { $_.PriorityClass='High' }; break }; Start-Sleep -Seconds 5 }`, { timeout: 120000 });
    }
    return true;
  }

  // ───────────── Apps (winget) ─────────────
  const appsData = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'apps.json'), 'utf8'));
  async function appsInstalled() {
    const x = await run('winget', ['list', '--accept-source-agreements', '--disable-interactivity'], { timeout: 90000 });
    if (x.code !== 0 && !x.stdout) return { ok: false, ids: [] };
    const low = x.stdout.toLowerCase();
    return { ok: true, ids: appsData().filter(a => low.includes(a.id.toLowerCase())).map(a => a.id) };
  }
  async function appsAct(action, ids) {
    const valid = new Set(appsData().map(a => a.id));
    ids = (ids || []).filter(i => valid.has(i));
    const COMMON = ['--silent', '--accept-source-agreements', '--disable-interactivity'];
    if (action === 'upgradeAll') { await streamProc('apps', 'winget', ['upgrade', '--all', '--silent', '--accept-package-agreements', ...COMMON.slice(1)]); }
    else {
      for (const id of ids) send('job:step', { job: 'apps', id, state: 'queue' });
      for (const id of ids) {
        emit('apps', `\n=== ${action === 'install' ? 'Instalando' : 'Desinstalando'} ${id} ===\n`);
        send('job:step', { job: 'apps', id, state: 'run' });
        const args = action === 'install' ? ['install', '--id', id, '-e', '--accept-package-agreements', ...COMMON] : ['uninstall', '--id', id, '-e', ...COMMON];
        const code = await streamProc('apps', 'winget', args);
        send('job:step', { job: 'apps', id, state: code === 0 ? 'done' : 'fail', code });
      }
    }
    send('job:done', { job: 'apps', ok: true });
    return true;
  }

  // ───────────── Rede ─────────────
  const TARGETS = { cloudflare: '1.1.1.1', cloudflare2: '1.0.0.1', google: '8.8.8.8', quad9: '9.9.9.9' };
  function target(t) { const v = TARGETS[t] || t; if (!/^[A-Za-z0-9.-]{1,253}$/.test(v)) throw new Error('Destino inválido.'); return v; }
  async function netPackets(t, rate, secs) {
    rate = Math.max(1, Math.min(60, rate | 0)); secs = Math.max(2, Math.min(60, secs | 0));
    const x = await psFile('packets.ps1', ['-Target', target(t), '-Rate', String(rate), '-Seconds', String(secs)], { timeout: (secs + 20) * 1000 });
    return { rate, secs, packets: [].concat(U.parseJson(x, []) || []) };
  }
  async function netRoute(t) { const x = await psFile('route.ps1', ['-Target', target(t)], { timeout: 180000 }); return [].concat(U.parseJson(x, []) || []); }

  // ───────────── Cores da tela (curva de gama por monitor) ─────────────
  const COLOR_DEF = { bright: 1, contrast: 1, gamma: 1, temp: 0 };
  const COLOR_RANGE = { bright: [0.3, 1.5], contrast: [0.5, 1.5], gamma: [0.4, 2.8], temp: [-100, 100] };
  function sanitizeColor(s) {
    const o = { ...COLOR_DEF };
    for (const k of Object.keys(COLOR_DEF)) {
      let v = Number((s || {})[k]); if (!Number.isFinite(v)) v = COLOR_DEF[k];
      const [lo, hi] = COLOR_RANGE[k]; o[k] = Math.max(lo, Math.min(hi, k === 'temp' ? Math.round(v) : v));
    }
    return o;
  }
  async function colorMonitors() { const x = await psFile('color.ps1', ['-Action', 'info']); return [].concat(U.parseJson(x, []) || []); }
  async function colorGet() {
    const c = getCfg().color || { enabled: false, monitors: {} };
    return { enabled: !!c.enabled, saved: c.monitors || {}, monitors: await colorMonitors(), def: COLOR_DEF, range: COLOR_RANGE };
  }
  async function colorRun(dev, s) {
    const a = ['-Action', 'set', '-Dev', String(dev), '-Bright', String(s.bright), '-Contrast', String(s.contrast), '-Gamma', String(s.gamma), '-Temp', String(s.temp)];
    const x = await psFile('color.ps1', a);
    return U.isWin ? x.stdout.trim() === 'True' : true;
  }
  async function colorApply(dev, s) {
    s = sanitizeColor(s);
    const ok = await colorRun(String(dev), s);
    const cfg = getCfg(); const monitors = { ...(cfg.color && cfg.color.monitors), [dev]: s };
    setCfg({ color: { enabled: true, monitors } });
    return { ok };
  }
  async function colorReset(dev) {
    if (U.isWin) await psFile('color.ps1', ['-Action', 'reset', '-Dev', String(dev)]);
    const cfg = getCfg(); const monitors = { ...(cfg.color && cfg.color.monitors) }; delete monitors[dev];
    setCfg({ color: { enabled: Object.keys(monitors).length > 0, monitors } });
    return { ok: true };
  }
  async function colorResetAll() {
    for (const m of await colorMonitors()) await psFile('color.ps1', ['-Action', 'reset', '-Dev', m.dev]);
    setCfg({ color: { enabled: false, monitors: {} } });
    return { ok: true };
  }
  async function colorApplySaved() {
    const c = getCfg().color; if (!c || !c.enabled) return false;
    for (const [dev, s] of Object.entries(c.monitors || {})) await colorRun(dev, sanitizeColor(s));
    return true;
  }
  async function colorApplyAll(s) { s = sanitizeColor(s); for (const m of await colorMonitors()) await colorRun(m.dev, s); }
  // Volta cada tela para a cor salva em Cores da tela, ou para o normal, sem mexer na configuração.
  async function colorRestore() {
    const c = getCfg().color || {};
    for (const m of await colorMonitors()) await colorRun(m.dev, sanitizeColor(c.enabled ? (c.monitors || {})[m.dev] : null));
  }

  // ───────────── Segundo plano: ajustes por jogo e RAM automática ─────────────
  const TICK = 5000, RAM_LIMIT = 0.85, RAM_WAIT = 10 * 60000, NAMES_TTL = 10 * 60000;
  let bgTimer = null, bgStop = false, bgJob = Promise.resolve(), gameSt = watch.IDLE, namesKey = '', namesAt = 0, namesById = {}, ramAt = 0, colorOn = '';
  async function watchedGames() {
    const gs = getCfg().gameSettings; const ids = Object.keys(gs).filter(id => gs[id] && (gs[id].color || gs[id].overlay));
    const key = ids.join('|');
    if (ids.length && (key !== namesKey || Date.now() - namesAt > NAMES_TTL)) {
      const next = {};
      for (const g of await gamesList()) if (ids.includes(g.id)) next[g.id] = await gameNames(g);
      namesById = next; namesKey = key; namesAt = Date.now();
    }
    return ids.filter(id => namesById[id]).map(id => ({ id, names: namesById[id], set: { color: gs[id].color || null, overlay: gs[id].overlay || null } }));
  }
  async function runningNames() {
    const x = await run('tasklist', ['/fo', 'csv', '/nh'], { timeout: 15000 });
    const names = [...x.stdout.matchAll(/^"([^"]+)"/gm)].map(m => m[1].toLowerCase());
    return x.code === 0 && names.length ? new Set(names) : null;
  }
  async function bgTick() {
    const games = await watchedGames();
    if (games.length || gameSt.id) {
      const r = watch.step(gameSt, games, games.length ? await runningNames() : new Set());
      if (bgStop) return;
      gameSt = r.st;
      if (r.action) {
        const { color = null, overlay = null } = r.set || {}, key = color ? JSON.stringify(color) : '';
        if (ctx.onGame) ctx.onGame(overlay);
        if (key !== colorOn) { colorOn = key; if (color) await colorApplyAll(color); else await colorRestore(); }
      }
    }
    if (getCfg().ramAuto && 1 - os.freemem() / os.totalmem() > RAM_LIMIT && Date.now() - ramAt > RAM_WAIT) {
      ramAt = Date.now();
      send('ram:auto', await ramFree(true));
    }
  }
  function bgLoop() {
    bgTimer = setTimeout(() => { bgJob = bgTick().catch(() => {}).then(() => { if (!bgStop) bgLoop(); }); }, TICK);
  }
  ctx.background = {
    start() { if (U.isWin) bgLoop(); },
    // Ao sair do app com um jogo aberto, devolve as cores da tela.
    async stop() { bgStop = true; clearTimeout(bgTimer); await bgJob; if (colorOn) { colorOn = ''; await colorRestore(); } },
  };

  // ───────────── Início com o Windows ─────────────
  async function setAutostart(on) {
    if (!ctx.isPackaged) throw new Error('Disponível só no app instalado (não no modo de desenvolvimento).');
    if (on) {
      installedOnly();
      const x = await run('schtasks', ['/Create', '/TN', 'AfinaPC', '/TR', `"${ctx.exePath}" --hidden`, '/SC', 'ONLOGON', '/RL', 'HIGHEST', '/F']);
      if (x.code !== 0) throw new Error(x.stderr.trim() || 'Não foi possível criar a tarefa (execute como administrador).');
    } else await run('schtasks', ['/Delete', '/TN', 'AfinaPC', '/F']);
    setCfg({ startWithWindows: on });
    return on;
  }

  // ───────────── Mapa de chamadas ─────────────
  const H = {
    'cfg:get': () => getCfg(),
    'cfg:set': p => setCfg(p),
    'sys:info': async () => ({ admin: await U.isAdmin(), win: U.isWin, packaged: ctx.isPackaged, version: ctx.version, user: process.env.USERNAME || '', host: os.hostname(), dataDir: U.getDataDir() }),
    'sys:hw': f => hardware(f),
    'sys:autostart': on => setAutostart(!!on),
    // basic: o que "Otimizar agora" aplica neste PC. A nota do Painel só cobra esses.
    'tweaks:list': async page => {
      if (page) return T.list(page);
      const [l, ids] = await Promise.all([T.list(), basicIds()]);
      return l.map(t => ({ ...t, basic: ids.includes(t.id) }));
    },
    'tweaks:details': id => T.details(id),
    'tweaks:apply': async ids => {
      ids = (ids || []).filter(i => T.byId[i]);
      const cfg = getCfg();
      if (cfg.restorePoint && ids.length > 2) await T.restorePoint('Antes de aplicar ajustes');
      return T.applyMany(ids);
    },
    'tweaks:revert': ids => T.revertMany((ids || []).filter(i => T.byId[i])),
    'tweaks:history': () => T.history(),
    'tweaks:revertAll': () => T.revertMany(T.history().map(h => h.id), l => emitBoost(l + '\n')),
    'tweaks:recommended': async page => {
      const bat = await hasBattery();
      const defs = T.C.filter(t => t.pages.includes(page) && t.level !== 'optional' && !(bat && t.lap));
      const st = await T.readStates(defs);
      return defs.filter(t => !st[t.id].on && !st[t.id].unavailable).map(t => t.id);
    },
    'profiles:list': profilesList,
    'profiles:apply': id => applyProfile(String(id)),
    'profiles:save': (name, ids) => {
      name = String(name || '').trim().slice(0, 40); if (!name) throw new Error('Dê um nome ao perfil.');
      ids = (ids || []).filter(i => T.byId[i]); if (!ids.length) throw new Error('Nenhum ajuste ativo para salvar.');
      const l = U.readJson('profiles.json', []).filter(p => p.name !== name); l.push({ name, ids }); U.writeJson('profiles.json', l); return l;
    },
    'profiles:delete': name => { const l = U.readJson('profiles.json', []).filter(p => p.name !== name); U.writeJson('profiles.json', l); return l; },
    'profiles:export': async name => {
      const p = U.readJson('profiles.json', []).find(x => x.name === name); if (!p) throw new Error('Perfil não encontrado.');
      const f = await ctx.showSave({ defaultPath: `${name}.afinapc.json`, filters: [{ name: 'Perfil AfinaPC', extensions: ['json'] }] });
      if (!f) return false; fs.writeFileSync(f, JSON.stringify({ app: 'AfinaPC', v: 1, name: p.name, ids: p.ids }, null, 2)); return true;
    },
    'profiles:import': async () => {
      const f = await ctx.showOpen({ filters: [{ name: 'Perfil AfinaPC', extensions: ['json'] }] }); if (!f) return null;
      let j; try { j = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { throw new Error('Arquivo inválido.'); }
      if (j.app !== 'AfinaPC' || !Array.isArray(j.ids)) throw new Error('Este arquivo não é um perfil do AfinaPC.');
      const ids = j.ids.filter(i => typeof i === 'string' && T.byId[i]);
      if (!ids.length) throw new Error('O perfil não tem nenhum ajuste conhecido.');
      const name = String(j.name || 'Perfil importado').slice(0, 40);
      const l = U.readJson('profiles.json', []).filter(p => p.name !== name); l.push({ name, ids }); U.writeJson('profiles.json', l); return l;
    },
    'boost:run': o => boostRun(o),
    'maint:jobs': () => Object.entries(JOBS).map(([id, j]) => ({ id, name: j.name, desc: j.desc, slow: !!j.slow, reboot: !!j.reboot, confirm: j.confirm || null })),
    'maint:run': id => maintRun(String(id)),
    'maint:cancel': () => { maintCancel(); return true; },
    'clean:scan': cleanScan,
    'clean:run': ids => cleanRun((ids || []).filter(i => CLEAN.find(c => c.id === i))),
    'ram:info': ramInfo, 'ram:free': () => ramFree(), 'ram:procs': ramProcs, 'ram:close': n => ramClose(n),
    'startup:list': startupList, 'startup:toggle': (l, n, e) => startupToggle(l, n, e),
    'startup:history': () => U.readJson('startup-history.json', []),
    'maint:history': () => U.readJson('maint-history.json', []),
    'clean:history': () => U.readJson('clean-history.json', []),
    'input:get': inputGet, 'input:set': (k, v) => inputSet(String(k), v),
    'appx:list': appxList, 'appx:remove': n => appxRemove(n),
    'sys:summary': () => { const c = getCfg(); const h = T.history(); return { lastBoost: c.lastBoost || null, lastClean: c.lastClean || null, lastTweak: h.length ? h[0].at : null, applied: h.length }; },
    'checkup:run': checkup,
    'restore:info': restoreInfo,
    'restore:create': () => T.restorePoint('Ponto manual'),
    'def:status': defStatus, 'def:allow': on => defAllow(!!on),
    'games:list': gamesList, 'games:cover': id => gameCover(id), 'games:add': e => gameAdd(e), 'games:pick': async () => { const f = await ctx.showOpen({ filters: [{ name: 'Executável', extensions: ['exe'] }] }); if (!f) return false; return gameAdd(f); },
    'games:remove': id => gameRemove(id), 'games:setting': (id, k, v) => gameSetting(id, k, v), 'games:overlay': (id, o) => gameOverlay(id, o), 'games:color': (id, c) => gameColor(id, c), 'games:play': id => gamePlay(id),
    'apps:list': () => appsData(), 'apps:installed': appsInstalled, 'apps:act': (a, ids) => appsAct(a, ids),
    'net:packets': (t, r, s) => netPackets(t, r, s), 'net:route': t => netRoute(t),
    'color:get': () => colorGet(), 'color:apply': (dev, s) => colorApply(dev, s), 'color:reset': dev => colorReset(dev), 'color:resetAll': () => colorResetAll(), 'color:applySaved': () => colorApplySaved(),
    'gpus:list': () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'gpus.json'), 'utf8')),
  };
  return H;
}

module.exports = { create, DEFAULT_CFG };
