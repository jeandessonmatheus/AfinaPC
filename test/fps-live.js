// Medição real, como administrador: quadros da área de trabalho (dwm) ou do programa indicado, com as mensagens do PresentMon.
// node test/fps-live.js [arquivo de saída] [nome do programa sem .exe]
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, spawnSync } = require('child_process');
const { FpsMeter } = require('../src/fps');
const out = process.argv[2] || path.join(os.tmpdir(), 'afinapc-fps.txt'), name = process.argv[3] || 'dwm';
fs.writeFileSync(out, '');
const say = t => { fs.appendFileSync(out, t + '\r\n'); console.log(t); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const logman = () => spawnSync('logman', ['query', '-ets'], { encoding: 'latin1' });
const session = () => /AfinaPC/.test(logman().stdout);
const exe = path.join(__dirname, '../ps/presentmon/PresentMon.exe');
function raw(label, args) { // roda direto e mostra o que o PresentMon respondeu
  return new Promise(done => {
    const t0 = Date.now(), p = spawn(exe, args, { windowsHide: true }); let o = '', e = '';
    p.stdout.on('data', d => { o += d.toString('latin1').replace(/\0/g, ''); }); p.stderr.on('data', d => { e += d.toString('latin1').replace(/\0/g, ''); });
    const kill = setTimeout(() => p.kill(), 6000);
    let open = null; setTimeout(() => { const l = logman(); open = l.status + ' ' + (l.stdout.match(/^\S.*Trace.*$/gmi) || [l.stdout.slice(0, 300)]).map(x => x.split(/\s{2,}/)[0]).join(', '); }, 1500);
    p.on('error', x => { e += x.message; });
    p.on('close', code => {
      clearTimeout(kill);
      const lines = o.split(/\r?\n/).filter(Boolean), by = {};
      for (const l of lines.slice(1)) { const n = l.split(',')[0]; by[n] = (by[n] || 0) + 1; }
      say(`\r\n[${label}] código ${code} em ${Date.now() - t0} ms; ${lines.length} linhas`);
      say('  erro: ' + (e.trim().replace(/\s+/g, ' ') || 'nenhum')); say('  cabeçalho: ' + (lines[0] || '').slice(0, 260)); say('  quadros: ' + JSON.stringify(by)); say('  sessões: ' + open);
      setTimeout(done, 300);
    });
  });
}
(async () => {
  say('administrador: ' + (spawnSync('net', ['session']).status === 0));
  // Quem pode negar a captura: um anti-cheat rodando ou a permissão padrão de captura do Windows (0811c1af)
  const sh = (cmd, args) => { const x = spawnSync(cmd, args, { encoding: 'latin1' }); return `código ${x.status} ${(x.stdout + x.stderr).trim().replace(/\s+/g, ' ')}`; };
  say('anti-cheat: ' + sh('powershell.exe', ['-NoProfile', '-Command', "(Get-Process | Where-Object ProcessName -match 'anticheat|easyanti|beservice|vgc|faceit' | ForEach-Object ProcessName) -join ', '"]));
  say('permissão: ' + sh('powershell.exe', ['-NoProfile', '-Command', "$k = Get-Item 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\WMI\\Security'; \"$($k.ValueCount) valores\"; $v = $k.GetValue('0811c1af-7a07-4a06-82ed-869455cdf713'); if ($v) { (New-Object Security.AccessControl.RawSecurityDescriptor $v, 0).GetSddlForm('All') } else { 'padrão do Windows' }"]));
  say('captura simples do Windows: ' + sh('logman', ['start', 'AfinaPCTeste', '-rt', '-ets']));
  say('  fechar: ' + sh('logman', ['stop', 'AfinaPCTeste', '-ets']));
  const f = new FpsMeter();
  f.target = name; f.start();
  for (let i = 0; i < 3; i++) { await wait(1000); say(`${name}: ${JSON.stringify(f.value)}`); }
  say('captura aberta: ' + session());
  f.stop(); await f.closing; await wait(500);
  say('captura aberta depois de parar: ' + session());
  const base = ['--output_stdout', '--stop_existing_session', '--no_console_stats', '--timed', '3', '--terminate_after_timed'];
  await raw('como o app', ['--process_name', name + '.exe', '--session_name', 'AfinaPC', ...base]);
  await raw('todos os programas', ['--session_name', 'AfinaPC', ...base]);
  await raw('sessão padrão', base);
  await wait(1500);
  process.exit();
})();
