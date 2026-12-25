// Medidor de FPS com um PresentMon falso: não abre programa nenhum. O teste real é test/fps-live.js.
const assert = require('assert'), cp = require('child_process'), { EventEmitter } = require('events');
process.exitCode = 1; // só vira 0 se chegar ao fim
let live = [], session = false; // session: a captura aberta no Windows, que sobrevive ao programa
cp.spawn = (exe, args) => {
  const p = new EventEmitter();
  p.stdout = new EventEmitter(); p.args = args;
  if (args.includes('--terminate_existing_session')) { setTimeout(() => { session = false; for (const x of live) x.kill(); p.emit('exit', 0); }, 5); return p; }
  p.kill = () => setImmediate(() => { live = live.filter(x => x !== p); p.emit('exit', null, 'SIGTERM'); });
  live.push(p); session = true; return p;
};
const { FpsMeter } = require('../src/fps');
const wait = ms => new Promise(r => setTimeout(r, ms));
const game = p => p.args[1];
(async () => {
  const f = new FpsMeter();
  await f.setTarget('bf6'); assert.deepStrictEqual(live.map(game), ['bf6.exe']);

  f.setTarget('discord'); f.setTarget('chrome'); f.setTarget('bf6'); await wait(40);
  assert.deepStrictEqual(live.map(game), ['bf6.exe'], 'alt+tab rápido deixa um medidor só, no jogo');

  await f.setTarget('chrome'); await wait(20);
  assert.deepStrictEqual([live.length, session], [0, false], 'fora do jogo não sobra captura aberta');
  await f.setTarget('bf6'); f.stop(); await f.setTarget('bf6'); await wait(20);
  assert.strictEqual(live.length, 1, 'religar o overlay no mesmo jogo volta a medir');

  live[0].stdout.emit('data', 'Application,ProcessID,MsBetweenPresents\r\n' + 'bf6.exe,1,10\r\n'.repeat(99) + 'bf6.exe,1,40\r\nbf6.exe,1,N');
  f.compute();
  assert.deepStrictEqual(f.value, { fps: 97, ms: 10.3, low: 25 });
  assert.strictEqual(f.read(60).fps, 97, 'a medição completa tem prioridade');

  live[0].emit('exit', 6);
  assert.deepStrictEqual([f.value, f.proc], [{ blocked: true }, null], 'captura negada aparece como bloqueada');
  assert.deepStrictEqual(f.read(144), { fps: 144, ms: 6.9, driver: true }, 'com a captura negada vale o FPS do driver');
  assert.deepStrictEqual(f.read(null), { blocked: true });
  await wait(600); assert.ok(f.value.blocked, 'e continua assim enquanto o jogo está na frente');
  live = []; f.stop(); assert.strictEqual(f.value, null);
  await f.setTarget('outro'); assert.strictEqual(live.length, 1, 'outro jogo volta a ser medido');

  f.stop(); await wait(20); assert.deepStrictEqual([live.length, session, f.value], [0, false, null]);
  console.log('FPS: medição OK (simulado).');
  process.exitCode = 0;
})();
