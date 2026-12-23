'use strict';
// Decide quando os ajustes de um jogo (cor e overlay) entram e saem. Função pura: recebe o que está rodando e devolve o que fazer.
// games: [{ id, names: ['jogo.exe'], set }]; procs: Set de nomes em minúsculas, ou null se a leitura falhou.
const IDLE = { id: null, key: null, misses: 0 };

function step(st, games, procs) {
  if (!procs) return { st, action: null };
  const running = games.filter(g => g.names.some(n => procs.has(n)));
  const g = running.find(x => x.id === st.id) || running[0];
  if (g) {
    const key = g.id + JSON.stringify(g.set);
    return { st: { id: g.id, key, misses: 0 }, action: key === st.key ? null : 'apply', set: g.set };
  }
  if (!st.id) return { st, action: null };
  // Um launcher pode fechar e reabrir o jogo: só sai depois de duas leituras seguidas sem ele.
  if (games.some(x => x.id === st.id) && st.misses < 1) return { st: { ...st, misses: st.misses + 1 }, action: null };
  return { st: IDLE, action: 'restore' };
}

module.exports = { step, IDLE };
