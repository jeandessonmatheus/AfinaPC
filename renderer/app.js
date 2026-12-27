'use strict';
/* AfinaPC — interface (renderer). DOM puro, ícones Lucide embutidos (icons.js). */

// Estas chamadas mudam os ajustes: a última leitura guardada (S.seen) deixa de valer, mesmo se derem erro.
const CHANGES = new Set(['tweaks:apply', 'tweaks:revert', 'tweaks:revertAll', 'profiles:apply', 'boost:run', 'games:play']);
let changeN = 0;
const forget = () => { changeN++; S.seen = null; ['input:get', 'startup:list', 'restore:info', 'ram:procs'].forEach(drop); };
// Chamada que grava → leitura guardada que ela invalida.
const WRITES = { 'input:set': 'input:get', 'color:apply': 'color:get', 'color:reset': 'color:get', 'color:resetAll': 'color:get', 'startup:toggle': 'startup:list', 'def:allow': 'def:status', 'restore:create': 'restore:info', 'maint:run': 'restore:info',
  'ram:free': 'ram:procs', 'ram:close': 'ram:procs', 'games:setting': 'games:list', 'games:color': 'games:list', 'games:overlay': 'games:list', 'games:pick': 'games:list', 'games:remove': 'games:list' };
async function api(n, ...a) {
  const clean = CHANGES.has(n) ? forget : WRITES[n] ? () => drop(WRITES[n]) : null;
  if (!clean) return window.afina.call(n, ...a);
  clean();
  try { return await window.afina.call(n, ...a); } finally { clean(); }
}
// Leituras lentas do Windows: quem pedir durante uma leitura espera a mesma, e a última fica guardada em `last`.
const last = new Map(), reading = new Map();
const drop = n => { last.delete(n); reading.delete(n); };
function read(n, ...a) {
  if (reading.has(n)) return reading.get(n);
  const p = api(n, ...a).then(v => { if (reading.get(n) === p) last.set(n, { v, text: JSON.stringify(v) }); return v; }).finally(() => { if (reading.get(n) === p) reading.delete(n); });
  reading.set(n, p);
  return p;
}
const loading = () => el('div', { class: 'loadline' }, el('span', { class: 'spin' }), 'Analisando…');
// Preenche um pedaço da tela sem segurar a abertura dela: mostra a última leitura e redesenha se a nova vier diferente.
// `draw` devolve o conteúdo de `box` ou desenha por conta própria. Quem já está mexendo ali não é interrompido.
// `fallback` é o que desenhar se a primeira leitura falhar; sem ele, aparece o erro.
function live(n, box, draw, fallback) {
  const old = last.get(n); let used = false;
  const show = v => { const c = draw(v); if (c) box.replaceChildren(...[].concat(c)); };
  if (old) show(old.v); else box.replaceChildren(loading());
  for (const e of ['pointerdown', 'keydown']) box.addEventListener(e, () => { used = true; });
  const get = () => read(n).then(v => {
    const now = last.get(n), valid = now && now.v === v;
    if (old) { if (valid && !used && now.text !== old.text) show(v); } else if (valid) show(v); else return get(); // algo mudou no meio: lê de novo
  });
  get().catch(e => { if (old) toast(errMsg(e), 'bad'); else if (fallback !== undefined) show(fallback); else box.replaceChildren(el('div', { class: 'banner bad' }, icon('circle-alert'), errMsg(e))); });
}
// Leitura completa. Se algo mudou no meio do caminho, ela não é guardada.
let allJob = null;
function readAll() {
  const n = changeN;
  if (allJob && allJob.n === n) return allJob.p;
  const job = { n, p: Promise.all([api('tweaks:list'), read('sys:hw')]).then(data => { if (n === changeN) S.seen = { data, at: new Date().toISOString() }; return data; }).finally(() => { if (allJob === job) allJob = null; }) };
  allJob = job;
  return job.p;
}
const onEvt = (e, cb) => window.afina.on(e, cb);
const $ = (s, r = document) => r.querySelector(s);

function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) p.startsWith('--') ? n.style.setProperty(p, x) : (n.style[p] = x);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) n.setAttribute(k, '');
    else n.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
}
function icon(name, size = 18, extra = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('class', 'lucide ' + extra);
  s.innerHTML = (window.LUCIDE || {})[name] || '';
  return s;
}

const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
function fmtB(b) {
  b = Number(b) || 0;
  if (b >= 1e12) return nf1.format(b / 1e12) + ' TB';
  if (b >= 1e9) return nf1.format(b / 1e9) + ' GB';
  if (b >= 1e6) return nf1.format(b / 1e6) + ' MB';
  if (b >= 1e3) return nf0.format(b / 1e3) + ' KB';
  return nf0.format(b) + ' B';
}
const fmtDate = iso => { try { return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return iso; } };
function ago(iso) {
  if (!iso) return tr('nunca');
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 90) return tr('agora há pouco'); if (s < 3600) return tf`há ${Math.round(s / 60)} min`; if (s < 86400) return tf`há ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86400); return d === 1 ? tr('ontem') : tf`há ${d} dias`;
}

// ───────────── Estado global ─────────────
let uid = 0; // ids únicos para gradientes SVG
const S = { health: null, cfg: null, info: null, page: 'painel', cleanups: [], hist: [], lastSample: null };
// Histórico de desempenho desta sessão (amostras reais do monitor, 1 por segundo, até 10 min)
onEvt('sampler:data', s => { S.lastSample = s; S.hist.push({ t: Date.now(), cpu: s.cpu, gpu: s.gpu, ram: s.ram, disk: s.disk, temp: s.cpuT || s.gpuT, net: s.down === null || s.down === undefined ? null : s.down + s.up }); if (S.hist.length > 600) S.hist.shift(); });
onEvt('ram:auto', r => toast(tf`Memória livre: ${fmtB(r.before)} → ${fmtB(r.after)}`));
onEvt('toast', m => toast(m.msg, m.kind || ''));
onEvt('clips:saved', () => refresh('clipes'));
onEvt('clips:state', () => refresh('clipes'));

// ───────────── Componentes ─────────────
function toast(msg, kind = '') {
  const t = el('div', { class: 'toast ' + kind }, icon(kind === 'bad' ? 'circle-x' : kind === 'warn' ? 'triangle-alert' : 'circle-check', 18), el('div', {}, tr(msg)));
  $('#toasts').append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, kind === 'bad' ? 9000 : 5000);
}
function errMsg(e) { return String((e && e.message) || e).replace(/^Error invoking remote method 'api': (Error: )?/, ''); }
// `box`: onde o erro também fica escrito, para quem estava em outra tela quando ele aconteceu.
async function safe(fn, okMsg, box) { try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { toast(errMsg(e), 'bad'); if (box) box.replaceChildren(el('div', { class: 'banner bad' }, icon('circle-alert'), errMsg(e))); return undefined; } }

function modal(title, body, buttons = [{ label: 'Fechar', value: null }]) {
  return new Promise(res => {
    const back = document.activeElement;
    const close = v => { bg.remove(); document.removeEventListener('keydown', esc); if (back && back.isConnected) back.focus(); res(v); };
    const esc = e => {
      if (e.key === 'Escape') return close(null);
      if (e.key !== 'Tab') return;
      // O Tab dá a volta dentro da janela, sem escapar para a tela de trás.
      const f = [...bg.querySelectorAll('button, input, select, textarea, a[href]')].filter(x => !x.disabled), first = f[0], last = f[f.length - 1];
      if (!bg.contains(document.activeElement) || document.activeElement === (e.shiftKey ? first : last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    const bg = el('div', { class: 'modal-bg', onclick: e => { if (e.target === bg) close(null); } },
      el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, el('header', {}, title), el('div', { class: 'body' }, body),
        el('footer', {}, buttons.map(b => el('button', { class: 'btn ' + (b.cls || ''), onclick: () => close(typeof b.value === 'function' ? b.value() : b.value) }, b.label)))));
    document.addEventListener('keydown', esc);
    document.body.append(bg);
    translateTree(bg);
    bg.querySelector('footer .btn').focus();
  });
}
const confirmBox = (title, text, okLabel = 'Confirmar', cls = 'primary') => modal(title, el('p', {}, text), [{ label: 'Cancelar', value: false, cls: 'ghost' }, { label: okLabel, value: true, cls }]);

const TOUR = [
  ['sparkles', 'Bem-vindo ao AfinaPC', 'Otimizador de Windows gratuito e de código aberto. Tudo o que ele muda fica no histórico e pode ser desfeito em Restauração.'],
  ['rocket', 'Otimização completa', 'Um clique aplica os ajustes recomendados, limpa arquivos e libera memória. Comece por aqui se quiser o caminho rápido.'],
  ['package-x', 'Debloat e Windows', 'Desligue telemetria, recursos e apps de fábrica que você não usa. Cada ajuste tem botão Desfazer.'],
  ['gauge', 'Overlay, Clipes e Cores', 'Veja CPU/GPU/FPS por cima do jogo, guarde os últimos segundos da partida e ajuste as cores da tela.'],
  ['shield-check', 'Sem pegadinha', 'Sem conta, sem assinatura, sem anúncios, sem telemetria. Abra como administrador para os ajustes funcionarem.'],
];
function startTour() {
  let i = 0;
  const bg = el('div', { class: 'modal-bg' });
  const body = el('div', { class: 'modal tour', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Apresentação' });
  function draw() {
    const [ic, title, text] = TOUR[i];
    const last = i === TOUR.length - 1;
    body.replaceChildren(
      el('div', { class: 'tour-ico' }, icon(ic, 34)),
      el('header', { style: { border: 0, fontSize: '19px' } }, title),
      el('div', { class: 'body' }, el('p', {}, text)),
      el('div', { class: 'tour-dots' }, TOUR.map((_, k) => el('i', { class: k === i ? 'on' : '' }))),
      el('footer', {},
        btn('Pular', 'ghost', finish),
        el('div', { class: 'grow' }),
        i > 0 ? btn('Voltar', '', () => { i--; draw(); }) : null,
        btn(last ? 'Começar' : 'Próximo', 'primary', () => { if (last) finish(); else { i++; draw(); } })));
    translateTree(body);
    body.querySelector('.btn.primary').focus();
  }
  function finish() { bg.remove(); api('cfg:set', { seenTour: true }).then(c => { S.cfg = c; }); }
  bg.append(body); document.body.append(bg); draw(); translateTree(bg);
}

// ───────────── Tarefas em andamento ─────────────
// Trocar de tela não interrompe nada: a tela com tarefa rodando sai da janela, mas continua viva em `kept` e volta como estava.
const work = new Map(), kept = new Map(); // tela → quantas tarefas; tela → { node, cleanups }
const RESULTS = ['boost', 'manut', 'limpeza', 'checkup', 'apps', 'tvel', 'pacotes']; // o resultado fica na tela: espera a pessoa voltar
const runCleanups = l => { for (const c of l.splice(0)) { try { c(); } catch { /* ignora */ } } };
async function track(fn) {
  const id = S.page; work.set(id, (work.get(id) || 0) + 1);
  try { return await fn(); } finally {
    if (work.get(id) > 1) work.set(id, work.get(id) - 1);
    else { work.delete(id); if (kept.has(id) && !RESULTS.includes(id)) { runCleanups(kept.get(id).cleanups); kept.delete(id); } }
    drawWork();
  }
}
function drawWork() {
  const box = $('#work'); if (!box) return;
  box.replaceChildren(...[...kept.keys()].filter(id => id !== S.page).map(id => {
    const on = work.has(id), label = tr(pageLabel(id));
    return el('div', { class: 'banner info' }, on ? el('span', { class: 'spin' }) : icon('info'), on ? tf`${label}: em andamento` : tf`${label}: terminou`, btn(on ? 'Ver andamento' : 'Ver resultado', 'sm', () => go(id)));
  }));
  translateTree(box);
}
// Redesenha a tela só se ela ainda estiver aberta: uma tarefa que termina não puxa a pessoa de volta.
const refresh = id => { if (S.page === id) go(id, true); };
async function busy(btn, fn) {
  const kids = [...btn.childNodes]; btn.disabled = true;
  btn.replaceChildren(el('span', { class: 'spin' }), ' ' + btn.textContent.trim());
  try { return await track(fn); } finally { btn.disabled = false; btn.replaceChildren(...kids); }
}
function sw(on, onclick, disabled, tip) {
  const b = el('button', { class: 'sw' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(!!on), disabled: !!disabled, 'data-tip': tip || (on ? 'Desligar' : 'Ligar') });
  b.addEventListener('click', () => onclick(b));
  return b;
}
const btn = (label, cls, onclick, ic) => el('button', { class: 'btn ' + (cls || ''), onclick }, ic ? icon(ic, 16) : null, label);
function head(ic, title, sub, ...right) {
  return el('div', { class: 'page-head' }, el('div', { class: 'ico' }, icon(ic, 26)),
    el('div', { class: 'grow' }, el('h1', {}, title), sub ? el('p', {}, sub) : null),
    el('div', { class: 'right' }, ...right));
}
const sectionTitle = (t, ...right) => el('div', { class: 'section-title' }, el('span', { class: 'grow' }, t), ...right);
const card = (props, ...kids) => el('div', Object.assign({ class: 'card' }, props || {}), ...kids);
const cardTitle = (ic, title, ...right) => el('div', { class: 'card-title' }, icon(ic, 20), el('b', {}, title), ...right);
const empty = (ic, text) => el('div', { class: 'empty' }, icon(ic, 30), el('div', {}, text));
function searchBox(ph, oninput) { return el('div', { class: 'search' }, icon('search', 16), el('input', { class: 'input', placeholder: ph, 'aria-label': ph, oninput: e => oninput(e.target.value.toLowerCase()) })); }
function ring(pct, big, small, size = 160, intro = false) {
  const p = Math.max(0, Math.min(100, pct)), id = 'rg' + (++uid);
  // Arco de 270 graus aberto embaixo; pathLength=100 deixa o traço direto em porcentagem.
  const arc = r => { const k = r * Math.SQRT1_2; return `M${100 - k} ${100 + k}A${r} ${r} 0 1 1 ${100 + k} ${100 + k}`; };
  const svg = `<svg class="arc" viewBox="0 0 200 200" fill="none" stroke-linecap="round" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="16" y1="0" x2="184" y2="0"><stop offset=".25" stop-color="var(--accent)"/><stop offset=".8" stop-color="var(--info)"/></linearGradient></defs>
<path class="halo" d="${arc(96)}" stroke-width="1.5"/><path class="tr" d="${arc(82)}" stroke-width="13"/>${p > 0 ? `<path class="val" d="${arc(82)}" stroke="url(#${id})" stroke-width="13" pathLength="100" stroke-dasharray="100 200" stroke-dashoffset="${(100 - p).toFixed(1)}"/>` : ''}</svg>`;
  return el('div', { class: 'ring' + (intro ? ' intro' : ''), style: { '--size': size + 'px' } }, el('div', { html: svg, style: { position: 'absolute', inset: 0 } }), el('div', { style: { position: 'relative' } }, big.nodeType ? big : el('b', String(big).length > 5 ? { style: { fontSize: size * .14 + 'px' } } : {}, big), small.nodeType ? small : el('small', {}, small)));
}
function spark(series, opts = {}) {
  const W = 600, H = opts.h || 90, gid = 'sg' + (++uid) + '_'; const max = opts.max || 100;
  const svgNs = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(svgNs, 'svg'); s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('class', 'spark');
  const cs = getComputedStyle(document.documentElement);
  const colors = opts.colors || [cs.getPropertyValue('--accent').trim(), cs.getPropertyValue('--info').trim(), cs.getPropertyValue('--c-disk').trim()];
  let defs = '<defs>';
  series.forEach((ser, k) => { defs += `<linearGradient id="${gid}${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${colors[k]}" stop-opacity=".35"/><stop offset="1" stop-color="${colors[k]}" stop-opacity="0"/></linearGradient>`; });
  defs += '</defs>';
  let body = '';
  for (let y = 0; y <= 2 && !opts.plain; y++) body += `<line x1="0" x2="${W}" y1="${(H - 2) * y / 2 + 1}" y2="${(H - 2) * y / 2 + 1}" stroke="${cs.getPropertyValue('--line').trim()}" stroke-width="1" stroke-dasharray="3 5"/>`;
  series.forEach((ser, k) => {
    const pts = ser.filter(v => v !== null && v !== undefined);
    if (pts.length < 2) return;
    const step = W / (pts.length - 1);
    const xy = pts.map((v, i) => [i * step, H - 2 - (H - 6) * Math.min(1, v / max)]);
    const f = n => n.toFixed(1);
    const d = xy.map((p, i) => { if (!i) return `M${f(p[0])} ${f(p[1])}`; const q = xy[i - 1], m = (q[0] + p[0]) / 2; return `C${f(m)} ${f(q[1])} ${f(m)} ${f(p[1])} ${f(p[0])} ${f(p[1])}`; }).join(' ');
    if (k === 0 || opts.fillAll) body += `<path d="${d} L ${W} ${H} L 0 ${H} Z" fill="url(#${gid}${k})"/>`;
    body += `<path d="${d}" fill="none" stroke="${colors[k]}" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  });
  s.innerHTML = defs + body;
  return s;
}
function logBox(job) {
  const pre = el('pre', { class: 'log', style: { display: 'none' } });
  S.cleanups.push(onEvt('job:log', m => {
    if (m.job !== job) return;
    pre.style.display = 'block';
    pre.textContent += String(m.text).replace(/\u0000/g, '').replace(/\r(?!\n)/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
    if (pre.textContent.length > 200000) pre.textContent = pre.textContent.slice(-150000);
    pre.scrollTop = pre.scrollHeight;
  }));
  pre.clear = () => { pre.textContent = ''; pre.style.display = 'none'; };
  return pre;
}
function summarize(results) {
  const ok = results.filter(r => r.ok).length, bad = results.filter(r => !r.ok);
  if (results.length === 0) toast('Nada a aplicar: já estava tudo ativo.');
  else if (!bad.length) toast(tf`${ok} ajuste(s) concluído(s).`);
  else toast(tf`${ok} concluído(s), ${bad.length} com problema: ${bad.map(b => b.error).slice(0, 2).join(' | ')}`, 'warn');
}
// Ícone do app do winget; sem arquivo em renderer/apps, fica a letra.
const noIcon = new Set(); // já falharam: vão direto para a letra, sem piscar a cada redesenho
const appIcon = a => noIcon.has(a.id) ? el('span', { class: 'logo', style: { background: hashColor(a.name) } }, initials(a.name))
  : el('img', { class: 'logo pic', src: `apps/${encodeURIComponent(a.id)}.png`, alt: '', onerror: e => { noIcon.add(a.id); e.target.replaceWith(appIcon(a)); } });
function hashColor(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `linear-gradient(135deg, hsl(${(h % 90) + 215} 75% 56%), hsl(${(h % 60) + 245} 65% 26%))`; }
const initials = s => s.split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w[0])).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';

// ───────────── Idioma (i18n) ─────────────
// Chave = texto em PT (renderer/i18n.js). Varre o DOM e troca o texto exato.
const curLang = () => (S.cfg && S.cfg.lang) || 'pt';
function tr(s) { const l = curLang(); if (l === 'pt' || !window.AFINA_I18N) return s; const d = window.AFINA_I18N[l] || {}; return d[s] !== undefined ? d[s] : s; }
function translateTree(root) {
  if (!root) return;
  const l = curLang(), dict = (window.AFINA_I18N && window.AFINA_I18N[l]) || {};
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const orig = n.__pt !== undefined ? n.__pt : (n.__pt = n.nodeValue);
    const key = orig.trim(); if (!key) continue;
    if (l === 'pt') { if (n.nodeValue !== orig) n.nodeValue = orig; continue; }
    const t = dict[key];
    if (t !== undefined) { const lead = orig.match(/^\s*/)[0], trail = orig.match(/\s*$/)[0]; n.nodeValue = lead + t + trail; }
  }
  for (const node of root.querySelectorAll('[data-tip],[placeholder],[aria-label]')) {
    for (const a of ['data-tip', 'placeholder', 'aria-label']) {
      if (!node.hasAttribute(a)) continue;
      const store = '__pt_' + a; const orig = node[store] !== undefined ? node[store] : (node[store] = node.getAttribute(a));
      const key = orig.trim(); if (!key) continue;
      if (l === 'pt') { node.setAttribute(a, orig); continue; }
      const t = dict[key]; if (t !== undefined) node.setAttribute(a, t);
    }
  }
}
// Conteúdo redesenhado depois de a página montar (filtros, listas, resultados) também é traduzido.
new MutationObserver(ms => { if (curLang() !== 'pt') new Set(ms.map(m => m.target)).forEach(translateTree); }).observe(document.body, { childList: true, subtree: true });
// Template com interpolação: `tf` reconstrói uma chave com {0},{1}… traduz e repõe os valores.
function tf(strs, ...vals) {
  const key = strs.reduce((a, s, i) => a + '{' + (i - 1) + '}' + s);
  return tr(key).replace(/\{(\d+)\}/g, (_, i) => vals[i]);
}

// ───────────── Tema ─────────────
const DARK = { 'roxo-claro': 'roxo', 'rosa-claro': 'rosa', claro: 'esmeralda' }, LIGHT = { roxo: 'roxo-claro', rosa: 'rosa-claro', esmeralda: 'claro', grafite: 'claro' };
const isLight = () => S.cfg.theme in DARK;
function applyTheme() {
  const d = document.documentElement.dataset;
  d.theme = S.cfg.theme || 'roxo'; d.mode = isLight() ? 'light' : 'dark'; d.fx = S.cfg.effects === false ? 'off' : 'on';
  $('#themebtn').replaceChildren(icon(isLight() ? 'moon' : 'sun', 16));
}
async function setTheme(t) { S.cfg = await api('cfg:set', { theme: t }); applyTheme(); }

