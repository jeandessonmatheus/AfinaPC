'use strict';
// Aplica e desfaz cada ajuste num Windows simulado (registro, serviços e energia em memória). Nada toca o PC.
const os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
const U = require('../src/util');
const reg = {}, svc = {}, pwr = {}, key = (k, n) => k + '|' + n, ok = (stdout = '') => ({ code: 0, stdout, stderr: '' });
U.setDataDir(fs.mkdtempSync(path.join(os.tmpdir(), 'afinapc-test-')));
U.regAdd = async (k, n, t, v) => { if (guarded && /\\Dsh$/.test(k)) return no; reg[key(k, n)] = t === 'REG_DWORD' ? Number(v) : String(v); return ok(); };
U.regDel = async (k, n) => { delete reg[key(k, n)]; return ok(); };
let plan = '381b4222-f694-41f0-9685-ff5bb260df2e';
const saveNone = () => U.writeJson('applied.json', {});
let taskOn = false, refuse = null; // recusa os comandos que casarem, como o Windows sem permissão
const no = { code: 1, stdout: '', stderr: 'Acesso negado.' };
U.run = async (cmd, a) => {
  if (refuse && refuse.test([cmd, ...a].join(' '))) return no;
  if (cmd === 'reg' && a[0] === 'query') {
    const v = reg[key(a[1], a[3])]; if (v === undefined) return { code: 1, stdout: '', stderr: '' };
    return ok(typeof v === 'number' ? `    ${a[3]}    REG_DWORD    0x${v.toString(16)}\r\n` : `    ${a[3]}    REG_SZ    ${v}\r\n`);
  }
  if (cmd === 'winget' && a.includes('9MSSGKG348SP')) widgets = true;
  if (cmd === 'sc' && a[0] === 'config') svc[a[1]] = a[3];
  if (cmd === 'powercfg' && a[0] === '/hibernate') reg[key('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power', 'HibernateEnabled')] = a[1] === 'on' ? 1 : 0;
  if (cmd === 'powercfg' && /^\/set[ad]cvalueindex$/.test(a[0])) (pwr[a[3]] ??= [10, 10])[a[0][4] === 'a' ? 0 : 1] = Number(a[4]);
  if (cmd === 'powercfg' && a[0] === '/qh') return ok((pwr[a[3]] ??= [10, 10]).map(v => '0x' + v.toString(16).padStart(8, '0')).join('\r\n'));
  if (cmd === 'powercfg' && a[0] === '/getactivescheme') return ok(`GUID: ${plan}  (Meu plano)`);
  if (cmd === 'powercfg' && a[0] === '/duplicatescheme') return ok('GUID: 22222222-2222-2222-2222-222222222222');
  return ok();
};
let recall = 'Enabled', widgets = true, guarded = false; // guarded: o Windows protege a política dos Widgets
U.ps = async s => {
  if (refuse && refuse.test(s)) return no;
  if (/Get-WindowsOptionalFeature.*Recall/.test(s)) return ok(recall);
  if (/Disable-WindowsOptionalFeature.*Recall/.test(s)) recall = 'DisablePending';
  if (/Enable-WindowsOptionalFeature.*Recall/.test(s)) recall = 'EnablePending';
  if (/WebExperience/.test(s)) { if (/Remove-AppxPackage/.test(s)) widgets = false; else return ok(widgets ? '1' : '0'); }
  return ok();
};
const MODE = { auto: 'Auto', 'delayed-auto': 'Auto', demand: 'Manual', disabled: 'Disabled' };
let blind = false; // simula o PowerShell falhando
U.psFile = async (f, a) => {
  if (blind) return { code: 1, stdout: '', stderr: 'erro' };
  const q = JSON.parse(fs.readFileSync(a[1], 'utf8')), out = { regs: {}, services: {}, tasks: {} };
  for (const r of q.regs) out.regs[key(r.k, r.n)] = reg[key(r.k, r.n)] ?? null;
  for (const t of q.tasks) out.tasks[t.p + t.n] = taskOn ? 'Ready' : null;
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
  const skip = t => t.tasks.length || t.post === 'mouse' || (t.custom && !['windowed', 'vrr', 'hibernate', 'widgets'].includes(t.custom));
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
  // Tarefas, energia e ações especiais também não podem dizer que deu certo quando falhou.
  const only = (id, re) => async () => { refuse = null; await T.applyMany([id]); refuse = re; const [x] = await T.revertMany([id]); refuse = null; return !x.ok && T.history().some(h => h.id === id); };
  const pick = f => T.C.find(f).id;
  taskOn = true;
  for (const [what, id, re] of [['tarefa agendada', pick(x => x.tasks.length), /Enable-ScheduledTask/], ['energia', pick(x => x.pc.length), /set[ad]cvalueindex/],
    ['compressão de memória', pick(x => x.custom === 'mmagent'), /Enable-MMAgent/], ['Recall', pick(x => x.custom === 'recallfeature'), /Enable-WindowsOptionalFeature/],
    ['Nagle', pick(x => x.custom === 'nagle'), /Interfaces/], ['hibernação', pick(x => x.custom === 'hibernate'), /hibernate on/], ['plano de energia', pick(x => x.custom === 'powerplan'), /setactive/]]) {
    must(await only(id, re)(), 'desfazer falhou em silêncio: ' + what);
    saveNone();
  }
  // Primeira tentativa falha, a segunda funciona: o plano de energia original precisa ficar guardado.
  const pp = pick(x => x.custom === 'powerplan');
  plan = '11111111-1111-1111-1111-111111111111';
  refuse = /duplicatescheme/; await T.applyMany([pp]); refuse = null; await T.applyMany([pp]);
  const got = U.readJson('applied.json', {})[pp]; must(got && got.prev.custom && got.prev.custom.prev === plan, 'segunda tentativa perdeu o plano de energia original');
  saveNone();
  const pc = T.C.find(x => x.pc.length); refuse = /\/qh/; [r] = await T.applyMany([pc.id]); refuse = null;
  must(!r.ok && !T.history().length, 'sem conseguir ler a energia atual, o ajuste foi aplicado assim mesmo');
  // Aplicar numa tela e desfazer em outra ao mesmo tempo: um espera o outro.
  const two = T.C.find(x => x.regs.length && !x.custom && !x.services.length && !x.tasks.length && !x.pc.length).id;
  const [, [undone]] = await Promise.all([T.applyMany([two]), T.revertMany([two])]);
  must(undone.ok && !T.history().length && !(await T.readStates([T.byId[two]]))[two].on, 'aplicar e desfazer ao mesmo tempo se misturaram');
  saveNone();
  // Desfazer duas vezes seguidas ("Reverter tudo" e "Desfazer" na linha): o segundo não pode trocar o valor original pelo padrão.
  const c0 = T.byId[two].regs[0], mine = c0.t === 'REG_DWORD' ? 77 : 'meu'; reg[key(c0.k, c0.n)] = mine;
  await T.applyMany([two]); await Promise.all([T.revertMany([two]), T.revertMany([two])]);
  must(reg[key(c0.k, c0.n)] === mine, 'o segundo desfazer apagou o valor original');
  saveNone();
  // Widgets: política quando o Windows deixa; quando protege, sai o app. Desfazer devolve só o que foi mudado.
  const dsh = key('HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh', 'AllowNewsAndInterests'), W = 'deb_widgets';
  const apply = async id => (await T.applyMany([id]))[0], undo = async id => (await T.revertMany([id]))[0];
  delete reg[dsh]; r = await apply(W); must(r.ok && reg[dsh] === 0 && widgets, 'Widgets: a política bastava');
  r = await undo(W); must(r.ok && !(dsh in reg) && widgets, 'Widgets: desfazer deixou a política');
  reg[dsh] = 1; await apply(W); await undo(W); must(reg[dsh] === 1, 'Widgets: o valor original da política se perdeu'); delete reg[dsh];
  guarded = true; r = await apply(W); must(r.ok && !widgets, 'Widgets: política negada e o app não saiu');
  refuse = /winget/; r = await undo(W); refuse = null; must(!r.ok && T.history().some(h => h.id === W), 'Widgets: a reinstalação falhou em silêncio');
  r = await undo(W); must(r.ok && widgets, 'Widgets: desfazer não reinstalou o app');
  refuse = /Remove-AppxPackage/; r = await apply(W); refuse = null; must(!r.ok && widgets, 'Widgets: as duas vias falharam e informou sucesso');
  guarded = false; saveNone();
  for (const [exists, value] of [[false, null], [true, 1]]) { // histórico gravado até a 1.1.4
    reg[dsh] = 0; U.writeJson('applied.json', { [W]: { at: '', prev: { regs: [{ k: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh', n: 'AllowNewsAndInterests', exists, value }], services: {}, tasks: {}, pc: [], custom: null } } });
    r = await undo(W); must(r.ok && (exists ? reg[dsh] === 1 : !(dsh in reg)), 'Widgets: histórico antigo não foi desfeito');
  }
  delete reg[dsh];
  // Data de último acesso: o Windows regrava o valor com outros bits. Ímpar é desligado; par é ligado.
  const la = T.byId.win_lastaccess, lk = key(la.regs[0].k, la.regs[0].n);
  for (const [v, want] of [[1, true], [3, true], [0x80000001, true], [0x80000003, true], [0, false], [2, false], [0x80000002, false]]) {
    reg[lk] = v; must((await T.readStates([la]))[la.id].on === want, 'último acesso: leu errado o valor ' + v);
  }
  // Recall: removido de vez ou esperando reiniciar também é desligado, e desfazer não instala o que não existia.
  const R = 'ai_recall_feature', isOn = async () => (await T.readStates([T.byId[R]]))[R].on;
  for (const s of ['Disabled', 'DisablePending', 'DisabledWithPayloadRemoved']) { recall = s; must(await isOn(), 'Recall: não reconheceu ' + s); }
  await apply(R); recall = 'DisabledWithPayloadRemoved'; await undo(R); must(recall === 'DisabledWithPayloadRemoved', 'Recall: desfazer instalou o que não existia');
  U.writeJson('applied.json', { [R]: { at: '', prev: { regs: [], services: {}, tasks: {}, pc: [], custom: null } } });
  await undo(R); must(recall === 'DisabledWithPayloadRemoved', 'Recall: histórico antigo instalou o que não existia');
  recall = 'Enabled'; r = await apply(R); must(r.ok, 'Recall: esperar reiniciar virou erro'); await undo(R); must(recall === 'EnablePending', 'Recall: desfazer não reativou');
  saveNone();
  assert(!problems.length, 'Desfazer:\n - ' + problems.join('\n - '));
  console.log(`${n} de ${T.C.length} ajustes: aplicar e desfazer OK (simulado).`);
})().catch(e => { console.error(e.message); process.exit(1); });
