'use strict';
// Atualização pelo GitHub Releases. O app só avisa; baixar e instalar depende do clique da pessoa,
// para nunca usar a internet nem fechar o app no meio de um jogo.
const PAGE = 'https://github.com/jeandessonmatheus/AfinaPC/releases/latest';
const DAY = 24 * 3600 * 1000;

function createUpdates({ updater, portable, getCfg, send, beforeInstall }) {
  let st = { status: updater ? 'idle' : 'unsupported', version: null, percent: 0, error: null, portable: !!portable, page: PAGE };
  const set = p => { st = { ...st, ...p }; send('update:state', st); return st; };
  const fail = e => set({ status: 'error', error: String((e && e.message) || e).split('\n')[0].slice(0, 200) });
  const busy = () => ['checking', 'downloading', 'installing'].includes(st.status);

  if (updater) {
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.logger = null;
    // A biblioteca manda um número fixo por instalação em cada consulta. O AfinaPC não tem telemetria: vai um valor igual para todos.
    updater.requestHeaders = { 'x-user-staging-id': '00000000-0000-0000-0000-000000000000' };
    // Os demais erros chegam pela promessa de cada chamada; o do instalador só chega por aqui.
    updater.on('error', e => { if (st.status === 'installing') fail(e); });
    updater.on('download-progress', p => { const percent = Math.floor(p.percent); if (percent !== st.percent) set({ percent }); });
  }

  async function check() {
    if (!updater || busy()) return st;
    set({ status: 'checking', error: null });
    try {
      const r = await updater.checkForUpdates();
      return r && r.isUpdateAvailable ? set({ status: 'available', version: r.updateInfo.version }) : set({ status: 'none', version: null });
    } catch (e) { return fail(e); }
  }

  async function install() {
    // A versão portátil é um arquivo solto: quem troca é a pessoa, pela página de download.
    if (!updater || portable || busy() || !st.version) return st;
    set({ status: 'downloading', percent: 0, error: null });
    try {
      await updater.downloadUpdate();
      set({ status: 'installing' });
      await beforeInstall();
      updater.quitAndInstall(true, true);
      return st;
    } catch (e) { return fail(e); }
  }

  const auto = () => { if (getCfg().autoUpdate && st.status !== 'available') check(); };
  function start() {
    if (!updater) return;
    setTimeout(auto, 10000).unref();
    setInterval(auto, DAY).unref();
  }

  return { state: () => st, check, install, start };
}

module.exports = { createUpdates };