// ───────────── Navegação ─────────────
// [id, nome, ícone, subpáginas]. A primeira subpágina é a própria página do item.
const NAV = [
  ['painel', 'Painel', 'house'],
  ['memoria', 'Memória', 'memory-stick'],
  ['meupc', 'Meu PC', 'monitor'],
  ['jogos', 'Jogos', 'gamepad-2', [['jogos', 'Biblioteca', 'gamepad-2'], ['clipes', 'Clipes', 'video']]],
  ['overlay', 'Overlay', 'gauge'],
  ['cores', 'Cores da tela', 'palette'],
  ['boost', 'Otimização', 'rocket', [['boost', 'Otimização completa', 'rocket'], ['debloat', 'Debloat', 'package-x'], ['windows', 'Windows', 'app-window'], ['mouse', 'Mouse', 'mouse'], ['teclado', 'Teclado', 'keyboard'], ['gpu', 'GPU', 'circuit-board'], ['perfis', 'Perfis', 'layout-grid']]],
  ['manut', 'Manutenção', 'wrench', [['manut', 'Reparos', 'wrench'], ['limpeza', 'Limpeza', 'trash-2'], ['inicializacao', 'Inicialização', 'power'], ['checkup', 'Check-up', 'heart-pulse'], ['restauracao', 'Restauração', 'history']]],
  ['ferramentas', 'Ferramentas', 'wand-sparkles', [['ferramentas', 'Todas', 'layout-grid'], ['apps', 'Instalar apps', 'download'], ['defia', 'Defender e IA', 'shield-check'], ['tvel', 'Teste de velocidade', 'wifi'], ['pacotes', 'Perda de pacotes', 'activity'], ['tmouse', 'Teste do mouse', 'mouse-pointer-click'], ['tmonitor', 'Teste de monitor', 'monitor-check'], ['placas', 'Comparar placas', 'chart-column']]],
  ['config', 'Configurações', 'settings'],
];
const pageLabel = id => (((navOf(id)[3] || []).find(([c]) => c === id)) || navOf(id))[1];
const navOf = id => NAV.find(([p, , , subs]) => p === id || (subs || []).some(([c]) => c === id));
const TOOLS = [
  ['tmouse', 'Teste do mouse', 'mouse-pointer-click', 'Botões, rodinha, duplo clique e taxa de atualização.'],
  ['tmonitor', 'Teste de monitor', 'monitor-check', 'Movimento, ghosting, pixels mortos e vazamento de luz.'],
  ['tvel', 'Teste de velocidade', 'wifi', 'Download, upload, ping e jitter pela Cloudflare.'],
  ['pacotes', 'Perda de pacotes', 'activity', 'Perda, atraso e em que ponto da rota ela começa.'],
  ['placas', 'Comparar placas', 'chart-column', 'Quanto uma placa de vídeo é mais rápida que outra.'],
  ['defia', 'Defender e IA', 'shield-check', 'Liberar o app no Defender e desligar a IA do Windows.'],
  ['checkup', 'Check-up', 'heart-pulse', '26 verificações de saúde e segurança do PC.'],
];
// Predefinições de cor (valores próprios do AfinaPC), usadas em Cores da tela e por jogo.
const COLOR_PRESETS = [
  ['Normal', 'monitor', { bright: 1, contrast: 1, gamma: 1, temp: 0 }],
  ['Competitivo (FPS)', 'crosshair', { bright: 1.08, contrast: 1.12, gamma: 1, temp: -8 }],
  ['Cenas escuras', 'moon', { bright: 1.18, contrast: 1, gamma: 1.25, temp: 0 }],
  ['Mundo aberto', 'sun', { bright: 1.05, contrast: 1.08, gamma: 1.05, temp: 6 }],
  ['Cinema', 'clapperboard', { bright: 0.96, contrast: 1.1, gamma: 1, temp: 12 }],
  ['Conforto noturno', 'bed', { bright: 0.9, contrast: 1, gamma: 1, temp: 38 }],
];
let dragId = null;
function persistNavOrder() {
  const order = [...document.querySelectorAll('#nav .nav-item')].map(b => b.dataset.id);
  api('cfg:set', { navOrder: order }).then(c => { S.cfg = c; });
}
function applyNavOrder() {
  const order = (S.cfg && S.cfg.navOrder) || []; if (!order.length) return;
  const pos = b => { const i = order.indexOf(b.dataset.id); return i < 0 ? 999 : i; };
  $('#nav').append(...[...document.querySelectorAll('.nav-item')].sort((a, b) => pos(a) - pos(b)));
}
function buildNav() {
  const nav = $('#nav'); nav.replaceChildren();
  for (const [id, label, ic] of NAV) {
    const b = el('button', { class: 'nav-item', draggable: 'true', 'data-id': id, 'data-tip': label, onclick: () => go(id) }, icon(ic, 21), el('span', {}, label));
    b.addEventListener('dragstart', e => { dragId = id; b.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
    b.addEventListener('dragend', () => { b.classList.remove('dragging'); dragId = null; });
    b.addEventListener('dragover', e => { if (dragId && dragId !== id) { e.preventDefault(); b.classList.add('drop-to'); } });
    b.addEventListener('dragleave', () => b.classList.remove('drop-to'));
    b.addEventListener('drop', e => {
      e.preventDefault(); b.classList.remove('drop-to');
      const from = document.querySelector('.nav-item.dragging'); if (!from || from === b) return;
      const r = b.getBoundingClientRect(); (e.clientY > r.top + r.height / 2) ? b.after(from) : b.before(from);
      persistNavOrder();
    });
    nav.append(b);
  }
  applyNavOrder();
  translateTree(nav);
}
function drawSubnav(id) {
  const [parent, , , subs] = navOf(id);
  document.querySelectorAll('.nav-item').forEach(n => { const on = n.dataset.id === parent; n.classList.toggle('active', on); on ? n.setAttribute('aria-current', 'page') : n.removeAttribute('aria-current'); });
  $('#subnav').replaceChildren(...(subs || []).map(([c, l, ic]) => el('button', { class: c === id ? 'on' : '', onclick: () => go(c) }, icon(ic, 15), l)));
  translateTree($('#subnav'));
}
function skeleton() {
  return el('div', {}, el('div', { class: 'sk-head' }, el('div', { class: 'sk', style: { width: '52px', height: '52px', borderRadius: '15px' } }), el('div', { style: { flex: 1 } }, el('div', { class: 'sk sk-line', style: { width: '220px', height: '20px', marginBottom: '10px' } }), el('div', { class: 'sk sk-line', style: { width: '420px', maxWidth: '80%' } }))),
    el('div', { class: 'grid' }, Array.from({ length: 6 }, () => el('div', { class: 'sk', style: { height: '170px' } }))));
}
let navN = 0; // só o último pedido de tela é mostrado
async function go(id, fresh) {
  const root = $('#page');
  if (id === S.page && work.has(id) && S.view && !fresh) return;
  if (id !== S.page && work.has(S.page) && S.view) kept.set(S.page, { node: S.view, cleanups: S.cleanups.splice(0) });
  else runCleanups(S.cleanups);
  S.page = id; S.view = null; const n = ++navN;
  drawSubnav(id);
  const back = kept.get(id); kept.delete(id); drawWork();
  root.inert = !back; // a tela de saída continua à vista por um instante, mas não aceita cliques
  if (back) {
    S.view = back.node; S.cleanups = back.cleanups; translateTree(back.node); root.replaceChildren(back.node); back.node.dispatchEvent(new Event('back')); $('#main').scrollTop = 0;
    back.node.querySelectorAll('.log').forEach(l => { l.scrollTop = l.scrollHeight; });
    return;
  }
  const wait = setTimeout(() => { if (n === navN) root.replaceChildren(skeleton()); }, 120); // tela rápida não pisca o esqueleto
  const page = el('div');
  try { await PAGES[id](page); } catch (e) { page.replaceChildren(el('div', { class: 'banner bad' }, icon('circle-alert'), tf`Erro ao abrir a página: ${errMsg(e)}`)); }
  clearTimeout(wait);
  if (n === navN) { root.inert = false; S.view = page; translateTree(page); root.replaceChildren(page); $('#main').scrollTop = 0; }
}
function renderBanner() {
  const b = $('#banner'); b.innerHTML = '';
  if (!S.info) return;
  if (!S.info.win) b.append(el('div', { class: 'banner info' }, icon('info'), 'Modo de visualização: este sistema não é Windows, então as ações não fazem nada.'));
  else if (!S.info.admin) b.append(el('div', { class: 'banner' }, icon('triangle-alert'), 'O AfinaPC está sem permissão de administrador: a maioria dos ajustes não vai funcionar.', btn('Abrir como administrador', 'primary sm', () => api('sys:relaunchAdmin'), 'shield-check')));
  const u = S.update;
  if (u && u.version && u.status !== 'none') b.append(el('div', { class: 'banner info' }, icon('download'), updateText(u), updateBtn(u)));
  translateTree(b);
}
// Atualização: o app só avisa; baixar e instalar depende do clique.
function updateText(u) {
  return { idle: 'Ainda não verificado nesta sessão.', unsupported: 'Disponível só no app instalado.', checking: 'Verificando…', none: 'Você já tem a versão mais recente.',
    available: tf`A versão ${u.version} está disponível.`, downloading: tf`Baixando a atualização: ${u.percent}%`, installing: 'Instalando. O app fecha e abre de novo sozinho.',
    error: tf`Não foi possível concluir: ${u.error}` }[u.status];
}
function updateBtn(u) {
  if (u.status === 'unsupported') return null;
  const wait = ['checking', 'downloading', 'installing'].includes(u.status);
  if (u.version && u.portable) return btn('Abrir página de download', 'primary sm', () => api('shell:openUrl', u.page), 'external-link');
  const b = u.version && u.status !== 'none'
    ? btn(u.status === 'error' ? 'Tentar de novo' : 'Atualizar agora', 'primary sm', async () => { if (await confirmBox('Atualizar o AfinaPC', 'O app baixa a nova versão, fecha, instala e abre de novo. Seus ajustes e configurações continuam. O Windows pode pedir permissão de administrador.', 'Atualizar')) safe(() => api('update:install')); }, 'download')
    : btn('Verificar agora', 'sm', () => safe(() => api('update:check')), 'refresh-cw');
  b.disabled = wait; return b;
}
function drawUpdate(u) {
  S.update = u; renderBanner();
  const box = S.updateRow; if (box) { box.replaceChildren(el('div', { class: 'grow' }, el('b', {}, tf`Versão ${S.info ? S.info.version : ''}`), el('div', { class: 'small muted' }, updateText(u))), updateBtn(u) || ''); translateTree(box); }
}
// Conta as telas que usam o medidor: a que termina em segundo plano não o desliga para a que está aberta.
let meters = 0;
function startSampler() { meters++; api('sampler:start').catch(() => {}); S.cleanups.push(() => { if (!--meters) api('sampler:stop').catch(() => {}); }); }

const PAGES = {};

// ───────────── Painel ─────────────
// Saúde do PC: calculada só com dados reais. Cada item diz o que foi medido e leva à página que resolve.
const LEVELS = [[90, 'Excelente', 'var(--ok)'], [75, 'Muito bom', 'var(--ok)'], [50, 'Regular', 'var(--warn)'], [0, 'Precisa de atenção', 'var(--bad)']];
function health({ rec, freePct, ramPct, maintAt }) {
  const on = rec.filter(t => t.on).length, part = rec.length ? on / rec.length : 0;
  const recent = !!maintAt && Date.now() - new Date(maintAt) < 14 * 86400000;
  const items = [
    { ok: part >= .6, pts: 40 * part, label: part >= .6 ? 'Sistema otimizado' : 'Há ajustes pendentes', detail: tf`${on} de ${rec.length} recomendados`, page: 'windows' },
    { ok: ramPct < 85, pts: ramPct < 85 ? 20 : 10, label: ramPct < 85 ? 'Memória saudável' : 'Memória quase cheia', detail: tf`${nf0.format(ramPct)}% em uso`, page: 'memoria' },
    { ok: freePct === null || freePct >= 15, pts: freePct === null ? 20 : 20 * Math.min(1, freePct / 15), label: freePct === null ? 'Disco sem leitura' : freePct >= 15 ? 'Espaço em disco OK' : 'Pouco espaço em disco', detail: freePct === null ? '' : tf`${nf0.format(freePct)}% livre`, page: 'limpeza' },
    { ok: recent, pts: recent ? 20 : 0, label: recent ? 'Manutenção em dia' : 'Manutenção pendente', detail: maintAt ? ago(maintAt) : tr('nunca feita'), page: 'manut' },
  ];
  const score = Math.round(items.reduce((a, p) => a + p.pts, 0));
  const [, label, color] = LEVELS.find(([min]) => score >= min);
  return { items, score, label, color };
}
function drawHealth() {
  const h = S.health; if (!h) return;
  const p = $('.perf'); p.style.setProperty('--hc', h.color);
  $('#hbars').replaceChildren(...[9, 12, 11, 14, 13, 17, 15, 19, 18, 22].map((px, i) => el('i', { class: h.score >= i * 10 + 5 ? 'on' : '', style: { height: px + 'px' } })));
  $('#hlabel').textContent = tr(h.label);
}
function drawProfile() {
  const name = userName();
  $('#avatar').replaceChildren(name ? initials(name) : icon('user', 18));
  $('#pname').textContent = name || tr('Este PC'); $('#pmail').textContent = S.cfg.userEmail || (S.info && S.info.host) || '';
}
const userName = () => S.cfg.userName || (S.info && S.info.user) || '';
const rate = b => (b >= 1e6 ? nf1.format(b / 1e6) + ' MB/s' : nf1.format(b / 1e3) + ' KB/s');
const TIPS = [
  ['Mantenha o Windows e os drivers atualizados para ter melhor desempenho e mais segurança.', 'gpu'],
  ['Menos programas abrindo junto com o Windows deixam a inicialização mais rápida.', 'inicializacao'],
  ['Deixe pelo menos 15% do disco livre: o Windows usa esse espaço para memória virtual e atualizações.', 'limpeza'],
  ['Antes de jogar, use "Preparar e jogar": ele libera RAM e aplica os ajustes daquele jogo.', 'jogos'],
  ['Cada ajuste aplicado pelo AfinaPC fica registrado e pode ser desfeito na página Restauração.', 'restauracao'],
];
const goLink = (label, page) => el('button', { class: 'go', onclick: () => go(page) }, label, icon('arrow-right', 15));
const arrowBtn = (label, cls, onclick, ic) => { const b = btn(label, cls, onclick, ic); b.append(icon('arrow-right', 16)); return b; };

function metric(ic, label, color, page) {
  const v = el('div', { class: 'v' }, '—'), sub = el('div', { class: 'sub' }), fill = el('i', { style: { width: '0%' } }), wave = el('div', { class: 'wave' });
  const node = card({ class: 'card hover metric', style: { cursor: 'pointer' }, role: 'link', tabindex: '0', onclick: () => go(page), onkeydown: e => { if (e.key === 'Enter') go(page); } },
    el('div', { class: 'top' }, icon(ic, 26), el('span', {}, label)), v, sub, el('div', { class: 'bar' }, fill), wave);
  node.style.setProperty('--c', `var(${color})`);
  return {
    node,
    set(text, pct, ...subs) { v.className = 'v'; v.replaceChildren(text); fill.style.width = Math.max(0, Math.min(100, pct || 0)) + '%'; sub.replaceChildren(...subs); },
    na(text) { v.className = 'v na'; v.replaceChildren(text); fill.parentNode.style.display = 'none'; },
    draw(series, floor = 20) { const pts = series.filter(x => x !== null && x !== undefined); if (pts.length > 2) wave.replaceChildren(spark([pts], { h: 58, colors: [getComputedStyle(document.documentElement).getPropertyValue(color).trim()], max: Math.max(floor, Math.max(...pts) * 1.25), plain: true })); },
  };
}

function coverTile(g, cls, ...kids) {
  const t = el('div', { class: cls, style: { background: hashColor(g.name) } }, el('span', {}, initials(g.name)), ...kids);
  // A arte vem do cache da Steam ou da pasta do jogo; sem ela fica o gradiente com as iniciais.
  api('games:cover', g.id).then(c => {
    if (!c) return;
    if (c.wide) { t.classList.add('wide'); t.style.setProperty('--img', `url("${c.src}")`); } else t.style.background = `center / cover url("${c.src}")`;
    t.firstChild.remove();
  }).catch(() => {});
  return t;
}
function gamesCard(box, games) {
  if (!games.length) return box.replaceChildren(el('div', { class: 'loadline' }, icon('gamepad-2', 28), el('div', {}, 'Nenhum jogo encontrado.'), btn('Adicionar jogo', 'sm', () => go('jogos'), 'folder-open')));
  let pg = 0; const pages = Math.ceil(games.length / 4);
  const draw = () => box.replaceChildren(el('div', { class: 'covers' }, games.slice(pg * 4, pg * 4 + 4).map(g => {
    const b = el('button', { class: 'cover', 'aria-label': `${tr('Preparar e jogar')}: ${g.name}`, title: g.name }, coverTile(g, 'cv'), el('span', { class: 'cn' }, g.name), el('span', { class: 'pl' }, icon('play', 30)));
    b.onclick = async () => { b.disabled = true; await safe(() => api('games:play', g.id), tf`Abrindo ${g.name}…`); b.disabled = false; };
    return b;
  }), games.length < 4 ? el('button', { class: 'cover add', onclick: () => go('jogos') }, icon('folder-open', 20), 'Adicionar jogo') : null), pages > 1 ? el('div', { class: 'dots' }, Array.from({ length: pages }, (_, i) => el('button', { class: i === pg ? 'on' : '', 'aria-label': `${i + 1}/${pages}`, onclick: () => { pg = i; draw(); } }))) : '');
  draw();
}

PAGES.painel = async root => {
  const [ram, sum, mh] = await Promise.all([api('ram:info'), api('sys:summary'), api('maint:history').catch(() => [])]);
  const name = userName();

  const M = { ram: metric('memory-stick', 'Memória RAM', '--c-ram', 'memoria'), cpu: metric('cpu', 'Processador', '--c-cpu', 'meupc'), gpu: metric('fan', 'Placa de vídeo', '--c-gpu', 'gpu'), disk: metric('hard-drive', 'Armazenamento', '--c-disk', 'limpeza'), temp: metric('thermometer', 'Temperatura', '--c-temp', 'meupc'), net: metric('wifi', 'Rede', '--c-net', 'tvel') };
  const ramSub = (u, t) => `${nf1.format(u / 1073741824)} GB / ${nf1.format(t / 1073741824)} GB`;
  M.ram.set(nf0.format(100 * ram.used / ram.total) + '%', 100 * ram.used / ram.total, ramSub(ram.used, ram.total));
  const paint = s => {
    if (!s) return;
    M.ram.set(s.ram + '%', s.ram, ramSub(s.ramUsed, s.ramTotal));
    M.cpu.set(s.cpu + '%', s.cpu, s.mhz ? nf1.format(s.mhz / 1000) + ' GHz' : '');
    M.gpu.set(s.gpu + '%', s.gpu, s.gpuT ? s.gpuT + ' °C' : s.vram ? `VRAM ${nf1.format(s.vram / 1073741824)} GB` : '');
    const t = s.cpuT || s.gpuT;
    if (t) M.temp.set(t + ' °C', t, s.cpuT ? 'CPU' : 'GPU'); else M.temp.na('Sensor não disponível');
    if (s.down !== null && s.down !== undefined) M.net.set(rate(s.down + s.up), 0, el('span', {}, icon('arrow-down', 13), rate(s.down)), el('span', {}, icon('arrow-up', 13), rate(s.up)));
    const H = S.hist.slice(-60), col = k => H.map(x => x[k]);
    M.ram.draw(col('ram')); M.cpu.draw(col('cpu')); M.gpu.draw(col('gpu')); M.disk.draw(col('disk')); M.temp.draw(col('temp'), 60); M.net.draw(col('net'), 1000);
  };
  M.net.node.querySelector('.bar').style.display = 'none';
  M.disk.node.dataset.tip = 'Curva: atividade do disco';

  const check = (ok, label, detail, page) => el('button', { class: 'chk', onclick: () => go(page) }, el('span', { class: 'tick' + (ok ? '' : ' no') }, icon(ok ? 'check' : 'triangle-alert', 12)), el('span', {}, label, detail ? el('small', {}, detail) : null));
  // Ler os ajustes e o hardware demora: a tela abre na hora, mostra a última leitura desta sessão e se atualiza sozinha.
  const mid = el('div', { class: 'mid' }, ring(0, el('span', { class: 'spin' }), 'Analisando…', 176), el('div', { class: 'checks' }, Array.from({ length: 4 }, () => el('div', { class: 'sk', style: { height: '34px' } }))));
  const greet = el('p', {}, 'Analisando…'), active = el('p', {}, 'Analisando…');
  let shown = '';
  const analyse = ([all, hw]) => {
    if (S.page !== 'painel') return;
    const vols = [].concat(hw.vols || []), vol = vols.find(v => /^C:/i.test(v.id)) || vols[0];
    const freePct = vol && vol.size ? 100 * vol.free / vol.size : null;
    if (vol) M.disk.set(nf0.format(100 - freePct) + '%', 100 - freePct, `${fmtB(vol.size - vol.free)} / ${fmtB(vol.size)}`); else M.disk.na('Sem leitura');
    const h = S.health = health({ rec: all.filter(t => t.basic && !t.unavailable), freePct, ramPct: 100 * ram.used / ram.total, maintAt: mh[0] && mh[0].at });
    drawHealth();
    active.textContent = tf`${all.filter(t => t.on).length} de ${all.length} ajustes ativos`;
    if (shown === JSON.stringify(h)) return;
    const good = h.score >= 75, gauge = ring(h.score, el('b', {}, String(h.score), el('small', {}, '%')), el('span', { class: 'lvl' }, icon(good ? 'circle-check' : 'circle-alert', 15), h.label), 176, !shown);
    shown = JSON.stringify(h);
    gauge.style.setProperty('--hc', h.color);
    mid.replaceChildren(gauge, el('div', { class: 'checks' }, h.items.map(i => check(i.ok, i.label, i.detail, i.page))));
    greet.textContent = tr(good ? 'Seu PC está pronto para alcançar o máximo desempenho.' : 'Alguns pontos pedem atenção. A otimização completa resolve a maior parte.');
    translateTree(mid);
  };
  const online = el('span'), dot = el('span', { class: 'dot' });
  const drawOnline = () => { dot.className = 'dot' + (navigator.onLine ? '' : ' off'); online.textContent = tr(navigator.onLine ? 'PC online' : 'Sem internet'); };
  const when = el('span');
  const drawWhen = () => { when.textContent = S.seen ? tf`Última análise: ${ago(S.seen.at)}` : tr('Analisando…'); };
  drawOnline(); drawWhen();
  addEventListener('online', drawOnline); addEventListener('offline', drawOnline);
  const clock = setInterval(drawWhen, 30000);
  S.cleanups.push(() => { removeEventListener('online', drawOnline); removeEventListener('offline', drawOnline); clearInterval(clock); });

  const quick = (page, l, ic, c) => { const b = el('button', { onclick: () => go(page) }, icon(ic, 25), el('span', {}, l), icon('chevron-right', 15)); b.style.setProperty('--qc', c); return b; };
  const games = el('div');
  const tip = TIPS[Math.floor(Date.now() / 86400000) % TIPS.length];
  const done = (at2, label, page) => check(!!at2, label, at2 ? ago(at2) : tr('ainda não foi feita'), page);

  root.append(
    el('div', { class: 'welcome' }, el('span', { class: 'hand', 'aria-hidden': 'true' }, '👋'),
      el('div', { style: { flex: 1, minWidth: 0 } }, el('h1', {}, name ? tf`Olá, ${name}!` : 'Olá!'), greet),
      el('div', { class: 'pill' }, dot, el('b', {}, online), el('i', { class: 'sep' }), when),
      el('button', { class: 'icon-btn', style: { borderRadius: '50%' }, 'aria-label': 'Configurações', onclick: () => go('config') }, icon('settings', 18))),
    el('div', { class: 'dash' },
      card({ class: 'card g-score' }, cardTitle('zap', 'Desempenho geral'), mid, arrowBtn('Otimizar agora', 'primary huge cta', () => go('boost'), 'rocket')),
      el('div', { class: 'g-metrics' }, M.ram.node, M.cpu.node, M.gpu.node, M.disk.node, M.temp.node, M.net.node),
      card({ class: 'card g-quick' }, cardTitle('rocket', 'Ações rápidas', goLink('Ver todas', 'ferramentas')), el('div', { class: 'quick' },
        quick('limpeza', 'Limpeza de arquivos', 'trash-2', 'var(--accent2)'), quick('inicializacao', 'Inicialização rápida', 'power', 'var(--info)'), quick('defia', 'Privacidade e segurança', 'shield-check', 'var(--ok)'), quick('manut', 'Reparos avançados', 'wrench', 'var(--accent2)'))),
      card({ class: 'card g-games' }, cardTitle('gamepad-2', 'Jogos instalados', goLink('Ver todos', 'jogos')), games),
      card({ class: 'card g-tip' }, cardTitle('lightbulb', 'Dica do AfinaPC'), el('div', { class: 'tip' }, el('div', { class: 'art', html: ART.chip }), el('p', {}, tip[0])), arrowBtn('Saiba mais', 'primary pill-btn sm', () => go(tip[1]))),
      card({ class: 'card g-hist' }, el('div', { class: 'art', html: ART.tower }),
        el('div', { class: 'ttl' }, el('h2', {}, 'Histórico do seu PC'), active),
        el('div', { class: 'items' }, done(sum.lastBoost, 'Otimização completa', 'boost'), done(sum.lastClean, 'Limpeza de arquivos', 'limpeza'), done(mh[0] && mh[0].at, 'Manutenção do Windows', 'manut')),
        arrowBtn('Ver histórico', 'primary huge', () => go('restauracao'), 'history'))));
  live('games:list', games, l => gamesCard(games, l), []);
  if (S.seen) analyse(S.seen.data);
  readAll().then(data => { analyse(data); drawWhen(); })
    .catch(e => { if (!S.seen && S.page === 'painel') greet.textContent = active.textContent = when.textContent = tr('Não foi possível analisar.'); toast(errMsg(e), 'bad'); });
  paint(S.lastSample); startSampler();
  S.cleanups.push(onEvt('sampler:data', paint));
};

// ───────────── Manutenção ─────────────
PAGES.manut = async root => {
  const [jobs, hist] = await Promise.all([api('maint:jobs'), api('maint:history').catch(() => [])]);
  const log = logBox('__none');
  let running = null;
  const cancelBtn = btn('Cancelar', 'danger sm', () => api('maint:cancel'), 'x'); cancelBtn.style.display = 'none';
  const status = el('div', { class: 'muted' }, 'Nenhuma tarefa em andamento.');
  const stepsBox = el('div', { class: 'steps' });
  const histBox = el('div', { class: 'rows' });
  const JOBICON = { sfc: 'scan-line', dism_check: 'search', dism_scan: 'search', dism_restore: 'refresh-cw', chkdsk: 'hard-drive', dns: 'network', iprenew: 'route', netreset: 'wifi', audio: 'speaker', explorer: 'folder-open', icons: 'layout-grid', spooler: 'list-checks', wureset: 'download', trim: 'zap', video: 'monitor-x', bluetooth: 'cable', store: 'app-window', devices: 'search' };
  function renderHist(h) {
    histBox.replaceChildren(...(h.length ? h.slice(0, 12).map(x => {
      const dur = x.end ? Math.max(1, Math.round((new Date(x.end) - new Date(x.at)) / 1000)) : null;
      const d = el('details', { class: 'more' }, el('summary', {}, icon('chevron-right', 14), 'Ver etapas'), el('div', { class: 'small', style: { marginTop: '6px' } }, (x.steps || []).map(s => el('div', {}, (s.code === 0 ? '✓ ' : '⚠ ') + s.label + (s.code ? tf` (código ${s.code})` : '')))));
      return el('div', { class: 'row hl' }, el('span', { class: 'dot ' + (x.ok ? '' : 'warn') }), el('div', { class: 'grow' }, el('b', {}, x.name), el('div', { class: 'sub' }, `${fmtDate(x.at)}${dur ? ' · ' + (dur > 90 ? Math.round(dur / 60) + ' min' : dur + ' s') : ''}`), d), el('span', { class: 'tag ' + (x.ok ? 'ok' : 'bad') }, x.ok ? 'Concluído' : 'Com avisos'));
    }) : [empty('history', 'Nenhuma verificação feita ainda.')]));
  }
  async function runJob(id, name, b) {
    if (running) return toast('Já há uma tarefa em andamento.', 'warn');
    running = id; log.clear(); stepsBox.replaceChildren(); status.replaceChildren(el('span', { class: 'spin' }), ' Executando: ' + name); cancelBtn.style.display = '';
    const offLog = onEvt('job:log', m => { if (m.job === id) { log.style.display = 'block'; log.textContent += String(m.text).replace(/\u0000/g, '').replace(/\r(?!\n)/g, '\n').replace(/\n{3,}/g, '\n\n'); log.scrollTop = log.scrollHeight; } });
    const rows = {};
    const offStep = onEvt('job:step', m => {
      if (m.job !== id) return;
      if (!rows[m.index]) { rows[m.index] = el('div', { class: 'stp' }); stepsBox.append(rows[m.index]); }
      const ic = m.state === 'run' ? el('span', { class: 'spin' }) : icon(m.state === 'done' ? 'check' : 'triangle-alert', 18);
      rows[m.index].className = 'stp ' + m.state;
      rows[m.index].replaceChildren(el('div', { class: 'si' }, ic), el('div', {}, el('b', {}, m.label), el('div', { class: 'sd' }, tf`Etapa ${m.index + 1} de ${m.total} · ${tr(m.state === 'run' ? 'em andamento' : m.state === 'done' ? 'concluída' : 'terminou com aviso')}`)));
    });
    S.cleanups.push(offLog, offStep);
    const r = await busy(b, () => safe(() => api('maint:run', id)));
    offLog(); offStep(); running = null; cancelBtn.style.display = 'none';
    status.replaceChildren(icon(r && r.ok ? 'circle-check' : 'circle-alert', 16), ' ' + (r && r.ok ? 'Concluído: ' : 'Terminou com avisos: ') + name);
    if (r && r.reboot) status.append(el('div', { class: 'banner', style: { marginTop: '10px' } }, icon('triangle-alert'), 'Reinicie o PC para o Windows terminar de corrigir o disco. Pode demorar: não desligue durante o reparo.'));
    toast((r && r.ok ? 'Concluído: ' : 'Terminou com avisos: ') + name, r && r.ok ? '' : 'warn');
    renderHist(await api('maint:history').catch(() => []));
  }
  const weeklyBtn = btn('Fazer revisão semanal', 'primary', null, 'calendar-check');
  weeklyBtn.onclick = () => runJob('weekly', 'Revisão semanal', weeklyBtn);
  root.append(
    head('wrench', 'Manutenção', 'Diagnóstico e reparo do Windows com as ferramentas oficiais da Microsoft (SFC, DISM, CHKDSK, netsh). Cada etapa e o resultado aparecem aqui.', btn('Fazer check-up', '', () => go('checkup'), 'heart-pulse'), weeklyBtn),
    el('div', { class: 'grid two' },
      card({}, cardTitle('calendar-check', 'Revisão semanal'), el('p', { class: 'muted' }, 'Ponto de restauração → SFC → DISM → CHKDSK → DNS → TRIM → temporários. Leva de 10 a 30 minutos e dá para usar o PC enquanto roda. Se o disco precisar de reparo fora do Windows, ele fica para a próxima vez que o PC ligar.'),
        el('div', { class: 'small dim' }, hist[0] ? tf`Última: ${fmtDate(hist[0].at)} (${ago(hist[0].at)})` : 'Ainda não foi feita.')),
      card({}, cardTitle('activity', 'Andamento', cancelBtn), status, stepsBox, el('details', { class: 'more' }, el('summary', {}, icon('chevron-right', 14), 'Saída completa dos comandos'), log))),
    sectionTitle('Reparos individuais'),
    el('div', { class: 'grid' }, jobs.map(j => {
      const b = btn('Executar', 'sm', null, 'play'); b.onclick = async () => { if (!j.confirm || await confirmBox(j.name, j.confirm, 'Executar')) runJob(j.id, j.name, b); };
      return card({ class: 'card hover tcard' }, el('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, el('div', { class: 'sico', style: { width: '38px', height: '38px', borderRadius: '11px', display: 'grid', placeItems: 'center', color: 'var(--accent2)', background: 'color-mix(in srgb, var(--accent) 12%, var(--panel2))' } }, icon(JOBICON[j.id] || 'wrench', 19)),
        el('div', { class: 'tags' }, j.slow ? el('span', { class: 'tag' }, icon('clock', 11), 'Demorado') : null, j.reboot ? el('span', { class: 'tag reboot' }, 'Reinicia') : null)),
      el('h4', {}, j.name), el('div', { class: 'desc' }, j.desc), el('div', { class: 'foot' }, el('span', { class: 'st' }), b));
    })),
    sectionTitle('Histórico de verificações'), card({ style: { padding: 0 } }, histBox));
  renderHist(hist);
};

// ───────────── Memória ─────────────
PAGES.memoria = async root => {
  const ringBox = el('div'), legend = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '200px' } }), chart = el('div', { style: { flex: 1, minWidth: '260px' } });
  const list = el('div', { class: 'rows' });
  const series = S.hist.slice(-120).map(h => h.ram);
  function paint(r) {
    const p = 100 * r.used / r.total;
    ringBox.replaceChildren(ring(p, nf0.format(p) + '%', 'Em uso', 170));
    const li = (color, k, v) => el('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, el('span', { style: { width: '10px', height: '10px', borderRadius: '50%', background: color } }), el('span', { class: 'muted', style: { flex: 1 } }, k), el('b', {}, v));
    legend.replaceChildren(li('var(--accent)', 'Em uso', fmtB(r.used)), li('var(--line2)', 'Disponível', fmtB(r.free)), li('var(--accent2)', 'Total', fmtB(r.total)));
    series.push(p); if (series.length > 120) series.shift();
    chart.replaceChildren(el('div', { class: 'small muted', style: { marginBottom: '6px' } }, 'Uso de RAM nesta sessão'), series.length > 1 ? spark([series], { h: 130 }) : empty('activity', 'Coletando…'));
  }
  const closeBtn = name => {
    const b = el('button', { class: 'btn ghost sm', 'data-tip': 'Fechar programa', 'aria-label': 'Fechar programa: ' + name }, icon('x', 15));
    b.onclick = async () => {
      if (!(await confirmBox(tf`Fechar ${name}?`, 'O AfinaPC pede para o programa fechar, como clicar no X. Se houver algo sem salvar, ele pode perguntar antes.', 'Fechar programa'))) return;
      b.disabled = true;
      const r = await safe(() => api('ram:close', name));
      if (r === 'closed') toast(tf`${name} foi fechado.`);
      if (r === 'background') toast(tf`${name} fechou a janela, mas continua em segundo plano.`, 'warn');
      if (r === 'open') toast(tf`${name} continua aberto. Veja se ele está pedindo para salvar algo.`, 'warn');
      await refreshProcs();
    };
    return b;
  };
  const refreshProcs = async () => drawProcs(await read('ram:procs'));
  function drawProcs(procs) {
    const max = Math.max(1, ...procs.map(p => p.ws));
    list.replaceChildren(el('div', { class: 'row th' }, el('span', { class: 'grow' }, 'Programa'), el('span', { style: { width: '30%' } }, ''), el('span', { style: { width: '80px', textAlign: 'right' } }, 'Processos'), el('span', { style: { width: '100px', textAlign: 'right' } }, 'Memória'), el('span', { style: { width: '34px' } })),
      ...procs.map(p => el('div', { class: 'row hl' }, el('span', { class: 'logo', style: { background: hashColor(p.name), width: '28px', height: '28px', fontSize: '11px' } }, initials(p.name)), el('b', { class: 'grow' }, p.name), el('div', { class: 'bar', style: { width: '30%' } }, el('i', { style: { width: (100 * p.ws / max) + '%' } })), el('span', { class: 'muted', style: { width: '80px', textAlign: 'right' } }, p.count), el('b', { style: { width: '100px', textAlign: 'right' } }, fmtB(p.ws)), el('span', { style: { width: '34px' } }, p.can ? closeBtn(p.name) : null))));
    if (!procs.length) list.replaceChildren(empty('memory-stick', 'Lista disponível só no Windows.'));
  }
  const freeBtn = btn('Otimizar memória', 'primary', null, 'zap');
  freeBtn.onclick = () => busy(freeBtn, async () => { const r = await safe(() => api('ram:free')); if (r) toast(tf`Memória livre: ${fmtB(r.before)} → ${fmtB(r.after)}`); paint(await api('ram:info')); await refreshProcs(); });
  root.append(head('memory-stick', 'Memória', 'Uso da RAM agora, histórico da sessão e os programas que mais consomem. "Otimizar memória" esvazia a memória de trabalho dos processos sem fechar nada.', btn('Atualizar', '', () => { drop('ram:procs'); go('memoria'); }, 'refresh-cw'), freeBtn),
    card({ style: { display: 'flex', gap: '28px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px' } }, ringBox, legend, chart),
    card({ style: { marginBottom: '14px' } }, el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Otimizar sozinha acima de 85%'), el('div', { class: 'small muted' }, 'Confere o uso a cada 5 segundos e age no máximo uma vez a cada 10 minutos. O programa em primeiro plano, como o jogo, fica de fora. Precisa do AfinaPC aberto, mesmo que na bandeja.')),
      sw(S.cfg.ramAuto, async b => { const c = await safe(() => api('cfg:set', { ramAuto: !S.cfg.ramAuto })); if (!c) return; S.cfg = c; b.classList.toggle('on', c.ramAuto); b.setAttribute('aria-checked', String(c.ramAuto)); b.dataset.tip = tr(c.ramAuto ? 'Desligar' : 'Ligar'); }))),
    sectionTitle('Processos que mais consomem memória'), card({ style: { padding: 0 } }, list),
    el('p', { class: 'small dim' }, 'Liberar a memória de trabalho é seguro: o Windows devolve as páginas aos programas conforme eles precisarem.'));
  const t = setInterval(async () => paint(await api('ram:info')), 2000);
  S.cleanups.push(() => clearInterval(t));
  live('ram:procs', list, drawProcs);
  paint(await api('ram:info'));
};

