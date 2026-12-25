// Medição real, como administrador: lê por 6 s os quadros da área de trabalho (dwm) ou do programa indicado.
// node test/fps-live.js [arquivo de saída] [nome do programa sem .exe]
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const { FpsMeter } = require('../src/fps');
const out = process.argv[2] || path.join(os.tmpdir(), 'afinapc-fps.txt'), name = process.argv[3] || 'dwm';
fs.writeFileSync(out, '');
const say = t => { fs.appendFileSync(out, t + '\r\n'); console.log(t); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const session = () => /AfinaPC/.test(spawnSync('logman', ['query', '-ets'], { encoding: 'latin1' }).stdout);
(async () => {
  say('administrador: ' + (spawnSync('net', ['session']).status === 0));
  const f = new FpsMeter();
  for (const turn of [1, 2]) {
    f.target = name; await f.closing; f.start();
    for (let i = 0; i < 3; i++) { await wait(1000); say(`${name} ${turn}: ${JSON.stringify(f.value)}`); }
    say('captura aberta: ' + session());
    f.stop();
  }
  await f.closing; await wait(500);
  say('captura aberta depois de parar: ' + session());
  await wait(2000);
  process.exit();
})();
