// Contas da temperatura da CPU (só no Windows). Não abre o driver nem lê o processador.
if (process.platform !== 'win32') process.exit(0);
const assert = require('assert'), path = require('path');
const script = path.join(__dirname, '../ps/cputemp.ps1').replace(/'/g, "''");
const cases = [
  ['Ryzen comum', '[CpuTemp]::Amd(([uint64](48.5*8) -shl 21), 0)', 48.5],
  ['Ryzen com faixa deslocada', '[CpuTemp]::Amd((([uint64](97*8) -shl 21) -bor 0x80000), 0)', 48],
  ['Ryzen com o outro sinal da faixa', '[CpuTemp]::Amd((([uint64](97*8) -shl 21) -bor 0x30000), 0)', 48],
  ['1800X desconta 20', "[CpuTemp]::Amd(([uint64](70*8) -shl 21), [CpuTemp]::AmdOffset('AMD Ryzen 7 1800X Eight-Core Processor'))", 50],
  ['5600X não desconta', "[CpuTemp]::AmdOffset('AMD Ryzen 5 5600X 6-Core Processor')", 0],
  ['Intel: 100 menos a distância', '[CpuTemp]::Intel(([uint64]55 -shl 16), ([uint64]100 -shl 16))', 45],
  ['Intel sem limite informado', '[CpuTemp]::Intel(([uint64]55 -shl 16), 0)', 0],
  ['sem driver aberto', '[CpuTemp]::Read()', 0],
];
const r = require('child_process').spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `$ErrorActionPreference='Stop'; . '${script}'; ConvertTo-Json -Compress @(${cases.map(c => `(${c[1]})`).join(',')})`], { encoding: 'utf8' });
assert.strictEqual(r.status, 0, r.stderr);
assert.deepStrictEqual(JSON.parse(r.stdout).map((v, i) => [cases[i][0], v]), cases.map(c => [c[0], c[2]]));
console.log('Temperatura da CPU: contas OK.');