// ───────────── Meu PC ─────────────
PAGES.meupc = async root => {
  const sec = (ic, title, rows) => card({ class: 'card hover' }, cardTitle(ic, title), el('dl', { class: 'kv' }, rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v === undefined || v === null || v === '' ? '—' : String(v))])));
  const now = el('div', { class: 'live' }), hist = el('div', { class: 'grow' }), parts = el('div', { class: 'grid two' });
  const key = (c, l) => el('span', {}, el('i', { style: { background: c } }), l);
  const paint = s => {
    if (!s) return;
    const g = (l, pct, small) => el('div', {}, ring(pct || 0, nf0.format(pct || 0) + '%', small || l, 128), el('b', {}, l));
    now.replaceChildren(g('CPU', s.cpu, s.cpuT ? s.cpuT + ' °C' : s.mhz ? nf1.format(s.mhz / 1000) + ' GHz' : ''), g('GPU', s.gpu, s.gpuT ? s.gpuT + ' °C' : s.vram ? nf1.format(s.vram / 1073741824) + ' GB' : ''), g('RAM', s.ram, nf1.format(s.ramUsed / 1073741824) + ' GB'));
    const H = S.hist.slice(-120);
    hist.replaceChildren(H.length > 2 ? spark([H.map(x => x.cpu), H.map(x => x.gpu), H.map(x => x.ram)], { h: 130, colors: ['--c-cpu', '--c-gpu', '--c-ram'].map(c => getComputedStyle(document.documentElement).getPropertyValue(c).trim()) }) : el('div', { class: 'loadline' }, el('span', { class: 'spin' }), 'Coletando dados do monitor de desempenho…'));
  };
  now.append(el('div', { class: 'loadline' }, el('span', { class: 'spin' }), 'Lendo os sensores…'));
  root.append(head('monitor', 'Meu PC', 'Ficha do hardware lida do próprio Windows.', btn('Atualizar', '', e => busy(e.currentTarget, async () => { drop('sys:hw'); const r = await safe(() => read('sys:hw', true)); if (r) S.hw = Promise.resolve(r); refresh('meupc'); }), 'refresh-cw')),
    card({ style: { marginBottom: '14px' } }, cardTitle('activity', 'Uso em tempo real', el('div', { class: 'legend' }, key('var(--c-cpu)', 'CPU'), key('var(--c-gpu)', 'GPU'), key('var(--c-ram)', 'RAM'))), el('div', { class: 'livebox' }, now, hist)),
    parts);
  live('sys:hw', parts, hw => {
    const mem = [].concat(hw.mem || []), gpus = [].concat(hw.gpus || []), disks = [].concat(hw.disks || []), vols = [].concat(hw.vols || []);
    return [
      sec('cpu', 'Processador', [['Modelo', hw.cpu && hw.cpu.name], ['Núcleos', hw.cpu && hw.cpu.cores], ['Threads', hw.cpu && hw.cpu.threads], ['Clock máximo', hw.cpu && hw.cpu.mhz ? hw.cpu.mhz + ' MHz' : '']]),
      sec('circuit-board', 'Placa de vídeo', gpus.length ? gpus.flatMap((g, i) => [[gpus.length > 1 ? tf`Placa ${i + 1}` : 'Modelo', g.name], ['Driver', g.driver], ['Tela', g.w ? `${g.w}×${g.h} @ ${g.hz} Hz` : '']]) : [['Modelo', '']]),
      sec('memory-stick', 'Memória RAM', [['Total', fmtB(mem.reduce((a, m) => a + (Number(m.cap) || 0), 0))], ['Pentes', mem.length], ...mem.map(m => [m.slot || 'Pente', `${fmtB(m.cap)} · ${m.speed || '?'} MHz · ${m.man || ''} ${m.part || ''}`])]),
      sec('layout-grid', 'Placa-mãe e BIOS', [['Placa-mãe', hw.board ? `${hw.board.man || ''} ${hw.board.product || ''}` : ''], ['BIOS', hw.bios ? hw.bios.ver : ''], ['Bateria', hw.battery ? 'Sim (notebook)' : 'Não']]),
      card({ class: 'card hover' }, cardTitle('hard-drive', 'Armazenamento'), disks.map(d => el('div', { class: 'small', style: { marginBottom: '6px' } }, el('b', {}, d.model), el('span', { class: 'muted' }, ` · ${fmtB(d.size)} · ${d.iface || ''}`))),
        vols.map(v => el('div', { style: { marginTop: '10px' } }, el('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '13px' } }, el('b', {}, 'Unidade ' + v.id), el('span', { class: 'muted' }, tf`${fmtB(v.free)} livres de ${fmtB(v.size)}`)), el('div', { class: 'bar', style: { marginTop: '6px' } }, el('i', { style: { width: (100 * (1 - v.free / v.size)) + '%' } }))))),
      sec('app-window', 'Sistema operacional', [['Windows', hw.os], ['Build', hw.build], ['Arquitetura', hw.arch]]),
    ];
  });
  paint(S.lastSample); startSampler();
  S.cleanups.push(onEvt('sampler:data', paint));
};

// ───────────── Otimização completa ─────────────
PAGES.boost = async root => {
  const opts = { restore: true, tweaks: true, clean: true, ram: true };
  const log = logBox('boost');
  const OPTS = [['restore', 'Criar ponto de restauração antes', 'Rede de segurança do próprio Windows (respeita a opção em Configurações).', 'shield-check'], ['tweaks', 'Aplicar ajustes essenciais e recomendados', 'Debloat, Windows, Mouse, Teclado e GPU. Em notebook, os que gastam bateria ficam de fora.', 'sliders-horizontal'], ['clean', 'Limpar arquivos temporários', 'Temporários, cache do Windows Update, relatórios de erro e miniaturas.', 'trash-2'], ['ram', 'Liberar RAM', 'Esvazia a memória de trabalho dos processos.', 'memory-stick']];
  const STEPS = { restore: ['Ponto de restauração', 'shield-check'], tweaks: ['Ajustes do sistema', 'sliders-horizontal'], clean: ['Limpeza', 'trash-2'], ram: ['Memória', 'memory-stick'] };
  const optBox = el('div', { class: 'grid two' });
  const drawOpts = () => optBox.replaceChildren(...OPTS.map(([k, l, d, ic]) => el('label', { class: 'opt' + (opts[k] ? ' on' : '') }, el('input', { type: 'checkbox', class: 'cb', checked: opts[k], onchange: e => { opts[k] = e.target.checked; drawOpts(); } }), icon(ic, 20), el('div', {}, el('b', {}, l), el('span', { class: 'sub' }, d)))));
  drawOpts();
  const stepsBox = el('div', { class: 'steps' }); const rows = {};
  function stepRow(k, state, detail) {
    if (!rows[k]) { rows[k] = el('div', { class: 'stp' }); stepsBox.append(rows[k]); }
    const ic = state === 'run' ? el('span', { class: 'spin' }) : icon(state === 'done' ? 'check' : state === 'fail' ? 'triangle-alert' : state === 'skip' ? 'x' : STEPS[k][1], 18);
    rows[k].className = 'stp ' + state;
    rows[k].replaceChildren(el('div', { class: 'si' }, ic), el('div', { style: { flex: 1 } }, el('b', {}, STEPS[k][0]), el('div', { class: 'sd' }, detail || { run: 'Em andamento…', done: 'Concluído', fail: 'Concluído com avisos', skip: 'Pulado', wait: 'Aguardando' }[state])));
  }
  const reset = () => { stepsBox.replaceChildren(); for (const k in rows) delete rows[k]; Object.keys(STEPS).forEach(k => stepRow(k, 'wait')); };
  reset();
  S.cleanups.push(onEvt('job:step', m => { if (m.job === 'boost' && STEPS[m.step]) stepRow(m.step, m.state, m.detail); }));
  const report = el('div');
  const go1 = btn('Iniciar otimização', 'primary huge', null, 'rocket');
  go1.onclick = async () => {
    if (!(await confirmBox('Iniciar a otimização completa?', 'Os itens marcados serão aplicados agora. Tudo fica registrado e pode ser desfeito em Restauração.', 'Iniciar'))) return;
    reset(); log.clear(); report.replaceChildren();
    await busy(go1, async () => {
      const r = await safe(() => api('boost:run', opts), null, report); if (!r) return;
      const ok = r.results.filter(x => x.ok), bad = r.results.filter(x => !x.ok);
      report.replaceChildren(card({ style: { marginTop: '14px' } }, cardTitle('list-checks', 'Relatório final', el('span', { class: 'dim small' }, fmtDate(r.at))),
        el('div', { class: 'tiles', style: { margin: '6px 0 12px' } },
          el('div', { class: 'tile' }, el('div', { class: 'k' }, icon('circle-check', 14), 'Ajustes aplicados'), el('div', { class: 'v' }, ok.length)),
          el('div', { class: 'tile' }, el('div', { class: 'k' }, icon('circle-alert', 14), 'Com problema'), el('div', { class: 'v' }, bad.length)),
          el('div', { class: 'tile' }, el('div', { class: 'k' }, icon('trash-2', 14), 'Espaço liberado'), el('div', { class: 'v' }, fmtB(r.freed))),
          r.ram ? el('div', { class: 'tile' }, el('div', { class: 'k' }, icon('memory-stick', 14), 'RAM livre agora'), el('div', { class: 'v' }, fmtB(r.ram.after))) : null),
        bad.length ? el('div', { class: 'small', style: { color: 'var(--warn)', marginBottom: '8px' } }, bad.map(b => el('div', {}, `⚠ ${b.name}: ${b.error}`))) : null,
        ok.length ? el('details', { class: 'more' }, el('summary', {}, icon('chevron-right', 14), tf`Ver os ${ok.length} ajustes aplicados`), el('div', { class: 'small muted', style: { marginTop: '6px', columns: '2 260px' } }, ok.map(o => el('div', {}, '✓ ' + o.name)))) : null,
        r.needsReboot ? el('div', { class: 'banner info', style: { marginTop: '12px', marginBottom: 0 } }, icon('info'), 'Alguns ajustes só valem depois de reiniciar o computador.') : null,
        el('div', { style: { display: 'flex', gap: '10px', marginTop: '12px' } }, btn('Desfazer em Restauração', '', () => go('restauracao'), 'rotate-ccw'))));
      summarize(r.results);
    });
  };
  root.append(head('rocket', 'Otimização completa', 'Aplica de uma vez os ajustes essenciais e recomendados de todas as páginas, limpa o lixo e libera RAM. Os opcionais ficam de fora.'),
    sectionTitle('O que será feito'), optBox,
    el('div', { class: 'grid two', style: { marginTop: '14px' } },
      card({}, cardTitle('list-checks', 'Progresso'), stepsBox, el('details', { class: 'more' }, el('summary', {}, icon('chevron-right', 14), 'Registro detalhado'), log)),
      card({ style: { display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-start', gap: '12px' } }, el('div', { html: ART.rocket, style: { width: '100%', maxWidth: '320px', height: '150px' } }), go1, el('span', { class: 'muted small' }, 'Tudo fica registrado em Restauração, com botão Desfazer.'))),
    report);
};

// ───────────── Overlay ─────────────
// Campo que vira um atalho: clique e aperte a tecla.
function keyInput(value, onSet) {
  const inp = el('input', { class: 'input', readonly: true, value, style: { width: '160px', textAlign: 'center', cursor: 'pointer' }, 'data-tip': 'Clique e aperte a tecla', 'aria-label': 'Clique e aperte a tecla' });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Tab') return;
    e.preventDefault();
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    let k = e.key;
    if (k === ' ') k = 'Space'; else if (k.startsWith('Arrow')) k = k.slice(5); else if (k.length === 1) k = k.toUpperCase(); else if (k === 'Escape') return inp.blur();
    const acc = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', k].filter(Boolean).join('+');
    inp.value = acc; onSet(acc); inp.blur();
  });
  return inp;
}
const OVERLAY_POS = [['tl', 'Canto superior esquerdo'], ['tr', 'Canto superior direito'], ['bl', 'Canto inferior esquerdo'], ['br', 'Canto inferior direito'], ['xy', 'Onde eu arrastei']];
const OVERLAY_ITEMS = [['game', 'Nome do jogo', 'Jogo'], ['fps', 'FPS', 'Jogo'], ['frametime', 'Tempo de quadro', 'Jogo'], ['low', '1% low', 'Jogo'], ['cpu', 'Uso da CPU', 'CPU'], ['cpuT', 'Temperatura da CPU', 'CPU'], ['cpuMhz', 'Frequência da CPU', 'CPU'], ['gpu', 'Uso da GPU', 'GPU'], ['gpuT', 'Temperatura da GPU', 'GPU'], ['gpuW', 'Consumo da GPU (W)', 'GPU'], ['vram', 'VRAM em uso', 'GPU'], ['ram', 'Uso da RAM', 'Memória']];
PAGES.overlay = async root => {
  let cfg = (await api('cfg:get')).overlay;
  const cpuSt = await api('cputemp:status').catch(() => ({ driver: false }));
  const save = async patch => { const c = await api('cfg:set', { overlay: patch }); cfg = c.overlay; S.cfg = c; paint(); };
  const preview = el('div', { style: { background: 'rgba(8,8,23,.9)', borderRadius: '12px', padding: '12px 16px', border: '1px solid rgba(160,32,240,.45)', fontFamily: 'var(--mono)', minWidth: '200px', color: '#fff' } });
  let last = S.lastSample || {};
  const M = OVERLAY_ITEMS;
  const showSw = sw(cfg.enabled, () => save({ enabled: !cfg.enabled }));
  function paint() {
    const f = last.fps || {}; const v = (x, s = '') => (x === null || x === undefined ? '—' : x + s);
    const vals = { game: last.fg || '—', fps: v(f.fps), frametime: f.ms !== undefined ? f.ms + ' ms' : '—', low: v(f.low), cpu: v(last.cpu, '%'), cpuT: v(last.cpuT, '°C'), cpuMhz: v(last.mhz), gpu: v(last.gpu, '%'), gpuT: v(last.gpuT, '°C'), gpuW: v(last.gpuW, ' W'), vram: last.vram ? nf1.format(last.vram / 1073741824) + ' GB' : '—', ram: v(last.ram, '%') };
    preview.replaceChildren(...M.filter(([k]) => cfg.metrics[k]).map(([k, l]) => el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '22px', fontSize: '12.5px', lineHeight: '1.7' } }, el('span', { style: { color: '#c58bff', fontWeight: 700 } }, tr(l).toUpperCase().slice(0, 18)), el('b', {}, vals[k]))));
    showSw.className = 'sw' + (cfg.enabled ? ' on' : ''); showSw.setAttribute('aria-checked', String(!!cfg.enabled));
  }
  const keyIn = keyInput(cfg.key, acc => { save({ key: acc }); toast('Atalho do overlay: ' + acc); });
  const sel = (val, opts, onch) => el('select', { class: 'select', onchange: e => onch(e.target.value) }, opts.map(([v, l]) => el('option', { value: v, selected: v === val }, l)));
  const range = (label, val, min, max, onch) => el('input', { type: 'range', 'aria-label': label, min, max, value: val, style: { width: '220px' }, onchange: e => onch(Number(e.target.value)) });
  const posSel = el('select', { class: 'select', onchange: e => save({ pos: e.target.value }) });
  const drawPos = () => { posSel.replaceChildren(...OVERLAY_POS.filter(([v]) => v !== 'xy' || cfg.xy).map(([v, l]) => el('option', { value: v, selected: v === cfg.pos }, l))); translateTree(posSel); };
  let dragging = false;
  const dragBtn = btn('Arrastar na tela', '', async () => {
    dragging = !dragging;
    const o = await safe(() => api('overlay:drag', dragging)); if (!o) { dragging = false; return; }
    cfg = o; drawPos(); paint();
    dragBtn.textContent = tr(dragging ? 'Concluir' : 'Arrastar na tela'); dragBtn.classList.toggle('primary', dragging);
    toast(dragging ? 'Arraste o overlay com o mouse e clique em Concluir.' : 'Posição salva.');
  });
  S.cleanups.push(() => { if (dragging) api('overlay:drag', false).catch(() => {}); });
  drawPos();
  const cpuBtn = btn('Instalar leitura da CPU (PawnIO)', 'sm', null, 'download');
  cpuBtn.onclick = async () => {
    if (!(await confirmBox('Instalar o PawnIO', 'É um driver gratuito, assinado pela Microsoft, que deixa o AfinaPC ler a temperatura direto do processador. Ele fica instalado no Windows e pode ser removido em Configurações > Aplicativos.', 'Instalar'))) return;
    const r = await busy(cpuBtn, () => safe(() => api('cputemp:install')));
    if (r) toast(r.driver ? 'PawnIO instalado. A temperatura da CPU aparece em alguns segundos.' : 'Não foi possível instalar o PawnIO pelo winget.', r.driver ? '' : 'warn');
    refresh('overlay');
  };
  root.append(head('gauge', 'Overlay de jogo', 'Números do PC por cima do jogo. Funciona com jogos em janela sem bordas (tela cheia exclusiva pode esconder o overlay).'),
    el('div', { class: 'grid two' },
      card({}, cardTitle('monitor-check', 'Prévia com os números reais deste PC'), el('div', { style: { display: 'flex', justifyContent: 'center', padding: '10px 0' } }, preview),
        el('div', { class: 'small muted' }, 'FPS: a medição liga quando um jogo está em primeiro plano. Alguns anti-cheats, como o da EA, bloqueiam a medição completa: nesses jogos, placas AMD mostram só FPS e tempo médio de quadro; nas outras aparece "bloqueado".'),
        el('div', { class: 'small muted', style: { marginTop: '12px' } }, cpuSt.driver ? 'Temperatura da CPU: PawnIO encontrado, a leitura é direta no processador.' : 'Temperatura da CPU: muitas placas-mãe não informam. O driver PawnIO (gratuito) lê direto do processador.'), cpuSt.driver ? null : el('div', { style: { marginTop: '8px' } }, cpuBtn),
        el('div', { class: 'small dim', style: { marginTop: '8px' } }, 'Temperatura da GPU: informada pelo driver da placa de vídeo. Consumo em watts: só em placas NVIDIA.')),
      card({}, cardTitle('sliders-horizontal', 'Controle'),
        el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Mostrar o overlay agora')), showSw),
        el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Tecla para ligar/desligar'), el('div', { class: 'small muted' }, 'Funciona com o jogo aberto. Use uma tecla que o jogo não use.')), keyIn),
        el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Posição na tela')), el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' } }, posSel, dragBtn)),
        el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Formato')), sel(cfg.format, [['v', 'Vertical (lista)'], ['h', 'Horizontal (linha)']], v => save({ format: v }))),
        el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Opacidade do fundo')), range('Opacidade do fundo', cfg.opacity, 0, 100, v => save({ opacity: v }))),
        el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Tamanho')), range('Tamanho', cfg.size, 70, 180, v => save({ size: v }))))),
    card({ style: { marginTop: '14px' } }, cardTitle('gamepad-2', 'Overlay por jogo', btn('Escolher jogo', '', () => go('jogos'), 'sliders-horizontal')), el('p', { class: 'muted' }, 'Cada jogo pode ligar ou desligar o overlay sozinho e ter posição e itens próprios. Fica nos ajustes do jogo, na página Jogos.')),
    card({ style: { marginTop: '14px' } }, cardTitle('list-checks', 'O que mostrar'),
      el('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))' } },
        ['Jogo', 'CPU', 'GPU', 'Memória'].map(g => el('div', {}, el('div', { class: 'small', style: { color: 'var(--accent2)', fontWeight: 700, marginBottom: '6px' } }, g),
          M.filter(m => m[2] === g).map(([k, l]) => el('label', { style: { display: 'flex', gap: '9px', alignItems: 'center', padding: '5px 0', cursor: 'pointer' } },
            el('input', { type: 'checkbox', class: 'cb', checked: cfg.metrics[k], onchange: e => save({ metrics: { [k]: e.target.checked } }) }), l)))))));
  paint();
  startSampler();
  S.cleanups.push(onEvt('sampler:data', s => { last = s; paint(); }));
  S.cleanups.push(onEvt('overlay:settings', c => { cfg = c; S.cfg.overlay = c; drawPos(); paint(); }));
};

