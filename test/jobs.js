// Cancelar a manutenção não pode derrubar um app sendo instalado em outra tela. Nenhum processo de verdade é aberto.
const assert = require('assert'), cp = require('child_process'), { EventEmitter } = require('events');
const U = require('../src/util');
const fs = require('fs'), path = require('path'), os = require('os');
U.setDataDir(fs.mkdtempSync(path.join(os.tmpdir(), 'afinapc-jobs-')));
U.isWin = true;
const procs = []; let killed = [];
cp.spawn = (cmd, a) => { const c = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 100 + procs.length, cmd: [cmd, ...a].join(' ') }); procs.push(c); return c; };
const cmds = [];
const no = async (cmd, a) => { cmds.push([cmd, ...a].join(' ')); if (cmd === 'taskkill') killed.push(Number(a[1])); return { code: 0, stdout: '', stderr: '' }; };
let battery = false, eaDir = '';
U.run = no; U.ps = no; U.psFile = async f => ({ code: 0, stderr: '', stdout: f === 'readall.ps1' ? '{"regs":{},"services":{},"tasks":{}}' : f === 'hardware.ps1' ? JSON.stringify({ battery }) : f === 'games.ps1' ? JSON.stringify([{ store: 'EA', id: '1', name: 'Jogo EA', dir: eaDir }]) : '' });
const H = require('../src/handlers').create({ send: () => {} }), tick = () => new Promise(r => setTimeout(r, 20));
process.exitCode = 1; // só vira 0 se chegar ao fim: uma promessa parada encerraria o Node em silêncio
(async () => {
  const m = H['maint:run']('dns'); await tick();
  const a = H['apps:act']('install', ['Git.Git']); await tick();
  const maint = procs.find(p => /flushdns/i.test(p.cmd)), inst = procs.find(p => /Git\.Git/.test(p.cmd));
  assert(maint && inst, 'as duas tarefas deveriam rodar juntas');
  H['maint:cancel'](); assert.deepStrictEqual(killed, [maint.pid], 'cancelar atingiu o processo errado');
  await assert.rejects(H['maint:run']('trim'), /Já há uma tarefa/);
  maint.emit('close', 1); await m; killed = [];
  H['maint:cancel'](); assert.deepStrictEqual(killed, [], 'sem manutenção, cancelar não deve fechar nada');
  inst.emit('close', 0); await a;
  // Disco: corrige com o Windows ligado; o que sobrar (código 3) fica para a próxima inicialização, nunca depois de cancelar.
  const disk = async (code, cancel) => {
    cmds.length = 0; const r = H['maint:run']('chkdsk'); await tick();
    const p = procs[procs.length - 1]; assert(/chkdsk %SystemDrive% \/scan"$/.test(p.cmd), 'disco: comando errado: ' + p.cmd);
    if (cancel) H['maint:cancel'](); p.emit('close', code);
    const { ok, reboot, steps } = await r; return [ok && steps[0].code === 0, !!reboot, cmds.some(c => /^fsutil dirty set [A-Z]:$/i.test(c))];
  };
  assert.deepStrictEqual(await disk(0), [true, false, false], 'disco sem erros');
  assert.deepStrictEqual(await disk(1), [true, false, false], 'disco: erros já corrigidos não são falha');
  assert.deepStrictEqual(await disk(3), [true, true, true], 'disco: o que sobrou deveria ser agendado');
  assert.deepStrictEqual((await disk(3, true)).slice(1), [false, false], 'disco: cancelar não pode agendar reparo');
  assert.strictEqual((await disk(1, true))[0], false, 'disco: cancelar não é sucesso');
  killed = [];
  // A nota do Painel só pode cobrar o que "Otimizar agora" aplica; senão ela nunca chega a 100%.
  const basic = async h => new Set((await h['tweaks:list']()).filter(t => t.basic).map(t => t.id));
  const T = require('../src/tweaks'), pc = await basic(H); battery = true;
  const laptop = await basic(require('../src/handlers').create({ send: () => {} }));
  assert(pc.has('win_lastaccess') && pc.has('ai_recall') && !pc.has('ai_paint'), 'a nota cobra ajustes que a otimização não aplica');
  assert(T.C.some(t => t.lap && pc.has(t.id)) && !T.C.some(t => t.lap && laptop.has(t.id)), 'a nota do notebook cobra ajustes que gastam bateria');
  // Capa dos jogos da EA: vem da pasta do jogo; sem o arquivo, ou grande demais, fica o gradiente.
  eaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'afinapc-ea-')); const art = path.join(eaDir, 'EAAntiCheat.splash.png');
  const ea = (await H['games:list']()).find(g => g.name === 'Jogo EA'); assert(ea, 'jogo da EA não foi listado');
  assert.strictEqual(await H['games:cover'](ea.id), null, 'sem imagem não há capa');
  fs.writeFileSync(art, 'x'); assert.deepStrictEqual(await H['games:cover'](ea.id), { src: 'data:image/png;base64,eA==', wide: true });
  fs.writeFileSync(art, Buffer.alloc(9e6)); assert.strictEqual(await H['games:cover'](ea.id), null, 'imagem grande demais não deve ser lida');
  assert.strictEqual(await H['games:cover']('C:\\Windows'), null, 'id desconhecido não pode virar caminho');
  fs.rmSync(eaDir, { recursive: true });
  // Limpeza: arquivo copiado mantém a data antiga, mas pode estar em uso agora. Só sai o que está parado há mais de 2 horas.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'afinapc-tmp-')), at = (...x) => path.join(tmp, ...x), envTemp = process.env.TEMP, lstat = fs.promises.lstat, past = Date.now() - 3 * 3600e3;
  fs.mkdirSync(at('nova')); fs.mkdirSync(at('velha')); fs.mkdirSync(at('uso'));
  for (const f of ['copiado.exe', 'novo.txt', 'velha/a.txt', 'uso/b.txt']) fs.writeFileSync(at(f), 'x');
  fs.utimesSync(at('copiado.exe'), past / 1e3, past / 1e3);
  fs.promises.lstat = async f => { const st = await lstat(f); if (/velha|b\.txt$/.test(path.relative(tmp, f))) for (const k of ['mtimeMs', 'ctimeMs', 'birthtimeMs']) st[k] = past; return st; };
  process.env.TEMP = tmp;
  const r = await H['clean:run'](['tmpuser']); process.env.TEMP = envTemp; fs.promises.lstat = lstat;
  assert.deepStrictEqual(fs.readdirSync(tmp).sort(), ['copiado.exe', 'nova', 'novo.txt', 'uso'], 'limpeza: apagou temporário recente ou deixou o antigo');
  assert.deepStrictEqual([fs.readdirSync(at('uso')).length, r.freed], [0, 2], 'limpeza: arquivo antigo em pasta recente deveria sair');
  fs.rmSync(tmp, { recursive: true });
  console.log('Tarefas ao mesmo tempo: OK (simulado).'); process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
