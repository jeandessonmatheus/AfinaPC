'use strict';
// Confere o fluxo de atualização com um atualizador falso: node test/update.js
const assert = require('assert');
const { createUpdates } = require('../src/update');

function make({ found = '2.0.0', portable = false, failDownload = false } = {}) {
  const log = [];
  const updater = {
    on() {},
    checkForUpdates: async () => { log.push('check'); if (found instanceof Error) throw found; return { isUpdateAvailable: !!found, updateInfo: { version: found || '1.0.0' } }; },
    downloadUpdate: async () => { log.push('download'); if (failDownload) throw new Error('sha512 mismatch\nstack'); },
    quitAndInstall: () => log.push('install'),
  };
  const u = createUpdates({ updater, portable, getCfg: () => ({ autoUpdate: true }), send: () => {}, beforeInstall: async () => { log.push('cleanup'); } });
  return { u, log, updater };
}

(async () => {
  let t = make();
  assert.strictEqual(t.updater.autoDownload, false);
  await t.u.install(); assert.deepStrictEqual(t.log, [], 'não instala sem ter verificado');
  assert.strictEqual((await t.u.check()).status, 'available');
  await Promise.all([t.u.install(), t.u.install()]);
  assert.deepStrictEqual(t.log, ['check', 'download', 'cleanup', 'install'], 'limpa antes de instalar, uma vez só');

  t = make({ found: null }); assert.strictEqual((await t.u.check()).status, 'none');
  t = make({ found: new Error('net::ERR') }); assert.strictEqual((await t.u.check()).status, 'error');
  t = make({ failDownload: true }); await t.u.check();
  const s = await t.u.install();
  assert.deepStrictEqual([s.status, s.error, t.log.includes('install')], ['error', 'sha512 mismatch', false], 'arquivo ruim não é instalado');
  t = make({ portable: true }); await t.u.check(); await t.u.install();
  assert.deepStrictEqual(t.log, ['check'], 'portátil só avisa');
  const none = createUpdates({ updater: null, getCfg: () => ({}), send: () => {} });
  assert.strictEqual((await none.check()).status, 'unsupported');
  console.log('Atualização: fluxo OK (simulado).');
})().catch(e => { console.error(e); process.exit(1); });