// ───────────── Páginas de ajustes ─────────────
const LEVEL = { essential: 'Essencial', recommended: 'Recomendado', optional: 'Opcional' };
function stateText(t) { return t.unavailable ? 'Indisponível neste PC' : t.on ? (t.source === 'app' ? 'Ativo · pelo AfinaPC' : 'Ativo · já estava ativo') : 'Inativo'; }
async function showDetails(id) {
  const d = await api('tweaks:details', id); if (!d) return;
  modal(d.name, el('div', {}, el('p', {}, d.desc), d.warn ? el('p', { style: { color: 'var(--warn)' } }, '⚠ ' + tr(d.warn)) : null, d.reboot ? el('p', { class: 'muted' }, 'Vale depois de reiniciar o PC.') : null,
    el('div', { class: 'section-title' }, 'O que é alterado'), el('pre', { class: 'log', style: { display: 'block' } }, d.lines.join('\n'))));
}
async function toggleTweak(t) {
  if (!t.on && t.warn && t.level === 'optional') { const ok = await confirmBox(t.name, t.warn, 'Aplicar mesmo assim'); if (!ok) return false; }
  const r = await track(() => safe(() => api(t.on ? 'tweaks:revert' : 'tweaks:apply', [t.id]))); if (!r) return false;
  const x = r[0];
  if (x && !x.ok) toast(x.error, 'bad'); else if (!t.on && t.reboot) toast('Aplicado. Vale depois de reiniciar o PC.'); else toast(t.on ? 'Desfeito: ' + t.name : 'Aplicado: ' + t.name);
  return true;
}
async function undo(t) { const r = await safe(() => api('tweaks:revert', [t.id])); if (r) r[0] && !r[0].ok ? toast(r[0].error, 'bad') : toast('Desfeito: ' + t.name); }
const GROUPS = ['Desempenho', 'Privacidade', 'Segurança', 'Atualizações', 'Personalização', 'Jogos', 'Rede', 'IA', 'Geral', 'Avançado'];
const GOALS = [['FPS', 'Mais FPS', 'gauge'], ['INPUT LAG', 'Menos input lag', 'timer'], ['REDE', 'Rede e ping', 'network'], ['LIMPO', 'PC limpo', 'sparkles'], ['PRIVACIDADE', 'Privacidade', 'eye-off']];

// Lê os ajustes de uma página e atualiza a última leitura completa, que deixa as telas abrirem na hora.
async function loadTweaks(page) {
  const n = changeN, l = await api('tweaks:list', page), m = new Map(l.map(t => [t.id, t]));
  if (n !== changeN) return l;
  if (S.seen) S.seen.data[0] = S.seen.data[0].map(t => m.has(t.id) ? { ...m.get(t.id), basic: t.basic } : t); // só a leitura completa traz `basic`
  // Depois de uma mudança, relê tudo em segundo plano: as outras telas de ajustes voltam a abrir na hora.
  else { clearTimeout(refill); refill = setTimeout(() => { if (!S.seen && !work.size) readAll().catch(() => {}); }, 600); }
  return l;
}
let refill = 0;
const seenTweaks = page => S.seen && S.seen.data[0].filter(t => t.pages.includes(page));
// Troca a última leitura (`items`) pela nova quando ela chegar, se algo mudou. Sem última leitura, `box` mostra a espera ou o erro.
function refreshTweaks(page, items, cb, box) {
  const n = changeN, plain = l => JSON.stringify(l.map(({ basic, ...t }) => t)), old = items && plain(items);
  if (!items) box.replaceChildren(loading());
  loadTweaks(page).then(l => {
    if (n !== changeN) { if (!items) refreshTweaks(page, items, cb, box); } // algo mudou no meio da primeira leitura: lê de novo
    else if (!items || plain(l) !== old) cb(l);
  }).catch(e => { if (items) toast(errMsg(e), 'bad'); else box.replaceChildren(el('div', { class: 'banner bad' }, icon('circle-alert'), errMsg(e))); });
}

function tweakPage(root, page, ic, title, sub, opts = {}) {
  const seen = seenTweaks(page); let items = seen || [], ready = !!seen, touched = false;
  let q = '', tab = 'todos', goal = null;
  const count = el('span', { class: 'count' });
  const grid = el('div', { class: 'grid' });
  const recBtn = btn('Aplicar recomendados', 'primary', null, 'star');
  recBtn.onclick = () => busy(recBtn, async () => {
    const ids = await api('tweaks:recommended', page);
    if (!ids.length) return toast('Os recomendados já estão ativos.');
    if (!(await confirmBox('Aplicar recomendados', tf`${ids.length} ajuste(s) serão aplicados. Dá para desfazer cada um depois.`, 'Aplicar'))) return;
    const r = await safe(() => api('tweaks:apply', ids)); if (r) summarize(r);
    touched = true; items = await loadTweaks(page); render();
  });
  const nameIn = el('input', { class: 'input', placeholder: 'Nome do perfil com os ajustes ativos…', style: { flex: '0 1 300px' } });
  const saveBtn = btn('Salvar perfil', '', async () => { const ids = items.filter(t => t.on).map(t => t.id); const r = await safe(() => api('profiles:save', nameIn.value, ids)); if (r) { toast('Perfil salvo em Perfis.'); nameIn.value = ''; } }, 'save');
  const chips = el('div', { class: 'chips' }), goalChips = el('div', { class: 'chips' });
  function chipRow() {
    const usedGroups = GROUPS.filter(g => items.some(t => t.group === g));
    const tabs = [['todos', 'Todos'], ['rec', 'Recomendados'], ['ativos', 'Ativos'], ...(opts.groups ? usedGroups.map(g => [g, g]) : [])];
    chips.replaceChildren(...tabs.map(([id, l]) => el('button', { class: 'chip' + (tab === id ? ' on' : ''), onclick: () => { tab = id; chipRow(); render(); } }, id === 'rec' ? icon('star', 13) : null, l)));
    if (opts.groups) goalChips.replaceChildren(el('span', { class: 'lab' }, 'Objetivo:'), ...GOALS.map(([id, l, gi]) => el('button', { class: 'chip' + (goal === id ? ' on' : ''), onclick: () => { goal = goal === id ? null : id; chipRow(); render(); } }, icon(gi, 13), l)));
  }
  const match = t => !(q && !(tr(t.name) + ' ' + tr(t.desc)).toLowerCase().includes(q)) && !(tab === 'rec' && t.level === 'optional') && !(tab === 'ativos' && !t.on) && !(GROUPS.includes(tab) && t.group !== tab) && !(goal && !t.tags.includes(goal));
  function tcard(t) {
    const s = sw(t.on, async b => { b.disabled = true; touched = true; if (await toggleTweak(t)) { items = await loadTweaks(page); render(); } else b.disabled = false; }, t.unavailable);
    return card({ class: 'card hover tcard' + (t.on ? ' on' : '') },
      el('div', { class: 'tags' }, t.level !== 'optional' ? el('span', { class: 'tag rec' }, icon('star', 10), LEVEL[t.level]) : null, t.reboot ? el('span', { class: 'tag reboot' }, icon('refresh-cw', 10), 'Reinicia') : null, ...t.tags.filter(x => x !== 'LIMPO').map(x => el('span', { class: 'tag' }, x)), t.unavailable ? el('span', { class: 'tag na' }, 'Indisponível') : null),
      el('h4', {}, t.name), el('div', { class: 'desc' }, t.desc),
      t.warn ? el('div', { class: 'warn' }, icon('triangle-alert', 13), el('span', {}, t.warn)) : null,
      el('div', { class: 'foot' }, el('span', { class: 'st' }, stateText(t)), el('button', { class: 'link', onclick: () => showDetails(t.id) }, 'Saiba mais'), s));
  }
  function render() {
    if (!ready) return;
    const vis = items.filter(match);
    grid.replaceChildren(...vis.map(tcard));
    if (!vis.length) grid.append(empty('search', 'Nenhum ajuste neste filtro.'));
    count.textContent = tf`${items.filter(t => t.on).length} de ${items.length} ativos`;
  }
  root.append(head(ic, title, sub, count, recBtn));
  if (opts.top) root.append(opts.top());
  if (opts.top) root.append(sectionTitle(opts.tweaksTitle || 'Ajustes'));
  root.append(...[el('div', { class: 'row-tools' }, searchBox('Buscar ajustes por nome ou descrição…', v => { q = v; render(); }), nameIn, saveBtn), chips, opts.groups ? goalChips : null, grid].filter(Boolean));
  recBtn.disabled = saveBtn.disabled = !ready;
  chipRow(); render();
  refreshTweaks(page, seen, l => { if (touched) return; items = l; if (!ready) { ready = true; recBtn.disabled = saveBtn.disabled = false; chipRow(); } render(); }, grid);
}

PAGES.windows = r => tweakPage(r, 'windows', 'app-window', 'Windows', 'Desempenho, privacidade, segurança, atualizações e personalização. Cada cartão diz o que muda, mostra o estado lido do seu Windows e pode ser desfeito a qualquer momento.', { groups: true });

function sliderRow(label, hint, key, min, max, val, fmt, onset) {
  const out = el('span', { class: 'val' }, fmt(val));
  const inp = el('input', { type: 'range', 'aria-label': label, min, max, value: val, oninput: e => { out.textContent = fmt(Number(e.target.value)); }, onchange: async e => { const r = await safe(() => api('input:set', key, Number(e.target.value))); if (r) { toast('Configuração aplicada no Windows.'); onset && onset(r); } } });
  return el('div', { class: 'slider-row' }, el('div', {}, el('b', {}, label), el('div', { class: 'small muted' }, hint)), inp, out);
}
function inputCard(kind) {
  const box = el('div');
  live('input:get', box, v => drawInput(kind, v), null);
  return box;
}
function drawInput(kind, v) {
  if (!v) return card({}, cardTitle(kind === 'mouse' ? 'mouse' : 'keyboard', 'Configurações do Windows'), el('p', { class: 'muted' }, 'Disponível só no Windows.'));
  if (kind === 'mouse') return card({}, cardTitle('mouse', 'Configurações do Windows'),
    sliderRow('Velocidade do ponteiro', 'Sensibilidade do cursor no Windows (padrão 10). Para jogos, o ideal é 10 com a aceleração desligada.', 'mouseSpeed', 1, 20, v.mouseSpeed, x => String(x)),
    sliderRow('Linhas por rolagem', 'Quantas linhas a rodinha rola de cada vez (padrão 3).', 'wheelLines', 1, 20, v.wheelLines, x => x + ' linhas'),
    sliderRow('Tempo do duplo clique', 'Intervalo máximo entre os dois cliques (padrão 500 ms).', 'dblClick', 200, 900, v.dblClick, x => x + ' ms'));
  const delayLbl = ['Curto', 'Médio', 'Longo', 'Muito longo'].map(tr);
  return card({}, cardTitle('keyboard', 'Configurações do Windows'),
    sliderRow('Atraso de repetição', 'Quanto tempo segurar a tecla antes de ela começar a repetir.', 'kbDelay', 0, 3, v.kbDelay, x => delayLbl[x] || x),
    sliderRow('Velocidade de repetição', 'Quão rápido a tecla repete enquanto está pressionada (0 a 31).', 'kbSpeed', 0, 31, v.kbSpeed, x => String(x)),
    el('div', { class: 'slider-row' }, el('div', {}, el('b', {}, 'Teste aqui'), el('div', { class: 'small muted' }, 'Segure uma tecla para sentir a mudança.')), el('input', { class: 'input', placeholder: 'Segure uma tecla…', style: { gridColumn: 'span 2' } })));
}
PAGES.mouse = r => tweakPage(r, 'mouse', 'mouse', 'Mouse', 'Sensibilidade, velocidade do ponteiro e rolagem, mais os ajustes de precisão 1:1 e sem atraso.', { top: () => inputCard('mouse'), tweaksTitle: 'Precisão e atraso' });
PAGES.teclado = r => tweakPage(r, 'keyboard', 'keyboard', 'Teclado', 'Velocidade e atraso de repetição, e atalhos do Windows que atrapalham no meio do jogo.', { top: () => inputCard('kb'), tweaksTitle: 'Atalhos e resposta' });
PAGES.gpu = r => tweakPage(r, 'gpu', 'circuit-board', 'GPU', 'Informações e monitoramento em tempo real da placa de vídeo, mais os ajustes de desempenho.', {
  tweaksTitle: 'Configurações de desempenho',
  top: () => {
    const info = el('dl', { class: 'kv' });
    live('sys:hw', info, hw => { const g = [].concat(hw.gpus || [])[0] || {}; return [el('dt', {}, 'Modelo'), el('dd', {}, g.name || '—'), el('dt', {}, 'Driver'), el('dd', {}, g.driver || '—'), el('dt', {}, 'Tela'), el('dd', {}, g.w ? `${g.w}×${g.h} @ ${g.hz} Hz` : '—')]; });
    const T = {}; const tile = (k, ic, l) => { T[k] = el('span', {}, '—'); return el('div', { class: 'tile' }, el('div', { class: 'k' }, icon(ic, 14), l), el('div', { class: 'v' }, T[k])); };
    const chart = el('div'); const series = S.hist.slice(-90).map(h => h.gpu);
    startSampler();
    S.cleanups.push(onEvt('sampler:data', s => {
      T.u.textContent = s.gpu !== undefined ? s.gpu + '%' : '—'; T.t.textContent = s.gpuT ? s.gpuT + '°C' : '—'; T.v.textContent = s.vram ? nf1.format(s.vram / 1073741824) + ' GB' : '—'; T.w.textContent = s.gpuW ? s.gpuW + ' W' : '—';
      series.push(s.gpu); if (series.length > 90) series.shift(); chart.replaceChildren(spark([series], { h: 100 }));
    }));
    return el('div', { class: 'grid two' },
      card({}, cardTitle('circuit-board', 'Placa de vídeo'), info,
        el('p', { class: 'small dim' }, 'A memória total de vídeo informada pelo Windows é imprecisa acima de 4 GB, por isso o app mostra a VRAM em uso medida em tempo real.')),
      card({}, cardTitle('activity', 'Monitoramento em tempo real'), el('div', { class: 'tiles', style: { gridTemplateColumns: 'repeat(4,1fr)' } }, tile('u', 'gauge', 'Uso'), tile('t', 'thermometer', 'Temp.'), tile('v', 'memory-stick', 'VRAM'), tile('w', 'zap', 'Consumo')), chart,
        el('div', { class: 'small dim' }, 'A temperatura vem do driver da placa. O consumo aparece só em placas NVIDIA. Uso e VRAM vêm dos contadores do Windows.')));
  },
});

