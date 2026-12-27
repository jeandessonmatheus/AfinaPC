// Cancelar a manutenção não pode derrubar um app sendo instalado em outra tela. Nenhum processo de verdade é aberto.
const assert = require('assert'), cp = require('child_process'), { EventEmitter } = require('events');
const U = require('../src/util');
const fs = require('fs'), path = require('path'), os = require('os');
U.setDataDir(fs.mkdtempSync(path.join(os.tmpdir(), 'afinapc-jobs-')));
U.isWin = true;
const procs = []; let killed = [];
cp.spawn = (cmd, a) => { const c = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), pid: 100 + procs.length, cmd: [cmd, ...a].join(' ') }); procs.push(c); return c; };
const no = async (cmd, a) => { if (cmd === 'taskkill') killed.push(Number(a[1])); return { code: 0, stdout: '', stderr: '' }; };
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
  console.log('Tarefas ao mesmo tempo: OK (simulado).'); process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
