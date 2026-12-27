// Trocar de tela com uma tarefa rodando: ela continua, dá para acompanhar e o resultado fica guardado.
// Roda oculto e com backend simulado: npx electron test/tabs-test.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'afinapc-tabs-')));

async function inPage() {
  const bad = [], must = (ok, what) => { if (!ok) bad.push(what); };
  const wait = (ms = 60) => new Promise(r => setTimeout(r, ms));
  const page = () => document.querySelector('#page'), text = () => page().textContent, strip = () => (document.querySelector('#work') || {}).textContent || '';
  const click = async label => { const b = [...document.querySelectorAll(document.querySelector('.modal') ? '.modal .btn' : '#page .btn, #work .btn')].find(b => b.textContent.trim() === label); must(b, 'sem botão: ' + label); if (b) b.click(); await wait(); };
  const emit = (ev, m) => (window.__L[ev] || []).forEach(cb => cb(m));
  // Chamadas em `slow` ficam paradas até `end`.
  const slow = {}, real = window.afina.call, seen = [];
  window.afina.call = (n, ...a) => { seen.push(n); return n in slow ? new Promise(res => { slow[n] = async () => { delete slow[n]; res(await real(n, ...a)); await wait(); }; }) : real(n, ...a); };
  const end = n => slow[n] ? slow[n]() : must(false, 'não começou: ' + n);
  const visit = async id => { await go(id); await wait(); };

  slow['boost:run'] = 0;
  await visit('boost'); await click('Iniciar otimização'); await click('Iniciar');
  emit('job:step', { job: 'boost', step: 'tweaks', state: 'run', detail: '3 de 10' });
  await visit('painel');
  must(/Otimização completa/.test(strip()), 'boost: outra tela não avisa que a tarefa continua');
  emit('job:step', { job: 'boost', step: 'tweaks', state: 'run', detail: '7 de 10' });
  await visit('boost');
  must(/7 de 10/.test(text()), 'boost: o progresso se perdeu ao voltar');
  must([...page().querySelectorAll('.btn.primary')].some(b => b.disabled), 'boost: dá para iniciar de novo com a tarefa rodando');
  must(!strip(), 'boost: aviso aparece na própria tela da tarefa');
  await visit('boost');
  must(/7 de 10/.test(text()), 'boost: clicar na mesma aba apagou o progresso');
  await visit('painel'); await end('boost:run');
  must(S.page === 'painel', 'boost: terminar puxou de volta para a tela');
  await click('Ver resultado');
  must(S.page === 'boost' && /Relatório final/.test(text()), 'boost: relatório se perdeu');
  await visit('painel'); await visit('boost');
  must(!/Relatório final/.test(text()) && !strip(), 'boost: resultado já visto não saiu');

  slow['maint:run'] = 0;
  await visit('manut'); await click('Fazer revisão semanal');
  await visit('limpeza');
  emit('job:step', { job: 'weekly', index: 0, total: 7, label: 'Etapa A', state: 'run' }); emit('job:log', { job: 'weekly', text: 'linha fora da tela' });
  await visit('manut');
  must(/Etapa A/.test(text()) && /linha fora da tela/.test(text()), 'manutenção: etapas ou registro se perderam');
  await visit('painel'); await end('maint:run'); await visit('manut');
  must(/Concluído: Revisão semanal/.test(text()), 'manutenção: resultado se perdeu');

  slow['profiles:apply'] = 0;
  await visit('perfis'); await click('Aplicar perfil'); await click('Aplicar');
  await visit('jogos'); await end('profiles:apply');
  must(S.page === 'jogos' && !strip(), 'perfis: terminar puxou de volta para a tela');

  // Sair, terminar longe e voltar: o resultado espera na tela.
  for (const [id, call, clicks, want] of [['limpeza', 'clean:run', ['Limpar selecionados', 'Limpar'], /Relatório da limpeza/], ['checkup', 'checkup:run', ['Executar check-up'], /Pedem atenção/], ['apps', 'apps:act', ['Atualizar todos', 'Atualizar'], /linha do winget/]]) {
    slow[call] = 0;
    await visit(id); for (const c of clicks) await click(c);
    await visit('config'); emit('job:log', { job: 'apps', text: 'linha do winget' }); await end(call); await visit(id);
    must(want.test(text()), id + ': resultado se perdeu'); await visit('config');
  }
  // Se der erro longe da tela, a volta mostra o motivo.
  const ok = window.afina.call; let fail;
  window.afina.call = (n, ...a) => n === 'boost:run' ? new Promise((_, no) => { fail = no; }) : ok(n, ...a);
  await visit('boost'); await click('Iniciar otimização'); await click('Iniciar'); await visit('config'); fail(new Error('motivo do erro')); await wait(); await visit('boost');
  must(/motivo do erro/.test(text()), 'boost: o erro sumiu ao voltar'); window.afina.call = ok; await visit('config');

  // A tela de uma tarefa que terminou não pode desligar o medidor da tela aberta.
  slow['tweaks:apply'] = 0;
  await visit('gpu'); await click('Aplicar recomendados'); await click('Aplicar');
  await visit('painel'); await end('tweaks:apply');
  const m = seen.filter(n => n.startsWith('sampler:'));
  must(m[m.length - 1] === 'sampler:start', 'medidor desligado com o Painel aberto');
  await visit('config');
  must(seen.filter(n => n.startsWith('sampler:')).pop() === 'sampler:stop', 'medidor ficou ligado sem tela que precise dele');
  // Ajustes mudados por outra tela: a de antes é lida de novo.
  await visit('gpu');
  must([...page().querySelectorAll('.sw.on')].length > 0, 'gpu: tela antiga depois de aplicar');
  // Nenhuma tela espera leitura lenta: ela abre com a leitura parada e se completa quando os dados chegam.
  const direct = window.afina.call; let hold = null, change = v => v; const queue = [];
  window.afina.call = async (n, ...a) => { if (n === hold) await new Promise(res => queue.push(res)); const v = await direct(n, ...a); return n === 'input:get' ? change(v) : v; };
  const release = async () => { hold = null; queue.splice(0).forEach(f => f()); await wait(); };
  const opens = async id => await Promise.race([go(id).then(() => true), wait(400).then(() => false)]) && S.page === id && !!page().querySelector('h1');
  for (const [id, call, want] of [['memoria', 'ram:procs', /chrome/], ['mouse', 'input:get', /Velocidade do ponteiro/], ['teclado', 'input:get', /Atraso de repetição/], ['cores', 'color:get', /Brilho/], ['inicializacao', 'startup:list', /EpicGamesLauncher/],
    ['defia', 'def:status', /Pasta:/], ['restauracao', 'restore:info', /Último ponto/], ['jogos', 'games:list', /Preparar e jogar/], ['meupc', 'sys:hw', /Placa-mãe/], ['windows', 'tweaks:list', /Saiba mais/], ['gpu', 'tweaks:list', /Saiba mais/], ['debloat', 'tweaks:list', /Detalhes/], ['defia', 'tweaks:list', /Remover o componente Recall/]]) {
    const at = `${id} (${call})`;
    await visit('ferramentas'); forget(); if (window.drop || typeof drop === 'function') drop(call);
    hold = call; must(await opens(id), at + ': a tela esperou a leitura');
    if (id === 'memoria') must(S.cleanups.length > 0, 'memoria: sair antes da leitura deixa o relógio ligado');
    if (call === 'tweaks:list') { must(!want.test(text()), at + ': mostrou ajustes sem ler'); forget(); }
    await release(); must(want.test(text()), at + ': os dados não apareceram');
    if (call === 'tweaks:list') await wait(900); // a leitura completa volta sozinha
    await visit('ferramentas'); hold = call;
    must(await opens(id) && want.test(text()), at + ': a volta não mostrou a última leitura'); await release();
  }
  must(getComputedStyle(page().firstElementChild).animationName === 'none', 'a troca de tela tem animação');
  const speed = () => page().querySelector('.slider-row .val').textContent;
  change = v => ({ ...v, mouseSpeed: 15 }); await visit('mouse'); await wait();
  must(speed() === '15', 'mouse: a leitura nova não substituiu a antiga');
  await visit('ferramentas'); hold = 'input:get'; await go('mouse');
  page().querySelector('.slider-row input').dispatchEvent(new Event('pointerdown', { bubbles: true })); change = v => ({ ...v, mouseSpeed: 7 }); await release();
  must(speed() === '15', 'mouse: a leitura redesenhou por cima de quem estava mexendo');
  change = v => v; drop('def:status'); const good = window.afina.call;
  window.afina.call = (n, ...a) => n === 'def:status' ? Promise.reject(new Error('negado')) : good(n, ...a);
  await visit('defia'); must(/Não foi possível consultar o Defender/.test(text()), 'defia: a falha perdeu o aviso'); window.afina.call = good;
  await visit('config');

  for (const id of Object.keys(PAGES)) { await visit(id); must(!document.querySelector('#page .banner.bad') && page().children.length === 1 && !page().querySelector('.sk-head'), 'tela com erro: ' + id); }

  // Reparo do disco que depende de reiniciar: a tela precisa avisar.
  const run = window.afina.call; window.afina.call = (n, ...a) => n === 'maint:run' ? Promise.resolve({ ok: true, steps: [], reboot: true }) : run(n, ...a);
  await visit('manut'); await click('Executar'); await wait();
  must(/Reinicie o PC para o Windows terminar/.test(text()), 'manutenção: não avisou que precisa reiniciar'); window.afina.call = run; await visit('config');

  // Deixa uma tarefa rodando na tela, para o print (SHOT=arquivo.png).
  slow['maint:run'] = 0;
  await visit('manut'); await click('Fazer revisão semanal'); await visit('painel'); await wait(500);
  return bad;
}

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 1366, height: 860, webPreferences: { backgroundThrottling: false } });
  const errors = [];
  w.webContents.on('console-message', e => { if (e.level === 'error') errors.push('console: ' + e.message); });
  await w.loadURL('about:blank'); // o depurador só responde com uma página aberta
  const d = w.webContents.debugger; d.attach('1.3');
  await d.sendCommand('Page.enable');
  await d.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: require('./fixtures.js') + fs.readFileSync(path.join(__dirname, 'mock.js'), 'utf8') });
  await w.loadFile(path.join(__dirname, '../renderer/index.html'));
  await new Promise(r => setTimeout(r, 900));
  await w.webContents.executeJavaScript("document.querySelectorAll('.modal-bg').forEach(x => x.remove())");
  let bad;
  try { bad = await w.webContents.executeJavaScript(`(${inPage})()`); } catch (e) { bad = ['parou: ' + e.message]; }
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, Buffer.from((await d.sendCommand('Page.captureScreenshot')).data, 'base64'));
  bad.push(...errors);
  console.log(bad.length ? 'Troca de tela:\n - ' + bad.join('\n - ') : 'Troca de tela com tarefa rodando: OK (simulado).');
  app.exit(bad.length ? 1 : 0);
}).catch(e => { console.error(e); app.exit(1); });
setTimeout(() => { console.error('Troca de tela: passou de 40 s.'); app.exit(1); }, 40000).unref();