// ───────────── Debloat ─────────────
PAGES.debloat = async root => {
  let view = 'ajustes';
  const body = el('div');
  const tabs = el('div', { class: 'tabs' });
  const drawTabs = () => tabs.replaceChildren(el('button', { class: view === 'ajustes' ? 'on' : '', onclick: () => { view = 'ajustes'; drawTabs(); draw(); } }, icon('sliders-horizontal', 15), 'Recursos e serviços'), el('button', { class: view === 'apps' ? 'on' : '', onclick: () => { view = 'apps'; drawTabs(); draw(); } }, icon('package', 15), 'Apps pré-instalados'));
  const ORDER = { essential: 0, recommended: 1, optional: 2 };
  function drawAjustes() {
    const byLevel = l => l.slice().sort((a, b) => ORDER[a.level] - ORDER[b.level]);
    const seen = seenTweaks('debloat'); let items = [], touched = false;
    const sel = new Set();
    const first = l => { items = byLevel(l); for (const t of items) if (!t.on && !t.unavailable && t.level !== 'optional') sel.add(t.id); render(); applyBtn.disabled = false; };
    const count = el('span', { class: 'count' }); const list = el('div', { class: 'rows' });
    const render = () => {
      count.textContent = tf`${items.filter(t => t.on).length} de ${items.length} aplicados`;
      list.replaceChildren(el('div', { class: 'row th' }, el('span', { style: { width: '18px' } }), el('span', { style: { width: '120px' } }, 'Nível'), el('span', { class: 'grow' }, 'Ajuste'), el('span', { style: { width: '150px' } }, 'Estado'), el('span', { style: { width: '90px' } })),
        ...items.map(t => el('div', { class: 'row hl' },
          el('input', { type: 'checkbox', class: 'cb', checked: sel.has(t.id), disabled: t.on || t.unavailable, onchange: e => { e.target.checked ? sel.add(t.id) : sel.delete(t.id); } }),
          el('span', { style: { width: '120px' } }, el('span', { class: 'tag' + (t.level !== 'optional' ? ' rec' : '') }, LEVEL[t.level])),
          el('div', { class: 'grow' }, el('b', {}, t.name), el('div', { class: 'sub' }, t.desc), t.warn ? el('div', { class: 'sub', style: { color: 'var(--warn)' } }, '⚠ ' + tr(t.warn)) : null),
          el('span', { class: 'small', style: { width: '150px', display: 'flex', gap: '6px', alignItems: 'center' } }, el('span', { class: 'dot ' + (t.on ? '' : t.unavailable ? 'off' : 'off') }), stateText(t)),
          el('span', { style: { width: '90px', textAlign: 'right' } }, t.on ? btn('Desfazer', 'sm', async e => { await busy(e.currentTarget, () => undo(t)); await reload(); }, 'rotate-ccw') : el('button', { class: 'link', onclick: () => showDetails(t.id) }, 'Detalhes')))));
    };
    async function reload() { touched = true; items = byLevel(await loadTweaks('debloat')); for (const t of items) if (t.on) sel.delete(t.id); render(); }
    const applyBtn = btn('Aplicar selecionados', 'primary', null, 'check');
    applyBtn.disabled = true;
    applyBtn.onclick = () => busy(applyBtn, async () => { if (!sel.size) return toast('Marque pelo menos um item.', 'warn'); if (!(await confirmBox('Aplicar selecionados', el('div', {}, el('p', {}, tf`${sel.size} item(ns) serão aplicados. Cada um pode ser desfeito depois.`), items.filter(t => sel.has(t.id) && t.warn).map(t => el('p', { class: 'small', style: { color: 'var(--warn)' } }, '⚠ ' + tr(t.name) + ': ' + tr(t.warn)))), 'Aplicar'))) return; const r = await safe(() => api('tweaks:apply', [...sel])); if (r) summarize(r); await reload(); });
    body.replaceChildren(card({ style: { padding: 0 } },
      el('div', { style: { display: 'flex', gap: '10px', padding: '16px 20px', alignItems: 'center', flexWrap: 'wrap' } }, count,
        el('div', { class: 'small muted', style: { flex: 1, minWidth: '240px' } }, 'Telemetria, serviços, tarefas agendadas, sugestões e IA. Essencial é seguro em qualquer PC; Recomendado avisa em amarelo o que se perde; Opcional fica desmarcado.'),
        btn('Marcar todos', 'sm', () => { items.forEach(t => { if (!t.on && !t.unavailable) sel.add(t.id); }); render(); }), btn('Desmarcar todos', 'sm', () => { sel.clear(); render(); }), applyBtn),
      list));
    if (seen) first(seen);
    refreshTweaks('debloat', seen, l => { if (!seen) return first(l); if (touched) return; items = byLevel(l); for (const t of items) if (t.on) sel.delete(t.id); render(); }, list);
  }
  async function drawApps() {
    body.replaceChildren(card({}, el('div', { class: 'muted' }, el('span', { class: 'spin' }), ' Lendo os apps instalados…')));
    const r = await api('appx:list').catch(() => ({ ok: false, items: [] }));
    const sel = new Set(r.items.filter(a => a.rec).map(a => a.name));
    const list = el('div', { class: 'rows' });
    const render = () => list.replaceChildren(...(r.items.length ? r.items.map(a => el('label', { class: 'row hl', style: { cursor: 'pointer' } }, el('input', { type: 'checkbox', class: 'cb', checked: sel.has(a.name), onchange: e => { e.target.checked ? sel.add(a.name) : sel.delete(a.name); } }), el('span', { class: 'logo', style: { background: hashColor(a.label), width: '30px', height: '30px', fontSize: '11px' } }, initials(a.label)),
      el('div', { class: 'grow' }, el('b', {}, a.label), el('div', { class: 'sub mono' }, `${a.name} · ${a.version}`)), a.rec ? el('span', { class: 'tag rec' }, 'Recomendado remover') : el('span', { class: 'tag' }, 'Útil para alguns'))) : [empty('package', r.ok ? 'Nenhum app pré-instalado desnecessário encontrado.' : 'Lista disponível só no Windows.')]));
    const rm = btn('Remover selecionados', 'danger', null, 'package-x');
    rm.onclick = async () => {
      if (!sel.size) return toast('Marque pelo menos um app.', 'warn');
      if (!(await confirmBox('Remover apps', tf`${sel.size} app(s) serão desinstalados da sua conta. Para reinstalar depois, use a Microsoft Store (o AfinaPC não consegue desfazer esta ação).`, 'Remover', 'danger'))) return;
      await busy(rm, async () => { const res = await safe(() => api('appx:remove', [...sel])); if (res) { const bad = res.filter(x => !x.ok); toast(tf`${res.length - bad.length} removido(s)` + (bad.length ? tf`, ${bad.length} com erro` : ''), bad.length ? 'warn' : ''); } });
      drawApps();
    };
    body.replaceChildren(el('div', { class: 'banner info' }, icon('info'), 'Só aparecem apps da Microsoft conhecidos que vêm instalados de fábrica. Os marcados são os mais seguros de remover.'),
      card({ style: { padding: 0 } }, el('div', { style: { display: 'flex', gap: '10px', padding: '16px 20px', alignItems: 'center' } }, el('b', { style: { flex: 1 } }, tf`${r.items.length} app(s) encontrados`), rm), list));
    render();
  }
  const draw = () => (view === 'ajustes' ? drawAjustes() : drawApps());
  root.append(head('package-x', 'Debloat', 'Tire do Windows o que você não usa: recursos, serviços, telemetria e apps pré-instalados. Os ajustes têm botão Desfazer; apps removidos voltam pela Microsoft Store.'), tabs, body);
  drawTabs(); await draw();
};

// ───────────── Cores da tela ─────────────
PAGES.cores = root => {
  let data, dev = '', s = {};
  const SLIDERS = [
    ['bright', 'Brilho', 'sun', 30, 150, 1, v => Math.round(v * 100) + '%'],
    ['contrast', 'Contraste', 'contrast', 50, 150, 1, v => Math.round(v * 100) + '%'],
    ['gamma', 'Gama', 'sliders-horizontal', 40, 280, 5, v => v.toFixed(2)],
    ['temp', 'Temperatura', 'thermometer', -100, 100, 5, v => v === 0 ? 'neutra' : v > 0 ? 'quente +' + v : 'fria ' + v],
  ];
  const slidersBox = el('div');
  const apply = () => safe(() => api('color:apply', dev, s));
  function drawSliders() {
    slidersBox.replaceChildren(...SLIDERS.map(([k, label, ic, lo, hi, step, fmt]) => {
      const toUi = k === 'gamma' ? Math.round(s[k] * 100) : k === 'temp' ? s[k] : Math.round(s[k] * 100);
      const val = el('span', { class: 'count' }, fmt(s[k]));
      const input = el('input', { type: 'range', class: 'slider', 'aria-label': label, min: lo, max: hi, step, value: toUi });
      input.addEventListener('input', e => { const u = Number(e.target.value); s[k] = k === 'temp' ? u : u / 100; val.textContent = fmt(s[k]); });
      input.addEventListener('change', apply);
      return el('div', { style: { margin: '14px 0' } }, el('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' } }, icon(ic, 16, 'dim'), el('b', { style: { flex: 1 } }, label), val), input);
    }));
  }
  const monSel = mons => mons.length > 1 ? el('select', { class: 'select', onchange: e => { dev = e.target.value; s = { ...data.def, ...(data.saved && data.saved[dev]) }; drawSliders(); } }, mons.map(m => el('option', { value: m.dev, selected: m.dev === dev }, m.name + (m.primary ? ' (principal)' : '')))) : null;
  const swatch = el('div', { class: 'color-swatch' },
    ...['#ff2d2d', '#2dff6a', '#2d7bff', '#ffffff', '#808080', '#000000'].map(c => el('i', { style: { background: c } })),
    el('i', { class: 'ramp', style: { background: 'linear-gradient(90deg,#000,#fff)', gridColumn: '1 / -1' } }));
  const box = el('div'), one = btn('Restaurar esta tela', '', async () => { await safe(() => api('color:reset', dev), 'Cores restauradas.'); s = { ...data.def }; drawSliders(); }, 'rotate-ccw'); one.disabled = true;
  root.append(head('palette', 'Cores da tela', 'Ajusta brilho, contraste, gama e temperatura da tela pela curva de cor do Windows. Vale enquanto o AfinaPC estiver aberto; os arquivos do jogo e o monitor não são tocados.',
    one,
    btn('Restaurar todas', 'ghost', () => safe(() => api('color:resetAll'), 'Todas as telas restauradas.'), 'monitor-x')),
    box,
    el('p', { class: 'small dim' }, 'Em algumas telas (HDR ligado, notebooks com software do fabricante) o Windows limita a curva e o efeito fica menor. Para liberar a faixa toda da gama, o registro GdiIcmGammaRange precisa valer 256, mas o AfinaPC não mexe nisso sozinho.'));
  live('color:get', box, d => {
    const mons = d.monitors || []; data = d; one.disabled = false;
    dev = (mons.find(m => m.primary) || mons[0] || {}).dev || '';
    s = { ...d.def, ...(d.saved && d.saved[dev]) };
    drawSliders();
    return [...(mons.length ? [] : [el('div', { class: 'banner' }, icon('triangle-alert'), 'Nenhum monitor encontrado (ou indisponível fora do Windows).')]),
    card({ style: { marginBottom: '14px' } }, cardTitle('monitor', 'Monitor', monSel(mons) || el('span', { class: 'small dim' }, (mons[0] || {}).name || '')),
      el('p', { class: 'small muted' }, 'Escolha uma predefinição ou ajuste no detalhe. A mudança aparece na hora em toda a tela.'),
      el('div', { class: 'preset-grid' }, COLOR_PRESETS.map(([name, pic, pv]) => btn(name, 'sm', async () => { s = { ...pv }; drawSliders(); await apply(); }, pic))),
      slidersBox),
    card({ style: { marginBottom: '14px' } }, cardTitle('palette', 'Referência de cor'),
      el('p', { class: 'small muted' }, 'Use para calibrar: todas as faixas de cinza devem ser distintas e o branco não pode “estourar”.'), swatch)];
  });
};

// ───────────── Clipes ─────────────
PAGES.clipes = async root => {
  const st = await api('clips:status');
  const cfg = { ...st.cfg };
  const body = el('div');
  const listBox = el('div', { class: 'rows' });
  const log = logBox('clips');
  async function refreshList() { const l = await api('clips:list').catch(() => []); listBox.replaceChildren(...(l.length ? l.map(c => el('div', { class: 'row hl' }, icon('video', 18), el('div', { class: 'grow' }, el('b', {}, c.name), el('div', { class: 'sub' }, fmtB(c.size) + ' · ' + fmtDate(c.at))), btn('Abrir', 'sm', () => api('clips:open'), 'external-link'), el('button', { class: 'icon-btn', 'data-tip': 'Excluir', onclick: async () => { if (await confirmBox('Excluir clipe', tf`Excluir "${c.name}"? Não dá para desfazer.`, 'Excluir', 'danger')) { await api('clips:delete', c.name); refreshList(); } } }, icon('trash-2', 16)))) : [empty('video', 'Nenhum clipe salvo ainda.')])); }
  const saveCfg = async () => { const c = await safe(() => api('cfg:set', { clips: cfg })); if (c) S.cfg = c; };
  function render() {
    body.replaceChildren();
    if (!st.ffmpeg) {
      const ib = btn('Instalar FFmpeg', 'primary', null, 'download');
      ib.onclick = () => busy(ib, async () => { const r = await safe(() => api('clips:installFfmpeg')); if (r && r.ffmpeg) { st.ffmpeg = r.ffmpeg; toast('FFmpeg instalado.'); render(); } else toast('Não consegui instalar o FFmpeg pelo winget.', 'warn'); });
      body.append(el('div', { class: 'banner info' }, icon('info'), 'Os clipes usam o FFmpeg (gratuito, código aberto). Instale uma vez pelo winget.'), el('div', { style: { margin: '10px 0' } }, ib));
      return;
    }
    const running = st.running;
    const toggle = sw(running, async b => {
      b.disabled = true;
      const r = await safe(() => api(running ? 'clips:stop' : 'clips:start'));
      if (r && r.ok !== false) { Object.assign(st, r); } else if (r) toast(r.error || 'Falha.', 'warn');
      render();
    });
    const recBtn = btn(st.recording ? 'Encerrar e salvar' : 'Gravar sem limite', st.recording ? 'danger' : '', null, st.recording ? 'square' : 'play');
    recBtn.onclick = () => busy(recBtn, async () => { const r = await safe(() => api('clips:record')); if (r && r.ok === false) toast(r.error, 'warn'); else if (r) { st.recording = r.recording; if (!r.recording) { toast('Gravação salva.'); refreshList(); } } }).then(render);
    const saveNow = btn('Salvar clipe agora', 'primary', null, 'video');
    saveNow.onclick = () => busy(saveNow, async () => { const r = await safe(() => api('clips:save')); if (r && r.ok) { toast('Clipe salvo.'); refreshList(); } else if (r) toast(r.error || 'Falha.', 'warn'); });
    const seg = (val, opts, onch) => { const s = el('div', { class: 'seg' }); const draw = v => s.replaceChildren(...opts.map(([k, l]) => el('button', { class: k === v ? 'on' : '', onclick: () => { draw(k); onch(k); } }, l))); draw(val); return s; };
    const row = (t, d, c) => el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, t), d ? el('div', { class: 'small muted' }, d) : null), c);
    body.append(
      card({ style: { marginBottom: '14px' } }, cardTitle('video', 'Gravação contínua', el('span', { class: 'tag ' + (running ? 'ok' : '') }, running ? 'Ligada' : 'Desligada')),
        el('p', { class: 'small muted' }, tf`Grava a tela toda num buffer rotativo. Quando algo legal acontecer, aperte ${cfg.key} ou "Salvar clipe agora" para guardar os últimos ${cfg.seconds} segundos. O som do Windows entra junto; o microfone, não.`),
        el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, 'Gravar em segundo plano'), el('div', { class: 'small muted' }, running ? tf`Codificando com ${st.encoder}${st.audio ? '' : ' · ' + tr('sem som')}` : 'Usa a placa de vídeo quando ela permite; sem isso, usa a CPU e pesa mais. Ligue só quando for jogar.')), toggle),
        running ? el('div', { style: { marginTop: '10px', display: 'flex', gap: '8px', flexWrap: 'wrap' } }, saveNow, recBtn) : null),
      card({ style: { marginBottom: '14px' } }, cardTitle('sliders-horizontal', 'Ajustes'),
        row('Duração do clipe', null, seg(cfg.seconds, [[15, '15 s'], [30, '30 s'], [60, '60 s'], [120, '2 min'], [300, '5 min']], v => { cfg.seconds = v; saveCfg(); })),
        row('Qualidade', 'Espaço temporário em disco: cerca de 60, 110 ou 225 MB por minuto.', seg(cfg.quality, [['leve', 'Leve'], ['equilibrada', 'Equilibrada'], ['alta', 'Alta']], v => { cfg.quality = v; saveCfg(); })),
        row('Gravar o som do Windows', 'Jogo, música e chamadas que estiverem tocando.', sw(cfg.audio, b => { cfg.audio = !cfg.audio; b.classList.toggle('on', cfg.audio); b.setAttribute('aria-checked', String(cfg.audio)); b.dataset.tip = tr(cfg.audio ? 'Desligar' : 'Ligar'); saveCfg(); })),
        row('Tecla para salvar o clipe', null, keyInput(cfg.key, v => { cfg.key = v; saveCfg().then(render); })),
        row('Tecla para gravar sem limite', 'Aperte de novo para encerrar e salvar.', keyInput(cfg.recKey, v => { cfg.recKey = v; saveCfg(); })),
        row('Quadros por segundo', 'Mais quadros = mais suave e mais pesado.', seg(cfg.fps, [[30, '30'], [60, '60']], v => { cfg.fps = v; saveCfg(); })),
        row('Pasta dos clipes', st.outDir, btn('Escolher…', '', async () => { const d = await api('clips:pickFolder'); if (d) { st.outDir = d; toast('Pasta alterada.'); render(); refreshList(); } }, 'folder-open')),
        running ? el('p', { class: 'small dim' }, 'Qualidade, quadros e som valem na próxima vez que ligar a gravação.') : null),
      el('details', { class: 'more', style: { marginBottom: '10px' } }, el('summary', {}, icon('chevron-right', 14), 'Registro do FFmpeg'), log),
      sectionTitle('Clipes salvos', btn('Abrir pasta', '', () => api('clips:open'), 'folder-open')),
      card({ style: { padding: 0 } }, listBox));
  }
  root.append(head('video', 'Clipes', 'Guarde os últimos segundos da partida sem gravar o tempo todo em disco, como o replay de um console.'), body);
  render(); refreshList();
};

