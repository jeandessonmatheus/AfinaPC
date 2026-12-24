'use strict';
// Aplica e desfaz cada ajuste num Windows simulado (registro, serviços e energia em memória). Nada toca o PC.
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
const U = require('../src/util');
const reg = {}, svc = {}, pwr = {}, key = (k, n) => k + '|' + n, ok = (stdout = '') => ({ code: 0, stdout, stderr: '' });
U.setDataDir(fs.mkdtempSync(path.join(os.tmpdir(), 'afinapc-test-')));
U.regAdd = async (k, n, t, v) => { reg[key(k, n)] = t === 'REG_DWORD' ? Number(v) : String(v); return ok(); };
U.regDel = async (k, n) => { delete reg[key(k, n)]; return ok(); };
U.run = async (cmd, a) => {
  if (cmd === 'reg' && a[0] === 'query') {
    const v = reg[key(a[1], a[3])]; if (v === undefined) return { code: 1, stdout: '', stderr: '' };
    return ok(typeof v === 'number' ? `    ${a[3]}    REG_DWORD    0x${v.toString(16)}\r\n` : `    ${a[3]}    REG_SZ    ${v}\r\n`);
  }
  if (cmd === 'sc' && a[0] === 'config') svc[a[1]] = a[3];
  if (cmd === 'powercfg' && a[0] === '/hibernate') reg[key('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power', 'HibernateEnabled')] = a[1] === 'on' ? 1 : 0;
  if (cmd === 'powercfg' && /^\/set[ad]cvalueindex$/.test(a[0])) (pwr[a[3]] ??= [10, 10])[a[0][4] === 'a' ? 0 : 1] = Number(a[4]);
  if (cmd === 'powercfg' && a[0] === '/qh') return ok((pwr[a[3]] ??= [10, 10]).map(v => '0x' + v.toString(16).padStart(8, '0')).join('\r\n'));
  return ok();
};
U.ps = async () => ok();
const MODE = { auto: 'Auto', 'delayed-auto': 'Auto', demand: 'Manual', disabled: 'Disabled' };
let blind = false; // simula o PowerShell falhando
U.psFile = async (f, a) => {
  if (blind) return { code: 1, stdout: '', stderr: 'erro' };
  const q = JSON.parse(fs.readFileSync(a[1], 'utf8')), out = { regs: {}, services: {}, tasks: {} };
  for (const r of q.regs) out.regs[key(r.k, r.n)] = reg[key(r.k, r.n)] ?? null;
  for (const s of q.services) out.services[s] = MODE[svc[s]] || null;
  return ok(JSON.stringify(out));
};
const exists = fs.existsSync;
fs.existsSync = p => /\.exe$|Office\\root$/.test(p) || exists(p); // como se todos os programas estivessem instalados
os.release = () => '10.0.99999';
const T = require('../src/tweaks');

(async () => {
  assert.equal(T.dxSet('VRROptimizeEnable=0;', 'SwapEffectUpgradeEnable', '1'), 'VRROptimizeEnable=0;SwapEffectUpgradeEnable=1;');
  assert.equal(T.dxSet('SwapEffectUpgradeEnable=1;', 'SwapEffectUpgradeEnable', null), '');
  // Fora do teste: tarefas agendadas e itens que rodam PowerShell.
  const skip = t => t.tasks.length || t.post === 'mouse' || (t.custom && !['windowed', 'vrr', 'hibernate'].includes(t.custom));
  let n = 0;
  for (const t of T.C.filter(x => !skip(x))) {
    for (const filled of [false, true]) {
      for (const o of [reg, svc, pwr]) for (const k in o) delete o[k];
      reg[key('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power', 'HibernateEnabled')] = 1;
      if (filled) t.regs.forEach(c => { reg[key(c.k, c.n)] = c.t === 'REG_DWORD' ? 77 : 'antes'; });
      if (filled && t.custom === 'windowed') reg[key('HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', 'DirectXUserGlobalSettings')] = 'VRROptimizeEnable=1;';
      t.services.forEach(s => { svc[s.n] = s.delayed ? 'delayed-auto' : 'auto'; });
      t.pc.forEach(p => { pwr[p.set] = [33, 44]; });
      const before = JSON.stringify([Object.entries(reg).sort(), svc, pwr]);
      const [r] = await T.applyMany([t.id]); assert(r.ok, t.id + ': não ficou ativo: ' + r.error);
      await T.revertMany([t.id]);
      assert.equal(JSON.stringify([Object.entries(reg).sort(), svc, pwr]), before, t.id + ': desfazer não voltou ao que era');
    }
    n++;
  }
  // O desfazer não pode perder o valor original quando algo falha no caminho.
  const t = T.byId.deb_scoobe, c = t.regs[0], k = key(c.k, c.n), regAdd = U.regAdd;
  const fresh = () => { for (const o of [reg, svc, pwr]) for (const x in o) delete o[x]; t.regs.forEach(x => { reg[key(x.k, x.n)] = 77; }); };
  const fail = async () => ({ code: 1, stdout: '', stderr: 'Acesso negado.' });
  const problems = [];
  const must = (ok, msg) => { if (!ok) problems.push(msg); };
  fresh(); blind = true;
  let [r] = await T.applyMany([t.id]); blind = false;
  must(!r.ok && reg[k] === 77, 'sem conseguir ler o valor atual, o ajuste foi aplicado assim mesmo');
  must(!T.history().length, 'leitura falhou e o ajuste entrou no histórico');
  fresh(); await T.applyMany([t.id]); await T.applyMany([t.id]); await T.revertMany([t.id]);
  must(reg[k] === 77, 'aplicar duas vezes: desfazer não voltou ao original');
  fresh(); await T.applyMany([t.id]); U.regAdd = fail;
  [r] = await T.revertMany([t.id]); U.regAdd = regAdd;
  must(!r.ok, 'desfazer falhou e mesmo assim informou sucesso');
  must(T.history().some(h => h.id === t.id), 'desfazer falhou e o valor original saiu do histórico');
  await T.revertMany([t.id]); must(reg[k] === 77, 'segunda tentativa de desfazer não recuperou o original');
  assert(!problems.length, 'Desfazer:\n - ' + problems.join('\n - '));
  console.log(`${n} de ${T.C.length} ajustes: aplicar e desfazer OK (simulado).`);
})().catch(e => { console.error(e.message); process.exit(1); });
