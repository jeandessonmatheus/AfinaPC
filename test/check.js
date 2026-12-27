'use strict';
// Valida o catálogo de ajustes. Uso: npm run check
const T = require('../src/tweaks');
const errs = [];
const ids = new Set();
const LEVELS = ['essential', 'recommended', 'optional'];
const PAGES = ['debloat', 'windows', 'mouse', 'keyboard', 'gpu', 'ai'];
for (const t of T.C) {
  if (ids.has(t.id)) errs.push('id duplicado: ' + t.id);
  ids.add(t.id);
  if (!t.name || !t.desc) errs.push(t.id + ': falta nome ou descrição');
  if (!LEVELS.includes(t.level)) errs.push(t.id + ': nível inválido');
  if (!t.pages.length || t.pages.some(p => !PAGES.includes(p))) errs.push(t.id + ': página inválida');
  const parts = t.regs.length + t.services.length + t.tasks.length + t.pc.length + (t.custom ? 1 : 0);
  if (!parts) errs.push(t.id + ': não altera nada');
  for (const r of t.regs) {
    if (!/^HK(CU|LM)\\/.test(r.k)) errs.push(t.id + ': chave fora de HKCU/HKLM: ' + r.k);
    if (!['REG_DWORD', 'REG_SZ'].includes(r.t)) errs.push(t.id + ': tipo inválido ' + r.t);
  }
}
// Toda frase com tf`…` do app precisa existir nos dois idiomas; os dicionários têm as mesmas chaves.
global.window = {};
require('../renderer/i18n.js');
const { en, es } = window.AFINA_I18N;
for (const k of Object.keys(en)) if (!(k in es)) errs.push('i18n: falta em es: ' + k);
for (const k of Object.keys(es)) if (!(k in en)) errs.push('i18n: falta em en: ' + k);
for (const t of T.C) for (const x of [t.name, t.desc, t.warn]) if (x && !(x in en)) errs.push(`i18n: ${t.id} sem tradução: ${x.slice(0, 50)}`);
const src = require('fs').readFileSync(require('path').join(__dirname, '../renderer/app.js'), 'utf8');
for (const [, body] of src.matchAll(/(?<!`)\btf`([^`]*)`/g)) {
  let k = '', n = 0;
  for (let i = 0; i < body.length; i++) {
    if (!body.startsWith('${', i)) { k += body[i]; continue; }
    let d = 1; i += 2;
    for (; d; i++) { if (body[i] === '{') d++; if (body[i] === '}') d--; }
    i--; k += `{${n++}}`;
  }
  if (!(k in en)) errs.push('i18n: frase sem tradução: ' + k);
}
// Cores por jogo: entra ao abrir, sai só depois de duas leituras sem o jogo, ignora leitura que falhou.
const { step, IDLE } = require('../src/gamewatch');
const g = c => [{ id: 'a', names: ['a.exe'], set: { bright: c } }], on = new Set(['a.exe']), off = new Set(['b.exe']);
let gst = IDLE;
[['abre', g(1), on, 'apply'], ['continua', g(1), on, null], ['cor editada', g(2), on, 'apply'], ['leitura falhou', g(2), null, null], ['1ª ausência', g(2), off, null],
  ['voltou', g(2), on, null], ['1ª ausência', g(2), off, null], ['2ª ausência', g(2), off, 'restore'], ['parado', g(2), off, null], ['abre de novo', g(2), on, 'apply'], ['cor removida', [], off, 'restore']]
  .forEach(([name, games, procs, want]) => { const r = step(gst, games, procs); gst = r.st; if (r.action !== want) errs.push(`gamewatch: ${name}: esperado ${want}, veio ${r.action}`); });
// Clipes: relógio do som, escolha dos pedaços e leitura do instante inicial.
const { audioFix, firstPts, pick } = require('../src/clips');
const eq = (name, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) errs.push(`clips: ${name}: esperado ${JSON.stringify(b)}, veio ${JSON.stringify(a)}`); };
eq('som no lugar', audioFix(1000, 45952, 2048), 0); eq('som atrasado 1 s', audioFix(2000, 45952, 2048), 48000); eq('som adiantado', audioFix(1000, 96000, 2048), -1);
eq('pedaços', pick([{ name: 's3', t: 60 }, { name: 's1', t: 20 }, { name: 's2', t: 40 }, { name: 's4', t: 80 }], 20, 's3').map(f => f.name), ['s2', 's3']);
eq('pts', firstPts(Buffer.from([9, 0, 0, 1, 0xe0, 0, 0, 0x80, 0x80, 5, 0x21, 0x00, 0x05, 0xbf, 0x21, 0])), 90000 / 90000);
eq('sem pts', firstPts(Buffer.alloc(50)), null);
// Ícones dos apps: um PNG de 96x96 com origem registrada para cada app da lista; só estes ficam com a letra.
{
  const fs = require('fs'), dir = require('path').join(__dirname, '..', 'renderer', 'apps'), ids = require('../data/apps.json').map(a => a.id);
  const noIcon = ['FACEITLTD.FACEITClient', 'JesseDuffield.lazygit', 'JohnMacFarlane.Pandoc', 'Intel.PresentMon.Console', 'Microsoft.DirectX'];
  const src = JSON.parse(fs.readFileSync(dir + '/sources.json', 'utf8')), files = fs.readdirSync(dir).filter(f => f.endsWith('.png')).map(f => f.slice(0, -4));
  for (const id of ids) if (files.includes(id) === noIcon.includes(id)) errs.push(`ícone: ${id}: ${noIcon.includes(id) ? 'tem ícone, tire da lista noIcon' : 'sem arquivo em renderer/apps'}`);
  for (const f of files) {
    const b = fs.readFileSync(`${dir}/${f}.png`);
    if (!ids.includes(f) || !src[f]) errs.push(`ícone: ${f}: fora da lista de apps ou sem origem em sources.json`);
    if (b.toString('latin1', 1, 4) !== 'PNG' || b.readUInt32BE(16) !== 96 || b.readUInt32BE(20) !== 96 || b.length > 40000) errs.push(`ícone: ${f}: precisa ser PNG 96x96 de até 40 KB`);
  }
}
console.log(`${T.C.length} ajustes verificados.`);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('Catálogo OK.');