// ───────────── Perfis ─────────────
PAGES.perfis = async root => {
  const data = await api('profiles:list');
  const log = logBox('boost');
  async function apply(p, b) {
    const txt = p.id === 'default' ? 'Isso desfaz todos os ajustes que o AfinaPC aplicou, voltando os valores originais.' : p.id === 'economia' ? 'Desfaz os ajustes que gastam mais energia e ativa o plano Equilibrado do Windows.' : 'Os ajustes do perfil serão aplicados agora. Dá para desfazer em Restauração.';
    if (!(await confirmBox(tf`Aplicar "${p.name}"?`, txt, p.revert ? 'Confirmar' : 'Aplicar', p.danger ? 'danger' : 'primary'))) return;
    log.clear();
    await busy(b, async () => { const r = await safe(() => api('profiles:apply', p.id || p.name)); if (r) summarize(r.results); });
    refresh('perfis');
  }
  const builtin = data.builtin.map(p => {
    const b = btn(p.id === 'default' ? 'Restaurar padrão' : 'Aplicar perfil', p.danger ? 'danger' : 'primary', null, p.revert ? 'rotate-ccw' : 'check'); b.style.width = '100%';
    b.onclick = () => apply(p, b);
    return card({ class: 'card hover tcard' }, el('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } }, el('div', { class: 'sico', style: { width: '42px', height: '42px', borderRadius: '12px', display: 'grid', placeItems: 'center', color: p.danger ? 'var(--bad)' : 'var(--accent2)', background: `color-mix(in srgb, ${p.danger ? 'var(--bad)' : 'var(--accent)'} 13%, var(--panel2))` } }, icon(p.icon, 21)), el('h4', { style: { fontSize: '16px' } }, p.name)),
      el('ul', { class: 'desc', style: { margin: '2px 0', paddingLeft: '18px' } }, p.bullets.map(x => el('li', {}, x))),
      el('div', { class: 'small dim' }, p.revert ? tf`${p.count} ajuste(s) a desfazer` : tf`${p.count} ajustes neste perfil`), b);
  });
  const custom = el('div', { class: 'rows' });
  function renderCustom(list) {
    custom.replaceChildren(...(list.length ? list.map(p => {
      const ab = btn('Aplicar', 'sm primary', null, 'check'); ab.onclick = () => apply({ name: p.name }, ab);
      return el('div', { class: 'row hl' }, icon('layout-grid', 18), el('div', { class: 'grow' }, el('b', {}, p.name), el('div', { class: 'sub' }, tf`${p.ids.length} ajuste(s)`)), ab,
        btn('Exportar', 'sm', () => safe(() => api('profiles:export', p.name)), 'upload'),
        el('button', { class: 'icon-btn', 'data-tip': 'Excluir', onclick: async () => { if (await confirmBox('Excluir perfil', tf`Excluir "${p.name}"?`, 'Excluir', 'danger')) renderCustom(await api('profiles:delete', p.name)); } }, icon('trash-2', 16)));
    }) : [empty('layout-grid', 'Nenhum perfil salvo ainda.')]));
  }
  async function createCustom() {
    const all = await api('tweaks:list');
    const chosen = new Set(all.filter(t => t.on).map(t => t.id));
    const name = el('input', { class: 'input', placeholder: 'Nome do perfil', style: { width: '100%', marginBottom: '6px' } });
    const PG = [['debloat', 'Debloat'], ['windows', 'Windows'], ['mouse', 'Mouse'], ['keyboard', 'Teclado'], ['gpu', 'GPU'], ['ai', 'IA']];
    const seen = new Set();
    const bodyEl = el('div', {}, name, el('p', { class: 'small muted' }, 'Já vêm marcados os ajustes ativos agora.'), PG.map(([pg, l]) => {
      const ts = all.filter(t => t.pages[0] === pg && !seen.has(t.id)); ts.forEach(t => seen.add(t.id));
      if (!ts.length) return null;
      return el('div', {}, el('div', { class: 'section-title' }, l), ts.map(t => el('label', { style: { display: 'flex', gap: '9px', padding: '4px 0', cursor: 'pointer' } }, el('input', { type: 'checkbox', class: 'cb', checked: chosen.has(t.id), onchange: e => e.target.checked ? chosen.add(t.id) : chosen.delete(t.id) }), t.name)));
    }));
    if (!(await modal('Criar perfil personalizado', bodyEl, [{ label: 'Cancelar', value: false, cls: 'ghost' }, { label: 'Salvar', value: true, cls: 'primary' }]))) return;
    const r = await safe(() => api('profiles:save', name.value, [...chosen]));
    if (r) { toast('Perfil salvo.'); renderCustom(r); }
  }
  root.append(head('layout-grid', 'Perfis', 'Pacotes prontos de ajustes para cada estilo de uso. Um clique aplica o pacote inteiro; tudo pode ser desfeito.',
    btn('Criar perfil personalizado', 'primary', createCustom, 'square-check-big'),
    btn('Importar perfil…', '', async () => { const r = await safe(() => api('profiles:import')); if (r) { toast('Perfil importado.'); renderCustom(r); } }, 'folder-open')),
  el('div', { class: 'grid three' }, builtin), log,
  sectionTitle('Meus perfis'),
  card({ style: { padding: 0 } }, el('div', { style: { padding: '14px 20px 4px' } }, el('p', { class: 'small muted', style: { margin: 0 } }, 'Monte seu pacote escolhendo entre todos os ajustes. Dá para exportar para um arquivo e importar em outro PC; o arquivo só pode conter ajustes do catálogo do AfinaPC.')), custom));
  renderCustom(data.custom);
};

// ───────────── Jogos ─────────────
PAGES.jogos = root => {
  let games = null, tab = 'Todos', q = '';
  const grid = el('div', { class: 'gamegrid' }), chips = el('div', { class: 'chips' });
  function render() {
    if (!games) return;
    const stores = ['Todos', 'Steam', 'Epic', 'EA', 'Battle.net', 'Xbox', 'Adicionado'].filter(s => s === 'Todos' || s === 'Adicionado' || games.some(g => g.store === s));
    chips.replaceChildren(...stores.map(s => el('button', { class: 'chip' + (tab === s ? ' on' : ''), onclick: () => { tab = s; render(); } }, `${s} ${s === 'Todos' ? games.length : games.filter(g => g.store === s).length}`)));
    const vis = games.filter(g => (tab === 'Todos' || g.store === tab) && (!q || g.name.toLowerCase().includes(q)));
    grid.replaceChildren(...vis.map(g => {
      const play = btn('Preparar e jogar', 'primary sm', null, 'play');
      play.onclick = () => busy(play, () => safe(() => api('games:play', g.id), 'Abrindo ' + g.name + '…'));
      const tuned = Object.values(g.settings || {}).some(Boolean);
      return el('div', { class: 'game' }, coverTile(g, 'art', el('span', { class: 'tag' }, g.store)),
        el('div', { class: 'nm' }, g.name, tuned ? el('div', { class: 'small', style: { color: 'var(--accent2)', display: 'flex', gap: '4px', alignItems: 'center' } }, icon('check', 12), 'ajustado') : null),
        el('div', { class: 'acts' }, play, el('button', { class: 'icon-btn', 'data-tip': 'Ajustes deste jogo', onclick: () => settings(g) }, icon('sliders-horizontal', 16))));
    }));
    if (!vis.length) grid.append(empty('gamepad-2', 'Nenhum jogo encontrado aqui.'));
  }
  async function settings(g) {
    const s = { ...(g.settings || {}) };
    const opt = (k, l, d) => el('label', { class: 'opt' + (s[k] ? ' on' : ''), style: { marginBottom: '8px' } }, el('input', { type: 'checkbox', class: 'cb', checked: !!s[k], onchange: async e => { const r = await safe(() => api('games:setting', g.id, k, e.target.checked)); if (r) { g.settings = r; Object.assign(s, r); e.target.closest('.opt').classList.toggle('on', !!r[k]); render(); } else e.target.checked = !e.target.checked; } }), el('div', {}, el('b', {}, l), el('span', { class: 'sub' }, d)));
    await modal(g.name, el('div', {},
      el('p', { class: 'small muted' }, 'Ajustes deste jogo. Teste um de cada vez: o resultado muda de PC para PC. Os arquivos do jogo nunca são tocados.'),
      opt('profile', 'Perfil de desempenho: Jogos', 'Antes de abrir, aplica os ajustes do perfil Jogos que ainda não estão ativos (dá para desfazer em Restauração).'),
      opt('priority', 'Prioridade alta ao abrir', 'Ao usar "Preparar e jogar", o processo do jogo recebe prioridade Alta.'),
      opt('fso', 'Desativar otimizações de tela cheia', 'Mesmo efeito da opção na aba Compatibilidade do executável.'),
      opt('gpu', 'Usar a GPU de alto desempenho', 'Para notebooks com duas placas: força a placa dedicada.'),
      (() => {
        const cur = g.settings && g.settings.color;
        const match = cur && COLOR_PRESETS.find(([, , v]) => v.bright === cur.bright && v.contrast === cur.contrast && v.gamma === cur.gamma && v.temp === cur.temp);
        const sel = el('select', { class: 'select', style: { marginTop: '6px' }, onchange: async e => { const p = COLOR_PRESETS[Number(e.target.value)]; const r = await safe(() => api('games:color', g.id, e.target.value === '' ? null : p[2])); if (r) { g.settings = r; toast('Cores do jogo salvas.'); } } },
          el('option', { value: '', selected: !cur }, 'Não mudar as cores'),
          COLOR_PRESETS.map(([name], i) => el('option', { value: i, selected: match && COLOR_PRESETS[i] === match }, name)));
        return el('div', { class: 'opt', style: { marginBottom: '8px', alignItems: 'flex-start' } }, el('div', { style: { width: '100%' } }, el('b', {}, 'Cores durante o jogo'), el('span', { class: 'sub' }, 'Entram quando o jogo abre, mesmo fora do AfinaPC, e saem quando ele fecha. O AfinaPC precisa estar aberto, mesmo que na bandeja.'), sel));
      })(),
      (() => {
        const o = { mode: null, pos: null, metrics: null, ...(g.settings && g.settings.overlay) };
        const put = async () => { const r = await safe(() => api('games:overlay', g.id, o)); if (r) { g.settings = r; toast('Overlay do jogo salvo.'); render(); } };
        const pick = (val, opts, on) => el('select', { class: 'select', onchange: e => { on(e.target.value || null); put(); } }, opts.map(([v, l]) => el('option', { value: v, selected: v === (val || '') }, l)));
        const items = el('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: '2px 12px', marginTop: '8px' } });
        const drawItems = () => { items.replaceChildren(...(o.metrics ? OVERLAY_ITEMS.map(([k, l]) => el('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', cursor: 'pointer' } }, el('input', { type: 'checkbox', class: 'cb', checked: !!o.metrics[k], onchange: e => { o.metrics[k] = e.target.checked; put(); } }), l)) : [])); translateTree(items); };
        drawItems();
        return el('div', { class: 'opt', style: { marginBottom: '8px', alignItems: 'flex-start' } }, el('div', { style: { width: '100%' } }, el('b', {}, 'Overlay neste jogo'), el('span', { class: 'sub' }, 'Vale enquanto o jogo estiver aberto; depois volta ao que está na página Overlay.'),
          el('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', margin: '6px 0' } },
            pick(o.mode, [['', 'Igual ao geral'], ['on', 'Ligar com o jogo'], ['off', 'Desligar no jogo']], v => { o.mode = v; }),
            pick(o.pos, [['', 'Posição geral'], ...OVERLAY_POS.filter(([v]) => v !== 'xy' || S.cfg.overlay.xy)], v => { o.pos = v; })),
          el('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', cursor: 'pointer' } }, el('input', { type: 'checkbox', class: 'cb', checked: !!o.metrics, onchange: e => { o.metrics = e.target.checked ? { ...S.cfg.overlay.metrics } : null; drawItems(); put(); } }), 'Escolher itens só para este jogo'), items));
      })(),
      g.store === 'Adicionado' ? btn('Remover da lista', 'ghost sm', async () => { await api('games:remove', g.id); document.querySelector('.modal-bg').remove(); go('jogos'); }, 'trash-2') : null));
  }
  root.append(head('gamepad-2', 'Jogos', 'Sua biblioteca da Steam, Epic, EA, Battle.net e Xbox, e os jogos que você adicionar. "Preparar e jogar" libera RAM, aplica os ajustes do jogo e abre ele.',
    btn('Adicionar jogo (.exe)…', '', async () => { if (await safe(() => api('games:pick'))) go('jogos'); }, 'folder-open'),
    btn('Procurar de novo', '', () => { drop('games:list'); go('jogos'); }, 'refresh-cw')),
  el('div', { class: 'row-tools' }, searchBox('Buscar na biblioteca…', v => { q = v; render(); })), chips, grid,
  el('p', { class: 'small dim', style: { marginTop: '14px' } }, 'Não achou um jogo? Use "Adicionar jogo (.exe)…" e escolha o executável dentro da pasta do jogo.'));
  live('games:list', grid, l => { games = l; render(); });
};

// ───────────── Instalar apps ─────────────
PAGES.apps = async root => {
  const apps = await api('apps:list');
  const sel = new Set(); let installed = new Set(); const status = {};
  let q = '', tab = 'Todos';
  const cats = [...new Set(apps.map(a => a.cat))];
  const chips = el('div', { class: 'chips' }), body = el('div'), info = el('div', { class: 'small muted', style: { margin: '0 0 10px', display: 'flex', gap: '8px', alignItems: 'center' } }, el('span', { class: 'spin' }), 'Verificando o que já está instalado…');
  const selCount = el('span', { class: 'count' });
  const log = logBox('apps');
  const match = a => !(q && !a.name.toLowerCase().includes(q) && !a.id.toLowerCase().includes(q)) && (tab === 'Todos' || (tab === 'Instalados' ? installed.has(a.id) : tab === 'Selecionados' ? sel.has(a.id) : tab === 'Código aberto' ? a.oss : a.cat === tab));
  const ST = { queue: ['q', 'clock', 'Na fila'], run: ['run', 'loader-circle', 'Instalando…'], done: ['ok', 'circle-check', 'Concluído'], fail: ['bad', 'circle-x', 'Falhou'] };
  function render() {
    selCount.textContent = tf`${sel.size} selecionado(s)`;
    chips.replaceChildren(...['Todos', 'Instalados', 'Selecionados', 'Código aberto', ...cats].map(c => el('button', { class: 'chip' + (tab === c ? ' on' : ''), onclick: () => { tab = c; render(); } }, c)));
    body.replaceChildren();
    for (const c of cats) {
      const list = apps.filter(a => a.cat === c && match(a)); if (!list.length) continue;
      body.append(sectionTitle(c), el('div', { class: 'appgrid' }, list.map(a => {
        const st = status[a.id] && ST[status[a.id]];
        return el('button', { class: 'app' + (sel.has(a.id) ? ' sel' : ''), onclick: () => { sel.has(a.id) ? sel.delete(a.id) : sel.add(a.id); render(); } },
          appIcon(a),
          el('span', { style: { minWidth: 0, flex: 1 } }, el('span', { class: 'nm' }, a.name), el('small', {}, a.id),
            st ? el('span', { class: 'st-badge ' + st[0] }, icon(st[1], 11), st[2]) : installed.has(a.id) ? el('span', { class: 'st-badge ok' }, icon('circle-check', 11), 'Instalado') : null));
      })));
    }
    if (!body.children.length) body.append(empty('search', 'Nada neste filtro.'));
  }
  S.cleanups.push(onEvt('job:step', m => { if (m.job === 'apps' && m.id) { status[m.id] = m.state; render(); } }));
  async function act(action, b) {
    if (action !== 'upgradeAll' && !sel.size) return toast('Selecione pelo menos um app.', 'warn');
    if (action === 'uninstall' && !(await confirmBox('Desinstalar', tf`Desinstalar ${sel.size} app(s)?`, 'Desinstalar', 'danger'))) return;
    if (action === 'upgradeAll' && !(await confirmBox('Atualizar todos', 'O winget vai atualizar todos os programas do PC que tiverem versão nova. Pode demorar.', 'Atualizar'))) return;
    log.clear();
    await busy(b, () => safe(() => api('apps:act', action, [...sel])));
    toast('Concluído. Veja o status de cada app.'); refreshInstalled();
  }
  async function refreshInstalled() {
    const r = await api('apps:installed').catch(() => ({ ok: false, ids: [] }));
    installed = new Set(r.ids);
    info.replaceChildren(icon(r.ok ? 'circle-check' : 'circle-alert', 14), r.ok ? tf`${installed.size} app(s) da lista já instalados.` : 'Não consegui consultar o winget. Ele vem com o "Instalador de Aplicativo" da Microsoft Store.');
    render();
  }
  const bi = btn('Instalar/atualizar', 'primary', null, 'download'); bi.onclick = () => act('install', bi);
  const bu = btn('Desinstalar', '', null, 'trash-2'); bu.onclick = () => act('uninstall', bu);
  const ba = btn('Atualizar todos', '', null, 'refresh-cw'); ba.onclick = () => act('upgradeAll', ba);
  root.append(head('download', 'Instalar apps', 'Catálogo de programas instalados pelo winget, o gerenciador de pacotes oficial do Windows. Os instaladores vêm das fontes oficiais de cada programa.', selCount),
    el('div', { class: 'row-tools' }, searchBox('Buscar apps…', v => { q = v; render(); }), bi, bu, ba, btn('Limpar seleção', 'ghost', () => { sel.clear(); render(); })),
    chips, info, el('details', { class: 'more', style: { marginBottom: '10px' } }, el('summary', {}, icon('chevron-right', 14), 'Registro do winget'), log), body);
  render(); refreshInstalled();
};

// ───────────── Limpeza ─────────────
PAGES.limpeza = async root => {
  let data = null; const sel = new Set(['tmpuser', 'tmpwin', 'recycle', 'wu', 'do', 'wer', 'dumps', 'shader', 'thumbs']);
  const ringBox = el('div', { style: { textAlign: 'center' } }), bars = el('div', { style: { flex: 1, minWidth: '300px' } }), list = el('div', { class: 'rows' }), report = el('div'), histBox = el('div', { class: 'rows' });
  function render() {
    if (!data) return;
    const used = data.total ? 100 * (1 - data.free / data.total) : 0;
    ringBox.replaceChildren(ring(used, data.total ? fmtB(data.free) : '—', 'LIVRE', 160), el('div', { class: 'small muted', style: { marginTop: '10px' } }, data.total ? tf`Disco do sistema: ${fmtB(data.total - data.free)} usados de ${fmtB(data.total)}` : ''));
    const max = Math.max(1, ...data.items.map(i => i.bytes));
    const tot = data.items.reduce((a, i) => a + i.bytes, 0), selB = data.items.filter(i => sel.has(i.id)).reduce((a, i) => a + i.bytes, 0);
    bars.replaceChildren(el('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px', gap: '10px', flexWrap: 'wrap' } }, el('b', { style: { fontSize: '15px' } }, 'Espaço recuperável'), el('span', { class: 'count' }, tf`${fmtB(tot)} no total · ${fmtB(selB)} selecionados`)),
      ...data.items.map(i => el('div', { style: { display: 'grid', gridTemplateColumns: '220px 1fr 80px', gap: '10px', alignItems: 'center', fontSize: '12.5px', padding: '3px 0' } }, el('span', { class: 'muted' }, i.name), el('div', { class: 'bar', style: { height: '6px' } }, el('i', { style: { width: (100 * i.bytes / max) + '%' } })), el('span', { style: { textAlign: 'right' } }, fmtB(i.bytes)))),
      el('div', { class: 'small dim', style: { marginTop: '10px' } }, data.last ? 'Última limpeza: ' + fmtDate(data.last) : 'Nenhuma limpeza feita pelo AfinaPC ainda.'));
    list.replaceChildren(...data.items.map(i => el('label', { class: 'row hl', style: { cursor: 'pointer' } }, el('input', { type: 'checkbox', class: 'cb', checked: sel.has(i.id), onchange: e => { e.target.checked ? sel.add(i.id) : sel.delete(i.id); render(); } }), el('div', { class: 'grow' }, el('b', {}, i.name), el('div', { class: 'sub' }, i.desc)), el('b', {}, fmtB(i.bytes)))));
  }
  async function scan() { data = S.clean = await api('clean:scan'); render(); }
  async function hist() { const h = await api('clean:history').catch(() => []); histBox.replaceChildren(...(h.length ? h.slice(0, 8).map(x => el('div', { class: 'row hl' }, icon('trash-2', 16), el('div', { class: 'grow' }, el('b', {}, fmtB(x.freed) + ' liberados'), el('div', { class: 'sub' }, fmtDate(x.at))), el('span', { class: 'small dim' }, tf`${x.report.length} categoria(s)`))) : [empty('history', 'Nenhuma limpeza registrada.')])); }
  const scanBtn = btn('Analisar arquivos', '', null, 'scan-line'); scanBtn.onclick = () => busy(scanBtn, scan);
  const cleanBtn = btn('Limpar selecionados', 'primary', null, 'sparkles');
  cleanBtn.onclick = async () => {
    if (!sel.size) return toast('Marque pelo menos uma categoria.', 'warn');
    if (!(await confirmBox('Limpar arquivos', tf`Apagar os arquivos de ${sel.size} categoria(s)? Isso não pode ser desfeito (os arquivos não vão para a Lixeira).`, 'Limpar'))) return;
    await busy(cleanBtn, async () => {
      const r = await safe(() => api('clean:run', [...sel]), null, report); if (!r) return;
      toast('Liberado: ' + fmtB(r.freed));
      report.replaceChildren(card({ style: { marginBottom: '14px' } }, cardTitle('list-checks', 'Relatório da limpeza', el('span', { class: 'count' }, fmtB(r.freed) + ' liberados')),
        el('div', { class: 'rows' }, r.report.map(x => el('div', { class: 'row' }, icon(x.freed ? 'circle-check' : 'circle-alert', 15), el('span', { class: 'grow' }, x.name), el('b', {}, fmtB(x.freed))))),
        el('p', { class: 'small dim' }, 'Arquivos em uso por algum programa são pulados e ficam para a próxima limpeza.')));
      await scan(); await hist();
    });
  };
  root.append(head('trash-2', 'Limpeza', 'Libera espaço removendo o que o Windows e os programas não precisam mais: temporários, caches, Lixeira e relatórios de erro.', scanBtn, cleanBtn),
    report,
    card({ style: { display: 'flex', gap: '28px', alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: '14px' } }, ringBox, bars),
    sectionTitle('O que limpar'), card({ style: { padding: 0 } }, list),
    sectionTitle('Limpezas anteriores'), card({ style: { padding: 0 } }, histBox));
  data = S.clean || null; if (data) render(); else bars.append(el('div', { class: 'loadline' }, el('span', { class: 'spin' }), 'Analisando os arquivos…'));
  scan().catch(e => { bars.replaceChildren(); toast(errMsg(e), 'bad'); }); hist();
};

// ───────────── Inicialização ─────────────
PAGES.inicializacao = async root => {
  const hist = await api('startup:history').catch(() => []);
  let items = [];
  const LOC = { HKCU: 'Usuário', HKLM: 'Todos os usuários', HKLM32: 'Todos os usuários', FOLDERUSER: 'Pasta (usuário)', FOLDERALL: 'Pasta (todos)' };
  const count = el('span', { class: 'count' }); const list = el('div', { class: 'rows' }); const histBox = el('div', { class: 'rows' });
  const drawHist = h => histBox.replaceChildren(...(h.length ? h.slice(0, 15).map(x => el('div', { class: 'row' }, icon(x.enabled ? 'power' : 'circle-x', 15), el('span', { class: 'grow' }, el('b', {}, x.name), el('span', { class: 'muted' }, x.enabled ? ' foi ativado' : ' foi desativado')), el('span', { class: 'small dim' }, fmtDate(x.at)))) : [empty('history', 'Nenhuma mudança feita pelo AfinaPC ainda.')]));
  function render() {
    count.textContent = tf`${items.filter(i => i.enabled).length} ativos · ${items.filter(i => !i.enabled).length} desativados`;
    list.replaceChildren(...(items.length ? items.map(i => el('div', { class: 'row hl' },
      el('span', { class: 'logo', style: { background: hashColor(i.name), width: '32px', height: '32px', fontSize: '12px' } }, initials(i.name)),
      el('div', { class: 'grow' }, el('b', {}, i.name), el('div', { class: 'sub mono' }, i.cmd)),
      el('span', { class: 'tag' }, LOC[i.loc] || i.loc),
      sw(i.enabled, async b => { b.disabled = true; const ok = await safe(() => api('startup:toggle', i.loc, i.name, !i.enabled)); if (ok) { i.enabled = !i.enabled; toast(tf`${i.name} ${tr(i.enabled ? 'ativado' : 'desativado')} na inicialização.`); drawHist(await api('startup:history').catch(() => [])); } render(); }))) : [empty('power', 'Nenhum programa na inicialização (ou disponível só no Windows).')]));
  }
  root.append(head('power', 'Inicialização', 'Programas que abrem junto com o Windows. Desativar não desinstala nada e dá para religar quando quiser.', count, btn('Atualizar', '', () => { drop('startup:list'); go('inicializacao'); }, 'refresh-cw')),
    card({ style: { padding: 0 } }, list),
    el('p', { class: 'small dim' }, 'Funciona como o Gerenciador de Tarefas: a entrada continua lá e só deixa de ser executada. Para ver o impacto de cada programa no tempo de boot, use a aba Inicializar do Gerenciador de Tarefas.'),
    sectionTitle('Histórico de alterações'), card({ style: { padding: 0 } }, histBox));
  live('startup:list', list, l => { items = l; render(); }); drawHist(hist);
};

// ───────────── Ferramentas (central) ─────────────
PAGES.ferramentas = async root => {
  root.append(head('wand-sparkles', 'Ferramentas', 'Utilitários de teste e diagnóstico. Tudo roda no próprio PC.'),
    el('div', { class: 'grid three' }, TOOLS.map(([id, l, ic, d]) => el('button', { class: 'card hover toolcard', onclick: () => go(id) }, el('div', { class: 'tico' }, icon(ic, 24)), el('b', {}, l), el('span', {}, d)))));
};

// ───────────── Teste do mouse ─────────────
PAGES.tmouse = async root => {
  const art = el('div', { class: 'mouse-art' }, el('i', { class: 'l' }), el('i', { class: 'r' }), el('i', { class: 'm' }), el('i', { class: 'b4' }), el('i', { class: 'b5' }));
  const map = { 0: '.l', 1: '.m', 2: '.r', 3: '.b4', 4: '.b5' };
  const st = { clicks: [0, 0, 0, 0, 0], wheel: 0, hz: 0, maxHz: 0, lastDown: 0, dbl: '—' };
  const info = el('dl', { class: 'kv' });
  const pad = el('div', { class: 'pad', tabindex: 0 }, el('div', { style: { textAlign: 'center' } }, icon('mouse-pointer-click', 28), el('div', {}, 'Mova o mouse rápido aqui dentro, clique e role a rodinha')));
  let evts = [];
  const paint = () => info.replaceChildren(...[['Taxa de atualização', st.hz ? `${st.hz} Hz (máx. ${st.maxHz} Hz)` : 'mova o mouse dentro da área'], ['Esquerdo', st.clicks[0]], ['Direito', st.clicks[2]], ['Meio', st.clicks[1]], ['Lateral 4 / 5', `${st.clicks[3]} / ${st.clicks[4]}`], ['Rodinha', st.wheel], ['Intervalo do duplo clique', st.dbl]].flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))]));
  pad.addEventListener('pointermove', e => { const l = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; for (const c of l) evts.push(c.timeStamp); const now = performance.now(); evts = evts.filter(t => now - t < 1000); });
  const timer = setInterval(() => { const n = evts.filter(t => performance.now() - t < 1000).length; st.hz = n; if (n > st.maxHz) st.maxHz = n; paint(); }, 500);
  S.cleanups.push(() => clearInterval(timer));
  pad.addEventListener('mousedown', e => { e.preventDefault(); if (st.clicks[e.button] !== undefined) st.clicks[e.button]++; const q = art.querySelector(map[e.button]); if (q) q.classList.add('on'); if (e.button === 0) { const now = performance.now(); if (st.lastDown && now - st.lastDown < 500) st.dbl = Math.round(now - st.lastDown) + ' ms'; st.lastDown = now; } paint(); });
  pad.addEventListener('mouseup', e => { const q = art.querySelector(map[e.button]); if (q) q.classList.remove('on'); });
  pad.addEventListener('contextmenu', e => e.preventDefault()); pad.addEventListener('auxclick', e => e.preventDefault());
  pad.addEventListener('wheel', e => { e.preventDefault(); st.wheel += e.deltaY > 0 ? 1 : -1; paint(); }, { passive: false });
  root.append(head('mouse-pointer-click', 'Teste do mouse', 'Confere botões, rodinha, duplo clique e a taxa de atualização (polling) do mouse.', btn('Zerar', '', () => { st.clicks = [0, 0, 0, 0, 0]; st.wheel = 0; st.maxHz = 0; st.dbl = '—'; paint(); }, 'rotate-ccw')),
    el('div', { class: 'mousebox' }, card({}, art), el('div', {}, pad, card({ style: { marginTop: '14px' } }, info))),
    el('p', { class: 'small dim' }, 'A taxa medida fica limitada em alguns PCs; mouses de 1000 Hz costumam aparecer entre 500 e 1000.'));
  paint();
};

