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
console.log(`${T.C.length} ajustes verificados.`);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log('Catálogo OK.');
