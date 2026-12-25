// Medidor de FPS com um PresentMon falso: não abre programa nenhum.
const assert = require('assert'), cp = require('child_process'), { EventEmitter } = require('events');
process.exitCode = 1; // só vira 0 se chegar ao fim
let live = [];
const log = [];
cp.spawn = (exe, args) => {
  const p = new EventEmitter();
  p.stdout = new EventEmitter(); p.args = args;
  p.kill = () => setImmediate(() => { live = live.filter(x => x !== p); p.emit('exit', null, 'SIGTERM'); });
  live.push(p); log.push(args); return p;
};
const { FpsMeter } = require('../src/fps');
const wait = ms => new Promise(r => setTimeout(r, ms));
const game = p => p.args[1];
(async () => {
  const f = new FpsMeter(); let exe = null;
  f.findExe = async () => { await wait(5); return exe; };

  await f.setTarget('bf6'); assert.strictEqual(live.length, 0);
  exe = 'x'; f.stop(); await f.setTarget('bf6');
  assert.strictEqual(live.length, 1, 'PresentMon instalado com o jogo aberto começa a medir');

  await f.setTarget('discord'); await wait(20); await f.setTarget('bf6'); await wait(20);
  assert.deepStrictEqual(live.map(game), ['bf6.exe'], 'alt+tab rápido deixa um medidor só, no jogo');
  assert.ok(log.every(a => a[0] === '--process_name'), 'alt+tab não troca para o modo antigo');

  await Promise.all([f.setTarget('discord'), f.setTarget('chrome'), f.setTarget('bf6')]); await wait(20);
  assert.deepStrictEqual(live.map(game), ['bf6.exe'], 'trocas em sequência não deixam medidor sobrando');

  f.stop(); await wait(20); assert.strictEqual(live.length, 0);
  await f.setTarget('bf6'); assert.strictEqual(live.length, 1, 'religar o overlay no mesmo jogo volta a medir');

  live[0].stdout.emit('data', 'Application,ProcessID,MsBetweenPresents\r\n' + 'bf6.exe,1,10\r\n'.repeat(99) + 'bf6.exe,1,40\r\nbf6.exe,1,N');
  f.compute();
  assert.deepStrictEqual(f.value, { fps: 97, ms: 10.3, low: 25 });

  f.stop(); await wait(20);
  await f.setTarget('jogo'); const p = live[0]; live = []; p.emit('exit', 1);
  assert.strictEqual(game(live[0]), 'jogo.exe'); assert.strictEqual(live[0].args[0], '-process_name', 'versão antiga do PresentMon ainda é aceita');
  f.stop(); await wait(20);
  console.log('FPS: medição OK (simulado).');
  process.exitCode = 0;
})();