// ───────────── Teste de monitor ─────────────
function exitFs() { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
function motionTest(o) {
  const wrap = el('div', { class: 'fs-test' }), cv = el('canvas'); wrap.append(cv); document.body.append(wrap);
  if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
  const ctx = cv.getContext('2d');
  const speeds = [240, 480, 720, 960, 1440, 1920, 2880];
  const st = { speed: o.speed, bg: o.bg, obj: o.obj, count: o.count, x: 0, lanes: [0, 0, 0], n: 0 };
  let w = 0, h = 0, raf = 0, last = 0; const dts = []; let dropped = 0;
  const stars = Array.from({ length: 220 }, () => [Math.random(), Math.random(), Math.random() * 1.6 + .4]);
  const fit = () => { w = cv.width = window.innerWidth; h = cv.height = window.innerHeight; };
  fit(); window.addEventListener('resize', fit);
  const BG = ['cinza', 'preto', 'branco', 'estrelas'];
  function drawBg() { ctx.fillStyle = { cinza: '#7f7f7f', preto: '#000', branco: '#fff', estrelas: '#05070c' }[st.bg]; ctx.fillRect(0, 0, w, h); if (st.bg === 'estrelas') { ctx.fillStyle = '#fff'; for (const [sx, sy, r] of stars) { ctx.beginPath(); ctx.arc(sx * w, sy * h, r, 0, 7); ctx.fill(); } } }
  function drawObj(x, y) { const bw = 140, bh = Math.min(110, h / 4 - 30); if (st.obj === 'faixas') { ctx.fillStyle = '#d6d6d6'; ctx.fillRect(x, y, bw, bh); ctx.fillStyle = '#111'; for (let i = 0; i < 4; i++) ctx.fillRect(x + 14 + i * 32, y + 14, 14, bh - 28); } else { ctx.fillStyle = '#F052A2'; ctx.fillRect(x, y, bw, bh); ctx.fillStyle = '#4a0f2e'; ctx.fillRect(x + bw / 2 - 6, y, 12, bh); } }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = last ? (t - last) / 1000 : 0; last = t;
    if (dt > 0) { dts.push(dt); if (dts.length > 240) dts.shift(); }
    const sorted = dts.slice().sort((a, b) => a - b); const med = sorted.length ? sorted[sorted.length >> 1] : 1 / 60;
    if (dt > med * 1.6 && dts.length > 30) dropped++;
    st.x = (st.x + st.speed * dt) % (w + 160); st.n++;
    st.lanes[0] = st.x; if (st.n % 2 === 0) st.lanes[1] = st.x; if (st.n % 4 === 0) st.lanes[2] = st.x;
    drawBg();
    const labels = ['Todos os quadros', '1/2 dos quadros', '1/4 dos quadros']; const laneH = h / 3.4;
    for (let l = 0; l < 3; l++) { const y = 70 + l * laneH; ctx.fillStyle = st.bg === 'branco' ? '#222' : '#ddd'; ctx.font = '600 14px Inter, Segoe UI'; ctx.fillText(labels[l], 20, y - 8); const gap = (w + 160) / st.count; for (let k = 0; k < st.count; k++) drawObj(((st.lanes[l] + k * gap) % (w + 160)) - 150, y); }
    const fps = med ? 1 / med : 0; const avg = dts.length ? dts.length / dts.reduce((a, b) => a + b, 0) : 0;
    ctx.fillStyle = st.bg === 'branco' ? '#000' : '#fff'; ctx.font = '600 15px Consolas, monospace';
    [tf`Quadros/s: ${avg.toFixed(1)}   Taxa estimada: ${Math.round(fps)} Hz`, tf`Velocidade: ${st.speed} px/s   Pixels por quadro: ${(st.speed / (fps || 60)).toFixed(1)}`, tf`Quadros perdidos: ${dropped}`, 'Esc sai · ↑/↓ velocidade · B fundo · O objeto · N quantidade'].forEach((s, i) => ctx.fillText(s, 20, h - 90 + i * 20));
  }
  function key(e) {
    if (e.key === 'Escape') return end();
    if (e.key === 'ArrowUp') st.speed = speeds[Math.min(speeds.length - 1, speeds.indexOf(st.speed) + 1)] || 960;
    if (e.key === 'ArrowDown') st.speed = speeds[Math.max(0, speeds.indexOf(st.speed) - 1)] || 960;
    if (/^b$/i.test(e.key)) st.bg = BG[(BG.indexOf(st.bg) + 1) % BG.length];
    if (/^o$/i.test(e.key)) st.obj = st.obj === 'faixas' ? 'bloco' : 'faixas';
    if (/^n$/i.test(e.key)) st.count = st.count % 4 + 1;
    if (/^[bon]$/i.test(e.key) || e.key.startsWith('Arrow')) dropped = 0;
  }
  function end() { cancelAnimationFrame(raf); window.removeEventListener('keydown', key); window.removeEventListener('resize', fit); document.removeEventListener('fullscreenchange', fsch); wrap.remove(); exitFs(); }
  function fsch() { if (!document.fullscreenElement) end(); }
  window.addEventListener('keydown', key); setTimeout(() => document.addEventListener('fullscreenchange', fsch), 500); wrap.addEventListener('click', end);
  raf = requestAnimationFrame(frame);
}
function colorTest(kind) {
  const steps = kind === 'luz' ? ['#000000'] : ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#808080', '#404040', '#c0c0c0', 'ramp'];
  let i = 0;
  const wrap = el('div', { class: 'fs-test' }); const hint = el('div', { style: { position: 'absolute', bottom: '20px', left: '50%', transform: 'translateX(-50%)', color: '#888', font: '13px Inter, Segoe UI', transition: 'opacity 1s' } }, kind === 'luz' ? 'Tela preta: procure clarões nos cantos. Esc sai.' : 'Clique ou aperte espaço para trocar a cor · Esc sai');
  wrap.append(hint); document.body.append(wrap);
  if (wrap.requestFullscreen) wrap.requestFullscreen().catch(() => {});
  const paint = () => { const s = steps[i]; wrap.style.background = s === 'ramp' ? 'linear-gradient(90deg,#000 0%,#000 5%,#050505 10%,#0a0a0a 20%,#101010 30%,#181818 40%,#202020 55%,#303030 70%,#404040 85%,#505050 100%)' : s; };
  const next = () => { i = (i + 1) % steps.length; paint(); };
  function key(e) { if (e.key === 'Escape') end(); else if (e.key === ' ' || e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') { i = (i - 1 + steps.length) % steps.length; paint(); } }
  function end() { window.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fsch); wrap.remove(); exitFs(); }
  function fsch() { if (!document.fullscreenElement) end(); }
  wrap.addEventListener('click', next); window.addEventListener('keydown', key);
  setTimeout(() => { document.addEventListener('fullscreenchange', fsch); hint.style.opacity = '0'; }, 2500);
  paint();
}
PAGES.tmonitor = async root => {
  const hw = await S.hw;
  const o = { speed: 960, bg: 'cinza', obj: 'faixas', count: 2 };
  const sel = (key, opts) => el('select', { class: 'select', onchange: e => { o[key] = isNaN(e.target.value) ? e.target.value : Number(e.target.value); } }, opts.map(([v, l]) => el('option', { value: v, selected: o[key] === v }, l)));
  const field = (l, c) => el('label', { style: { display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12.5px', color: 'var(--muted)', fontWeight: 600 } }, l, c);
  root.append(head('monitor-check', 'Teste de monitor', 'Movimento em tela cheia (ghosting, borrão, suavidade), pixels mortos e vazamento de luz. Tudo local.'),
    card({ style: { marginBottom: '14px' } }, cardTitle('monitor', 'Seus monitores'),
      [].concat(hw.gpus || []).map(g => el('div', { class: 'row', style: { padding: '8px 0' } }, icon('monitor', 18), el('div', { class: 'grow' }, el('b', {}, g.name), el('div', { class: 'sub' }, g.w ? `${g.w}×${g.h} @ ${g.hz} Hz` : '')))),
      el('p', { class: 'small dim' }, 'Abaixo do máximo? Ative "Monitor na taxa de atualização máxima" na página GPU.')),
    card({ style: { marginBottom: '14px' } }, cardTitle('activity', 'Teste de movimento'),
      el('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))', gap: '12px', margin: '4px 0 16px' } },
        field('Velocidade', sel('speed', [[480, '480 px/s'], [720, '720 px/s'], [960, '960 px/s'], [1440, '1440 px/s'], [1920, '1920 px/s']])), field('Objeto', sel('obj', [['faixas', 'Bloco com faixas'], ['bloco', 'Bloco liso']])),
        field('Fundo', sel('bg', [['cinza', 'Cinza'], ['preto', 'Preto'], ['branco', 'Branco'], ['estrelas', 'Estrelas']])), field('Quantidade por faixa', sel('count', [[1, '1'], [2, '2'], [3, '3'], [4, '4']]))),
      btn('Iniciar teste em tela cheia', 'primary', () => motionTest({ ...o }), 'play')),
    el('div', { class: 'grid two' },
      card({}, cardTitle('scan-line', 'Pixels mortos e uniformidade'), el('p', { class: 'small muted' }, 'Cores sólidas para achar pixels mortos ou travados, cinzas para manchas e retenção, degradê escuro para ver esmagamento de pretos.'), btn('Abrir em tela cheia', '', () => colorTest('pixels'), 'external-link')),
      card({}, cardTitle('sun', 'Vazamento de luz'), el('p', { class: 'small muted' }, 'Tela preta total para achar clarões nos cantos (backlight bleed) e IPS glow. Faça no escuro, com brilho no máximo.'), btn('Abrir em tela cheia', '', () => colorTest('luz'), 'external-link'))),
    card({ style: { marginTop: '14px' } }, cardTitle('info', 'Como ler o resultado'), el('ul', { class: 'small muted', style: { margin: '0', paddingLeft: '18px', lineHeight: '1.8' } },
      el('li', {}, 'Quadros/s igual aos Hz do monitor: o teste está sincronizado.'), el('li', {}, 'Rastro escuro atrás do objeto é ghosting; contorno claro/colorido é overshoot.'),
      el('li', {}, 'Pixels por quadro = velocidade ÷ quadros por segundo. Quanto menor, mais suave.'), el('li', {}, 'As faixas 1/2 e 1/4 mostram o mesmo movimento com menos quadros.'),
      el('li', {}, 'Quadros perdidos acima de zero com o PC parado indicam travadas (stutter).'))));
};

// ───────────── Teste de velocidade ─────────────
PAGES.tvel = async root => {
  const CF = 'https://speed.cloudflare.com';
  const hist = (() => { try { return JSON.parse(localStorage.getItem('afina-speed') || '[]'); } catch { return []; } })();
  const T = {}; const tile = (k, ic, label, unit) => { const v = el('span', {}, '—'); T[k] = v; return el('div', { class: 'tile' }, el('div', { class: 'k' }, icon(ic, 14), label), el('div', { class: 'v' }, v, el('small', {}, ' ' + unit))); };
  const status = el('p', { class: 'muted', style: { marginTop: 0 } }, 'Clique em INICIAR. O teste dura cerca de 25 segundos e usa bastante banda; pause downloads e streaming.');
  const histBox = el('div', { class: 'rows' });
  const start = el('button', { class: 'speedbtn' }, 'INICIAR');
  const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  async function pingOnce() { const t = performance.now(); await fetch(`${CF}/__down?bytes=0&r=${Math.random()}`, { cache: 'no-store' }); return performance.now() - t; }
  async function download(sec) {
    let bytes = 0; const t0 = performance.now(); const ac = new AbortController(); const loaded = [];
    const pinger = (async () => { while (performance.now() - t0 < sec * 1000) { try { loaded.push(await pingOnce()); } catch { /* ignora */ } await new Promise(r => setTimeout(r, 400)); } })();
    const worker = async () => { while (performance.now() - t0 < sec * 1000) { try { const r = await fetch(`${CF}/__down?bytes=25000000&r=${Math.random()}`, { cache: 'no-store', signal: ac.signal }); const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; bytes += value.length; T.down.textContent = nf1.format(bytes * 8 / ((performance.now() - t0) / 1000) / 1e6); if (performance.now() - t0 > sec * 1000) { ac.abort(); break; } } } catch { break; } } };
    await Promise.all([worker(), worker(), worker(), worker()]); ac.abort(); await pinger;
    return { mbps: bytes * 8 / ((performance.now() - t0) / 1000) / 1e6, loaded: median(loaded) };
  }
  async function upload(sec) {
    const blob = new Uint8Array(4 * 1024 * 1024); for (let i = 0; i < blob.length; i += 65536) crypto.getRandomValues(blob.subarray(i, i + 65536));
    let done = 0; const t0 = performance.now(); const inflight = {};
    const one = id => new Promise(res => { const x = new XMLHttpRequest(); x.open('POST', `${CF}/__up`); x.upload.onprogress = e => { inflight[id] = e.loaded; const tot = done + Object.values(inflight).reduce((a, b) => a + b, 0); T.up.textContent = nf1.format(tot * 8 / ((performance.now() - t0) / 1000) / 1e6); }; x.onloadend = () => { done += inflight[id] || 0; delete inflight[id]; res(); }; x.send(blob); });
    const worker = async w => { let k = 0; while (performance.now() - t0 < sec * 1000) await one(w + ':' + k++); };
    await Promise.all([worker('a'), worker('b'), worker('c')]);
    return done * 8 / ((performance.now() - t0) / 1000) / 1e6;
  }
  const renderHist = () => histBox.replaceChildren(...(hist.length ? hist.slice(0, 10).map(h => el('div', { class: 'row hl' }, icon('wifi', 16), el('span', { class: 'grow small muted' }, fmtDate(h.at)), el('span', {}, `↓ ${nf1.format(h.down)} Mbps`), el('span', {}, `↑ ${nf1.format(h.up)} Mbps`), el('span', {}, `ping ${nf0.format(h.ping)} ms`), el('span', { class: 'muted' }, `jitter ${nf1.format(h.jitter)} ms`))) : [empty('wifi', 'Nenhum teste feito ainda.')]));
  start.onclick = () => track(async () => {
    start.disabled = true; Object.values(T).forEach(v => { v.textContent = '—'; });
    try {
      status.textContent = 'Medindo ping…'; start.textContent = 'PING';
      const ps = []; for (let i = 0; i < 12; i++) ps.push(await pingOnce());
      ps.shift(); const p = median(ps); const jit = ps.slice(1).reduce((a, x, i) => a + Math.abs(x - ps[i]), 0) / (ps.length - 1);
      T.ping.textContent = nf0.format(p); T.jitter.textContent = nf1.format(jit);
      status.textContent = 'Medindo download…'; start.textContent = '↓';
      const d = await download(9); T.down.textContent = nf1.format(d.mbps); T.loaded.textContent = nf0.format(d.loaded);
      status.textContent = 'Medindo upload…'; start.textContent = '↑';
      const u = await upload(8); T.up.textContent = nf1.format(u);
      hist.unshift({ at: new Date().toISOString(), down: d.mbps, up: u, ping: p, jitter: jit, loaded: d.loaded });
      try { localStorage.setItem('afina-speed', JSON.stringify(hist.slice(0, 30))); } catch { /* ignora */ }
      renderHist(); status.textContent = 'Concluído.'; toast('Teste de velocidade concluído.');
    } catch (e) { status.textContent = 'Não foi possível completar o teste: ' + errMsg(e); }
    start.disabled = false; start.textContent = 'INICIAR';
  });
  root.append(head('wifi', 'Teste de velocidade', 'Download, upload, ping, variação (jitter) e ping com a conexão carregada, nos servidores públicos de teste da Cloudflare.'),
    card({ style: { display: 'flex', gap: '34px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px' } }, el('div', { style: { padding: '10px' } }, start), el('div', { style: { flex: 1, minWidth: '300px' } }, status,
      el('div', { class: 'tiles' }, tile('down', 'download', 'Download', 'Mbps'), tile('up', 'upload', 'Upload', 'Mbps'), tile('ping', 'timer', 'Ping', 'ms'), tile('jitter', 'activity', 'Jitter', 'ms'), tile('loaded', 'gauge', 'Ping sob carga', 'ms')))),
    sectionTitle('Resultados anteriores'), card({ style: { padding: 0 } }, histBox),
    el('p', { class: 'small dim' }, 'Servidores: speed.cloudflare.com. O AfinaPC não guarda nem envia seus resultados para lugar nenhum; o histórico fica só neste PC.'));
  renderHist();
};

// ───────────── Perda de pacotes ─────────────
PAGES.pacotes = async root => {
  let target = 'cloudflare', prof = '15,10', lastRes = null;
  const T = {}; const tile = (k, ic, label, unit) => { const v = el('span', {}, '—'); T[k] = v; return el('div', { class: 'tile' }, el('div', { class: 'k' }, icon(ic, 14), label), el('div', { class: 'v' }, v, el('small', {}, ' ' + unit))); };
  const cv = el('canvas', { class: 'chart' }); const prog = el('i', { style: { width: '0%' } }); const routeBox = el('div', { class: 'rows' });
  function draw(pk) {
    const dpr = window.devicePixelRatio || 1; const W = cv.clientWidth || 800, H = cv.clientHeight || 220; cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext('2d'); c.scale(dpr, dpr); c.clearRect(0, 0, W, H);
    const cs = getComputedStyle(document.documentElement); const col = n => cs.getPropertyValue(n).trim();
    const max = Math.max(230, ...pk.map(p => p.ms)); const L = 36, B = 20, ch = H - B - 8;
    c.fillStyle = col('--dim'); c.font = '11px Inter, Segoe UI';
    [0, max / 2, max].forEach(v => { const y = 8 + ch - ch * v / max; c.fillText(String(Math.round(v)), 4, y + 4); });
    const y200 = 8 + ch - ch * 200 / max; c.strokeStyle = col('--warn'); c.setLineDash([4, 4]); c.beginPath(); c.moveTo(L, y200); c.lineTo(W, y200); c.stroke(); c.setLineDash([]);
    c.fillStyle = col('--warn'); c.fillText('limite aceitável 200 ms', L + 4, y200 - 4);
    const bw = Math.max(1, (W - L) / Math.max(1, pk.length));
    pk.forEach((p, i) => { const lost = p.ms < 0; const v = lost ? max : p.ms; c.fillStyle = lost ? col('--bad') : p.ms > 200 ? col('--warn') : col('--accent'); const hh = Math.max(2, ch * v / max); c.fillRect(L + i * bw, 8 + ch - hh, Math.max(1, bw - 1), hh); });
    c.fillStyle = col('--dim'); c.fillText(tr('pacotes ao longo do teste · cor do tema = ok · laranja = atrasado · vermelho = perdido'), L, H - 4);
  }
  root.addEventListener('back', () => { if (lastRes) draw(lastRes.packets); }); // fora da janela o gráfico não sabe a própria largura
  const startBtn = btn('Iniciar teste', 'primary', null, 'play');
  startBtn.onclick = () => busy(startBtn, async () => {
    const [rate, secs] = prof.split(',').map(Number);
    const t0 = Date.now(); const iv = setInterval(() => { prog.style.width = Math.min(100, (Date.now() - t0) / (secs * 10 + 25)) + '%'; }, 200);
    const r = await safe(() => api('net:packets', target, rate, secs)); clearInterval(iv); prog.style.width = '100%';
    if (!r) return;
    lastRes = r; const pk = r.packets; const ok = pk.filter(p => p.ms >= 0);
    const lost = pk.length - ok.length, late = ok.filter(p => p.ms > 200).length;
    const avg = ok.length ? ok.reduce((a, p) => a + p.ms, 0) / ok.length : 0;
    const jit = ok.length > 1 ? ok.slice(1).reduce((a, p, i) => a + Math.abs(p.ms - ok[i].ms), 0) / (ok.length - 1) : 0;
    T.loss.textContent = pk.length ? nf1.format(100 * lost / pk.length) : '—'; T.late.textContent = pk.length ? nf1.format(100 * late / pk.length) : '—'; T.avg.textContent = nf1.format(avg); T.jit.textContent = nf1.format(jit);
    draw(pk);
  });
  const routeBtn = btn('Analisar rota', '', null, 'route');
  routeBtn.onclick = () => busy(routeBtn, async () => {
    routeBox.replaceChildren(el('div', { class: 'row muted' }, el('span', { class: 'spin' }), ' Descobrindo a rota e testando cada salto (cerca de 40 s)…'));
    const r = await safe(() => api('net:route', target), null, routeBox); if (!r) return;
    routeBox.replaceChildren(el('div', { class: 'row th' }, el('span', { style: { width: '50px' } }, 'Salto'), el('span', { class: 'grow' }, 'Endereço'), el('span', { style: { width: '90px' } }, 'Perda'), el('span', { style: { width: '90px' } }, 'Média')),
      ...r.map(h => { const loss = h.sent ? 100 * h.lost / h.sent : 0; return el('div', { class: 'row hl' }, el('span', { style: { width: '50px' } }, h.hop), el('span', { class: 'grow mono' }, h.ip), el('span', { style: { width: '90px', color: loss > 5 ? 'var(--bad)' : loss > 0 ? 'var(--warn)' : '' } }, nf0.format(loss) + '%'), el('span', { style: { width: '90px' } }, h.avg ? nf1.format(h.avg) + ' ms' : '—')); }));
    if (!r.length) routeBox.append(empty('route', 'Não foi possível traçar a rota.'));
  });
  const exportBtn = btn('Exportar CSV', '', () => { if (!lastRes) return toast('Faça um teste primeiro.', 'warn'); const csv = 'pacote,latencia_ms\n' + lastRes.packets.map(p => `${p.i},${p.ms < 0 ? 'perdido' : p.ms}`).join('\n'); el('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'perda-de-pacotes.csv' }).click(); }, 'file-down');
  root.append(head('activity', 'Perda de pacotes', 'Envia pacotes pequenos no ritmo de um jogo ou chamada e mede quantos se perdem, quantos chegam atrasados, a latência e a variação.'),
    card({ style: { marginBottom: '14px' } },
      el('div', { class: 'row-tools' }, el('select', { class: 'select', onchange: e => { target = e.target.value; } }, [['cloudflare', 'Cloudflare (1.1.1.1)'], ['google', 'Google (8.8.8.8)'], ['quad9', 'Quad9 (9.9.9.9)']].map(([v, l]) => el('option', { value: v }, l))),
        el('select', { class: 'select', onchange: e => { prof = e.target.value; } }, [['15,10', 'Padrão · 15 pacotes/s por 10 s'], ['30,15', 'Jogo competitivo · 30 pacotes/s por 15 s'], ['50,20', 'Pesado · 50 pacotes/s por 20 s']].map(([v, l]) => el('option', { value: v }, l))), startBtn, exportBtn),
      el('div', { class: 'bar', style: { height: '4px', marginBottom: '14px' } }, prog),
      el('div', { class: 'tiles', style: { marginBottom: '10px' } }, tile('loss', 'circle-x', 'Perda de pacotes', '%'), tile('late', 'clock', 'Atrasados (>200 ms)', '%'), tile('avg', 'timer', 'Latência média', 'ms'), tile('jit', 'activity', 'Variação (jitter)', 'ms')), cv),
    card({ style: { padding: 0 } }, el('div', { style: { display: 'flex', alignItems: 'center', padding: '16px 20px', gap: '12px' } }, el('div', { style: { flex: 1 } }, el('b', { style: { fontSize: '15px' } }, 'Onde está a perda?'), el('p', { class: 'small muted', style: { margin: '4px 0 0' } }, 'Testa cada roteador entre você e o destino. Perda que aparece num salto e continua até o fim é real; perda só num salto do meio é o roteador ignorando ping, o que é normal.')), routeBtn), routeBox),
    el('p', { class: 'small dim' }, 'Os pacotes são pings (ICMP) enviados pelo próprio Windows; nada passa por servidores do AfinaPC.'));
  requestAnimationFrame(() => draw([]));
};

// ───────────── Comparar placas ─────────────
PAGES.placas = async root => {
  const list = (await api('gpus:list')).slice().sort((a, b) => b.score - a.score);
  const norm = s => s.toLowerCase().replace(/nvidia|geforce|amd|radeon|intel\(r\)|intel|\(tm\)|\(r\)|graphics/g, '').replace(/[^a-z0-9]/g, '');
  const find = name => { const n = norm(name || ''); if (!n) return null; return list.find(g => norm(g.name) === n) || list.filter(g => n.includes(norm(g.name)) && norm(g.name).length > 3).sort((x, y) => norm(y.name).length - norm(x.name).length)[0] || null; };
  const mine = find(([].concat((await S.hw).gpus || [])[0] || {}).name);
  let A = mine || list.find(g => g.name === 'GeForce RTX 4060'), B = list.find(g => g.name !== A.name && g.score <= A.score) || list[1];
  const dl = el('datalist', { id: 'gpulist' }, list.map(g => el('option', { value: g.name })));
  const inA = el('input', { class: 'input', list: 'gpulist', value: A.name, style: { width: '100%', marginTop: '6px' } }), inB = el('input', { class: 'input', list: 'gpulist', value: B.name, style: { width: '100%', marginTop: '6px' } });
  const verdict = el('div'), bars = el('div');
  function render() {
    const ratio = A.score / B.score; const pct = Math.round((ratio - 1) * 100); const top = list[0].score;
    const txt = Math.abs(pct) < 2 ? tf`A ${A.name} é tão rápida quanto a ${B.name}.` : pct > 0 ? tf`A ${A.name} é cerca de ${pct}% mais rápida que a ${B.name}.` : tf`A ${A.name} é cerca de ${Math.round((1 / ratio - 1) * 100)}% mais lenta que a ${B.name}.`;
    verdict.replaceChildren(cardTitle('scale', txt),
      el('div', { class: 'cmpbar a' }, el('span', { class: 'nm' }, A.name), el('span', { class: 'tr' }, el('i', { style: { width: '100%' } })), el('span', { class: 'pc' }, '100%')),
      el('div', { class: 'cmpbar b' }, el('span', { class: 'nm' }, B.name), el('span', { class: 'tr' }, el('i', { style: { width: Math.min(100, 100 * B.score / A.score) + '%' } })), el('span', { class: 'pc' }, Math.round(100 * B.score / A.score) + '%')),
      el('p', { class: 'small dim' }, tf`Porcentagens em relação à placa A. Na lista: A vale ${Math.round(100 * A.score / top)}% e B ${Math.round(100 * B.score / top)}% da ${list[0].name}.`));
    bars.replaceChildren(...list.map(g => el('div', { class: 'cmpbar' + (g === A ? ' a' : g === B ? ' b' : '') }, el('span', { class: 'nm' }, g.name), el('span', { class: 'tr' }, el('i', { style: { width: (100 * g.score / top) + '%' } })), el('span', { class: 'pc' }, Math.round(100 * g.score / A.score) + '%'))));
  }
  const pick = (inp, setter) => inp.addEventListener('change', () => { const g = list.find(x => x.name.toLowerCase() === inp.value.toLowerCase()); if (g) { setter(g); render(); } else toast('Placa não encontrada na lista.', 'warn'); });
  pick(inA, g => { A = g; }); pick(inB, g => { B = g; });
  root.append(head('chart-column', 'Comparar placas de vídeo', 'Veja o quanto uma placa é mais rápida que outra. A lista fica dentro do app: nada é consultado na internet.'), dl,
    card({ style: { marginBottom: '14px' } }, el('div', { class: 'grid two' }, el('label', {}, el('b', {}, 'Placa A'), inA), el('label', {}, el('b', {}, 'Placa B'), inB)),
      el('div', { style: { display: 'flex', alignItems: 'center', marginTop: '12px', gap: '10px' } }, el('span', { class: 'small muted', style: { flex: 1 } }, mine ? 'Placa do seu PC: ' + mine.name : 'Não reconheci a placa deste PC na lista.'), mine ? btn('Usar a minha placa como A', 'sm', () => { A = mine; inA.value = mine.name; render(); }, 'monitor') : null)),
    card({ style: { marginBottom: '14px' } }, verdict),
    card({}, cardTitle('chart-column', 'Desempenho relativo'), el('p', { class: 'small dim' }, 'Estimativas de desempenho em jogos, não resultados de teste. Servem para uma ideia geral. A placa A vale 100%. O arquivo data/gpus.json pode ser editado para corrigir ou acrescentar placas.'), bars));
  render();
};

// ───────────── Defender e IA ─────────────
PAGES.defia = root => {
  const seen = seenTweaks('ai'); let ai = [], touched = false;
  const count = el('span', { class: 'count' }), rows = el('div'), defBox = el('div');
  const allBtn = btn('Remover toda a IA', 'primary', null, 'bot-off');
  allBtn.disabled = true;
  allBtn.onclick = () => busy(allBtn, async () => { const ids = ai.filter(t => !t.on && !t.unavailable && !['ai_apps', 'ai_chrome', 'ai_brave'].includes(t.id)).map(t => t.id); if (!ids.length) return toast('Os bloqueios de IA já estão ativos.'); if (!(await confirmBox('Remover a IA do Windows', tf`${ids.length} bloqueio(s) serão aplicados por política. Dá para desfazer em Restauração.`, 'Aplicar'))) return; const r = await safe(() => api('tweaks:apply', ids)); if (r) summarize(r); refresh('defia'); });
  const defCard = st => st ? card({ style: { marginBottom: '14px' } }, cardTitle('shield-check', 'Liberar o AfinaPC no antivírus', el('span', { class: 'tag ' + (st.excluded ? 'ok' : '') }, st.excluded ? 'Liberado' : 'Não liberado')),
    el('p', { class: 'small muted' }, 'Alguns antivírus bloqueiam mudanças de registro e serviços feitas por otimizadores. Esta opção adiciona só a pasta do AfinaPC às exclusões do Microsoft Defender; o app nunca desliga nem contorna a proteção.'),
    st.av.length ? el('p', { class: 'small' }, tf`Antivírus registrado(s): ${st.av.join(', ')}`) : null, el('p', { class: 'small dim mono' }, tf`Pasta: ${st.dir}`),
    el('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } },
      btn(st.excluded ? 'Remover a liberação' : 'Liberar no Defender', st.excluded ? '' : 'primary', async e => { if (!st.excluded && !(await confirmBox('Liberar no Defender', 'A pasta do AfinaPC deixará de ser verificada pelo Microsoft Defender. Continuar?', 'Liberar'))) return; await busy(e.currentTarget, () => safe(() => api('def:allow', !st.excluded), st.excluded ? 'Liberação removida.' : 'Pasta liberada no Defender.')); refresh('defia'); }, 'shield'),
      btn('Copiar caminho do app', '', () => safe(() => api('shell:copy', st.exe), 'Caminho copiado.'), 'copy'), btn('Abrir pasta do app', '', () => api('shell:openApp'), 'folder-open'))) : el('div', { class: 'banner' }, icon('triangle-alert'), 'Não foi possível consultar o Defender.');
  root.append(head('shield-check', 'Defender e IA', 'Libere o AfinaPC no antivírus e desligue os recursos de IA do Windows.'), defBox,
    card({ style: { marginBottom: '14px' } }, cardTitle('bot-off', 'Remover a IA do Windows', count),
      el('p', { class: 'small muted' }, 'Desliga por política o Copilot, o Recall, o Clique para Fazer e a IA do Paint, do Bloco de Notas, do Edge e da pesquisa. Tudo fica no histórico e pode ser desfeito em Restauração. A desinstalação dos apps do Copilot fica à parte (não tem desfazer).'),
      el('div', { style: { display: 'flex', gap: '10px' } }, allBtn, btn('Ver na página Windows', '', () => go('windows'), 'app-window'))),
    card({ style: { padding: 0 } }, rows));
  const draw = l => {
    ai = l; allBtn.disabled = false; count.textContent = tf`${ai.filter(t => t.on).length} de ${ai.length} ativos`;
    rows.replaceChildren(...ai.map(t => el('div', { class: 'row hl' }, el('span', { class: 'dot ' + (t.on ? '' : t.unavailable ? 'off' : 'warn') }), el('div', { class: 'grow' }, el('b', {}, t.name), el('div', { class: 'sub' }, t.desc)), el('span', { class: 'small dim' }, stateText(t)),
      sw(t.on, async b => { b.disabled = true; touched = true; if (await toggleTweak(t)) draw(await loadTweaks('ai')); else b.disabled = false; }, t.unavailable))));
  };
  if (seen) draw(seen);
  refreshTweaks('ai', seen, l => { if (!touched) draw(l); }, rows);
  live('def:status', defBox, defCard, null);
};

// ───────────── Check-up ─────────────
PAGES.checkup = async root => {
  const L = {
    disk: ['Espaço livre', 'Mantenha pelo menos 15% livres em cada unidade.', 'hard-drive'], temp: ['Arquivos temporários', 'Limite: 1 GB.', 'trash-2'], recycle: ['Lixeira', 'Limite: 2 GB.', 'trash-2'],
    windowsold: ['Windows.old', 'Cópia da instalação anterior; dá para apagar na Limpeza de Disco do Windows.', 'folder-open'], reboot: ['Reinicialização pendente', '', 'refresh-cw'], ram: ['Memória em uso', 'Limite: 85%.', 'memory-stick'],
    uptime: ['Tempo ligado', 'Reiniciar ao menos uma vez por semana aplica atualizações e libera memória.', 'clock'], restore: ['Último ponto de restauração', '', 'history'], av: ['Antivírus', 'Proteção em tempo real ligada e atualizada.', 'shield-check'],
    firewall: ['Firewall', '', 'shield'], uac: ['Controle de Conta de Usuário (UAC)', '', 'lock'], secureboot: ['Secure Boot', 'A inicialização só carrega sistemas e drivers assinados.', 'lock'], tpm: ['TPM (chip de segurança)', '', 'cpu'],
    activation: ['Ativação do Windows', '', 'app-window'], internet: ['Internet', '', 'wifi'], startup: ['Programas na inicialização', 'Muitos programas na inicialização deixam o Windows lento para ligar. Limite: 12.', 'power'],
    diskhealth: ['Saúde dos discos', '', 'hard-drive'], devices: ['Dispositivos com problema', 'Veja no Gerenciador de Dispositivos (ícone amarelo).', 'cable'], shutdowns: ['Desligamentos inesperados', 'Desligamentos sem aviso: queda de energia, travamento ou superaquecimento.', 'power'],
    crashes: ['Falhas de programas', 'Programas que fecharam com erro nos últimos 7 dias.', 'circle-x'], battery: ['Bateria', '', 'battery'],
    memspeed: ['Velocidade da memória', 'Se estiver abaixo do que está escrito no pente, ligue o XMP ou EXPO na BIOS.', 'gauge'], memkit: ['Pentes de memória', 'Pentes de modelos ou tamanhos diferentes podem limitar a velocidade.', 'memory-stick'],
    memchan: ['Canais de memória', 'Dois canais dão mais desempenho em jogos. Lido pelo nome dos slots.', 'memory-stick'], pcie: ['Conexão da placa de vídeo', 'Menos linhas que o máximo pode ser slot errado ou placa mal encaixada. Em algumas placas AMD o Windows só mostra a ligação interna.', 'circuit-board'],
    virt: ['Virtualização', 'Exigida por WSL, máquinas virtuais e alguns anti-cheats. Liga na BIOS.', 'cpu'],
  };
  const yn = (v, a, b) => v === null || v === undefined ? 'Não disponível' : v ? a : b;
  const VAL = {
    disk: v => v || '—', temp: v => fmtB(v), recycle: v => v ? tf`${fmtB(v.bytes)} em ${v.count} item(ns)` : '—', windowsold: v => v ? 'Existe' : 'Não existe', reboot: v => v ? 'Sim' : 'Não',
    ram: v => v ? `${v.pct}% (${fmtB(v.used)} de ${fmtB(v.total)})` : '—', uptime: v => nf1.format(v) + ' dias', restore: v => v ? `Há ${v.days} dia(s) · ${v.desc}` : 'Nenhum', av: v => v || 'Nenhum encontrado',
    firewall: v => yn(v, 'Ativado em todos os perfis', 'Desligado em algum perfil'), uac: v => yn(v, 'Ativado', 'Desativado'), secureboot: v => yn(v, 'Ativado', 'Desativado'),
    tpm: v => v ? `${v.present ? 'Presente' : 'Ausente'}${v.ready ? ' e pronto' : ''}${v.man ? ' · ' + v.man : ''}` : 'Não disponível', activation: v => yn(v, 'Ativado', 'Não ativado'),
    internet: v => v === null ? 'Sem conexão' : tf`Conectado (${v} ms)`, startup: v => tf`${v} programa(s)`, diskhealth: v => v ? tf`${v.healthy} de ${v.total} saudável(is)` : '—', devices: v => v ? `${v}` : 'Nenhum',
    shutdowns: v => tf`${v} em 30 dias`, crashes: v => v ? tf`${v} em 7 dias` : 'Nenhuma em 7 dias', battery: v => v === null ? 'Sem bateria' : `${v}%`,
    memspeed: v => v ? (v.cur < v.max ? tf`${v.cur} de ${v.max} MT/s` : `${v.cur} MT/s`) : 'Não disponível', memkit: v => yn(v, 'Todos iguais', 'Diferentes'), memchan: v => v ? tf`${v.ch} canal(is), ${v.n} pente(s)` : 'Não disponível',
    pcie: v => v ? tf`${v.cur} de ${v.max} linhas PCIe ${v.gen}.0` : 'Não disponível', virt: v => yn(v, 'Ativado', 'Desativado'),
  };
  const box = card({ style: { padding: 0 } }, empty('heart-pulse', 'Clique em Executar check-up. Leva de 20 a 60 segundos e nada é alterado.'));
  const sumBox = el('div');
  const b = btn('Executar check-up', 'primary', null, 'play');
  b.onclick = () => busy(b, async () => {
    box.replaceChildren(el('div', { style: { padding: '16px 20px' } }, Array.from({ length: 6 }, () => el('div', { class: 'sk sk-line', style: { margin: '14px 0', height: '16px' } }))));
    const r = await safe(() => api('checkup:run'), null, box); if (!r) return;
    const c = s => r.items.filter(i => i.s === s).length;
    const okN = c('ok') + c('info'), warnN = c('warn'), badN = c('bad'); const total = r.items.length || 1;
    sumBox.replaceChildren(card({ style: { display: 'flex', gap: '28px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px' } }, ring(100 * okN / total, `${okN}/${total}`, 'EM ORDEM', 140),
      el('div', { class: 'tiles', style: { flex: 1 } }, el('div', { class: 'tile' }, el('div', { class: 'k' }, el('span', { class: 'dot' }), 'Em ordem'), el('div', { class: 'v' }, okN)), el('div', { class: 'tile' }, el('div', { class: 'k' }, el('span', { class: 'dot warn' }), 'Pedem atenção'), el('div', { class: 'v' }, warnN)), el('div', { class: 'tile' }, el('div', { class: 'k' }, el('span', { class: 'dot bad' }), 'Com problema'), el('div', { class: 'v' }, badN))),
      el('div', { class: 'small dim' }, 'Medido às ' + new Date(r.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }))));
    const order = { bad: 0, warn: 1, info: 2, ok: 3 };
    box.replaceChildren(...r.items.slice().sort((a, x) => order[a.s] - order[x.s]).map(i => { const [label, hint, ic] = L[i.k] || [i.k, '', 'info']; return el('div', { class: 'row hl' }, el('span', { class: 'dot ' + (i.s === 'ok' ? '' : i.s) }), icon(ic, 17, 'dim'), el('div', { class: 'grow' }, el('b', {}, label), hint ? el('div', { class: 'sub' }, hint) : null), el('span', { style: { textAlign: 'right', fontWeight: 600 } }, (VAL[i.k] || String)(i.v))); }));
    if (!r.items.length) box.replaceChildren(empty('heart-pulse', 'Check-up disponível só no Windows.'));
  });
  root.append(head('heart-pulse', 'Check-up', 'Cada item é medido e comparado com um limite. Nada é alterado sem você pedir.', b), sumBox, box);
};

// ───────────── Restauração ─────────────
PAGES.restauracao = async root => {
  const history = await api('tweaks:history'), point = el('div', { class: 'muted' });
  const list = el('div', { class: 'rows' });
  const render = h => list.replaceChildren(...(h.length ? h.map(x => el('div', { class: 'row hl' }, icon('check', 16), el('div', { class: 'grow' }, el('b', {}, x.name), el('div', { class: 'sub' }, 'Aplicado em ' + fmtDate(x.at))), el('span', { class: 'tag' }, x.group),
    btn('Desfazer', 'sm', async e => { await busy(e.currentTarget, () => undo(x)); render(await api('tweaks:history')); }, 'rotate-ccw'))) : [empty('history', 'Nenhuma otimização aplicada pelo AfinaPC.')]));
  const mk = btn('Criar ponto agora', '', null, 'save');
  mk.onclick = () => busy(mk, async () => { const r = await safe(() => api('restore:create')); if (r) toast(r.ok ? 'Ponto de restauração criado.' : r.msg, r.ok ? '' : 'warn'); refresh('restauracao'); });
  const all = btn('Reverter tudo', 'danger', null, 'rotate-ccw');
  all.onclick = async () => { if (!(await confirmBox('Reverter tudo', 'Desfazer todos os ajustes aplicados pelo AfinaPC, voltando os valores originais?', 'Reverter tudo', 'danger'))) return; await busy(all, async () => { const r = await safe(() => api('tweaks:revertAll')); if (r) summarize(r); }); render(await api('tweaks:history')); };
  root.append(head('history', 'Restauração', 'Tudo o que o AfinaPC aplicou pode ser desfeito aqui, voltando os valores que estavam antes.'),
    card({ style: { display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' } }, el('div', { class: 'stat', style: { flex: 1 } }, el('div', { class: 'sico' }, icon('shield-check', 22)), el('div', { class: 'body' }, el('b', {}, 'Ponto de restauração do Windows'), point, el('div', { class: 'small dim' }, 'O Windows cria no máximo um ponto a cada 24 horas por padrão.'))), mk),
    sectionTitle(tf`Otimizações aplicadas (${history.length})`, all),
    card({ style: { padding: 0 } }, list));
  render(history);
  live('restore:info', point, i => { point.textContent = i.last ? tf`Último ponto: ${fmtDate(i.last.at)} — ${i.last.desc}` : tr('Nenhum ponto encontrado (ou a Proteção do Sistema está desligada).'); });
};

// ───────────── Configurações ─────────────
PAGES.config = async root => {
  let cfg = await api('cfg:get');
  const set = async p => { cfg = await api('cfg:set', p); S.cfg = cfg; applyTheme(); };
  const seg = (val, opts, onch) => { const s = el('div', { class: 'seg' }); const draw = v => s.replaceChildren(...opts.map(([k, l]) => el('button', { class: k === v ? 'on' : '', onclick: () => { draw(k); onch(k); } }, l))); draw(val); return s; };
  const toggle = (key, fn) => sw(cfg[key], async b => { const v = !cfg[key]; if (fn) { const r = await safe(() => fn(v)); if (r === undefined) return; } else await set({ [key]: v }); cfg[key] = v; b.className = 'sw' + (v ? ' on' : ''); b.setAttribute('aria-checked', String(!!v)); toast('Configuração salva.'); });
  const row = (t, d, c) => el('div', { class: 'setrow' }, el('div', { class: 'grow' }, el('b', {}, t), d ? el('div', { class: 'small muted' }, d) : null), c);
  const field = (key, type, ph) => el('input', { class: 'input', type, value: cfg[key] || '', placeholder: ph, maxlength: 80, 'aria-label': key === 'userName' ? 'Nome' : 'E-mail', style: { width: '210px' }, onchange: async e => { await set({ [key]: e.target.value.trim() }); drawProfile(); toast('Configuração salva.'); } });
  root.append(head('settings', 'Configurações', 'Personalize o AfinaPC do seu jeito.'),
    el('div', { class: 'grid two' },
      card({}, cardTitle('user', 'Perfil'),
        row('Nome', 'Aparece na saudação do Painel. Em branco, usa o nome do usuário do Windows.', field('userName', 'text', (S.info && S.info.user) || '')),
        row('E-mail', 'Opcional. Fica salvo só neste PC e não é enviado a lugar nenhum.', field('userEmail', 'email', ''))),
      card({}, cardTitle('sparkles', 'Aparência'),
        row('Idioma', 'A interface muda na hora. Textos ainda não traduzidos ficam em português.', seg(cfg.lang || 'pt', [['pt', 'Português'], ['en', 'English'], ['es', 'Español']], async v => { await set({ lang: v }); buildNav(); translateTree(document.body); drawHealth(); renderBanner(); go('config'); })),
        row('Tema', null, seg(cfg.theme, [['roxo', 'Roxo'], ['roxo-claro', 'Roxo claro'], ['rosa', 'Rosa'], ['rosa-claro', 'Rosa claro'], ['esmeralda', 'Esmeralda'], ['grafite', 'Grafite'], ['claro', 'Claro']], v => set({ theme: v }))),
        row('Efeitos visuais', 'Animações e transições. Desligue em PCs mais fracos.', toggle('effects')),
        row('Apresentação', 'Rever o passeio rápido pelas funções do app.', btn('Rever', '', startTour, 'presentation'))),
      card({}, cardTitle('power', 'Inicialização'),
        row('Iniciar com o Windows (na bandeja)', 'Abre escondido ao entrar no Windows, já como administrador, para o overlay ficar pronto.', toggle('startWithWindows', v => api('sys:autostart', v))),
        row('Ao fechar, continuar na bandeja', 'Mantém a tecla do overlay funcionando com a janela fechada. Para sair de vez, use "Sair" no ícone da bandeja.', toggle('closeToTray'))),
      card({}, cardTitle('shield-check', 'Segurança'),
        row('Ponto de restauração antes de alterações em lote', 'Antes de perfis, Otimização completa e aplicar vários ajustes de uma vez.', toggle('restorePoint'))),
      card({}, cardTitle('download', 'Atualizações'),
        S.updateRow = el('div', { class: 'setrow', id: 'update-row' }),
        row('Verificar ao abrir', 'Consulta o GitHub ao abrir o app e uma vez por dia. Nada é baixado sem você clicar.', toggle('autoUpdate'))),
      card({}, cardTitle('folder-open', 'Dados do aplicativo'),
        row('Histórico, perfis e configurações', S.info ? S.info.dataDir : '', btn('Abrir pasta', '', () => api('shell:openData'), 'folder-open')))),
    card({ style: { marginTop: '14px' } }, cardTitle('info', 'Sobre'),
      el('p', {}, tf`AfinaPC ${S.info ? S.info.version : ''} — gratuito e de código aberto (licença MIT).`),
      el('p', { class: 'small muted' }, 'Sem conta, sem assinatura, sem anúncios e sem telemetria. O app só acessa a internet para verificar atualizações (GitHub), nos testes de rede que você inicia e quando você instala apps pelo winget. Ícones: Lucide (ISC). Fonte: Inter (OFL).')));
  drawUpdate(await api('update:state'));
};

// ───────────── Início ─────────────
(async function init() {
  $('#logo').innerHTML = ART.logo;
  $('#main').append(el('div', { id: 'banner' }), el('div', { id: 'work', role: 'status' }), el('div', { id: 'subnav', class: 'subnav' }), el('div', { id: 'page' }));
  buildNav();
  $('#collapse').replaceChildren(icon('panel-left-close', 17));
  $('#collapse').onclick = () => { const c = $('#app').classList.toggle('collapsed'); $('#collapse').replaceChildren(icon(c ? 'panel-left-open' : 'panel-left-close', 17)); };
  $('#setbtn').replaceChildren(icon('settings', 17)); $('#setbtn').onclick = () => go('config');
  try { S.cfg = await api('cfg:get'); } catch { S.cfg = { theme: 'roxo', effects: true }; }
  applyNavOrder();
  applyTheme();
  translateTree(document.body);
  $('#themebtn').onclick = async () => { await setTheme(isLight() ? DARK[S.cfg.theme] : (LIGHT[S.cfg.theme] || 'roxo-claro')); if (S.page === 'painel' || S.page === 'config') go(S.page); };
  S.hw = read('sys:hw').catch(() => ({})); // leva ~2 s: a janela não espera por ela
  try { S.info = await api('sys:info'); } catch { S.info = null; }
  $('#ver').textContent = S.info ? 'v' + S.info.version : '';
  drawProfile();
  window.afina.on('update:state', drawUpdate);
  try { drawUpdate(await api('update:state')); } catch { renderBanner(); }
  go('painel');
  if (S.cfg && !S.cfg.seenTour) startTour();
})();
