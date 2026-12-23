'use strict';
// Clipes: o FFmpeg grava a tela em pedaços de 2 s numa pasta temporária; salvar junta os pedaços sem recodificar.
// O som é guardado à parte (PCM) e entra só ao salvar: pelo mesmo FFmpeg, a captura perdia quadros esperando o som.
// Os dois usam o mesmo relógio (segundos desde t0), então seguem alinhados mesmo se o FFmpeg reiniciar.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const U = require('./util');

const SEG = 2, RATE = 48000, FRAME = 4; // s16le estéreo: 4 bytes por amostra
const MBPS = { leve: 8, equilibrada: 15, alta: 30 };
const TOLERANCE = RATE / 10, PER = SEG * RATE;
// Do mais leve para o mais pesado; vale o primeiro que gravar alguns quadros neste PC.
const ENCODERS = [
  { gpu: true, name: 'NVIDIA NVENC', vf: '', args: ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'cbr', '-bf', '0'] },
  { gpu: true, name: 'AMD AMF', vf: ',vpp_amf=format=nv12', args: ['-c:v', 'h264_amf', '-rc', 'cbr'] },
  { gpu: true, name: 'Intel Quick Sync', vf: ',hwmap=derive_device=qsv,format=qsv', args: ['-c:v', 'h264_qsv', '-bf', '0'] },
  { gpu: true, name: 'Media Foundation', vf: ',hwdownload,format=bgra,format=nv12', args: ['-c:v', 'h264_mf', '-hw_encoding', '1'] },
  { gpu: false, name: 'CPU (x264)', vf: ',hwdownload,format=bgra,format=yuv420p', args: ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency'] },
];

// Correção da posição do som: avança (silêncio) se atrasou, -1 se o bloco sobra, 0 se está no lugar.
function audioFix(elapsedMs, pos, n) {
  const lag = Math.round(elapsedMs * RATE / 1000) - (pos + n);
  if (lag > TOLERANCE) return lag;
  return lag < -TOLERANCE ? -1 : 0;
}
// Instante (em segundos) do primeiro quadro de vídeo de um arquivo MPEG-TS.
function firstPts(b) {
  for (let i = 0; i + 14 < b.length; i++) {
    if (b[i] === 0 && b[i + 1] === 0 && b[i + 2] === 1 && b[i + 3] >= 0xe0 && b[i + 3] <= 0xef && b[i + 7] & 0x80) {
      return ((b[i + 9] >> 1 & 7) * 2 ** 30 + (b[i + 10] << 22) + ((b[i + 11] >> 1) << 15) + (b[i + 12] << 7) + (b[i + 13] >> 1)) / 90000;
    }
  }
  return null;
}
// Pedaços que terminaram depois de `from`, até `last` (inclusive), em ordem.
const pick = (files, from, last) => files.filter(f => f.name <= last && f.t > from).sort((a, b) => (a.name < b.name ? -1 : 1));

function createClips({ getCfg, bufDir, outDir, findFfmpeg, audio, send, toast }) {
  let proc = null, wanted = false, enc = null, encFor = null, t0 = 0, pos = 0, fd = null, fdIdx = -1, hasAudio = false, fails = 0, timer = null, rec = null, saving = 0, keepFrom = Infinity, chain = Promise.resolve();
  const emit = () => send('clips:state', state());
  const state = () => ({ running: wanted, recording: !!rec, encoder: enc && enc.name, gpu: !!(enc && enc.gpu), audio: hasAudio });
  const segs = () => fs.readdirSync(bufDir()).filter(f => /^s\d{8}\.ts$/.test(f)).map(name => {
    try { return { name, t: fs.statSync(path.join(bufDir(), name)).mtimeMs }; } catch { return null; }
  }).filter(Boolean).sort((a, b) => (a.name < b.name ? -1 : 1));
  const pcms = () => fs.readdirSync(bufDir()).filter(f => /^a\d{8}\.pcm$/.test(f));
  const clear = () => { closePcm(); for (const f of [...segs().map(s => s.name), ...pcms()]) { try { fs.unlinkSync(path.join(bufDir(), f)); } catch { /* em uso */ } } };
  // shortcut: grava sempre o primeiro monitor da placa principal; oferecer a escolha se alguém pedir outro monitor.
  const grab = fps => `ddagrab=output_idx=0:framerate=${fps}`;

  async function pickEncoder(ff) {
    if (enc && encFor === ff) return enc;
    for (const e of ENCODERS) {
      const r = await U.run(ff, ['-v', 'error', '-filter_complex', `${grab(30)}${e.vf}[v]`, '-map', '[v]', '-frames:v', '5', ...e.args, '-b:v', '5M', '-f', 'null', '-'], { timeout: 15000 });
      if (r.code === 0) { enc = e; encFor = ff; return e; }
    }
    return null;
  }

  const pcmPath = i => path.join(bufDir(), `a${String(i).padStart(8, '0')}.pcm`);
  function closePcm() { if (fd !== null) fs.closeSync(fd); fd = null; fdIdx = -1; }
  // Cada arquivo guarda SEG segundos. O que não foi escrito (som atrasado, PC suspenso) é lido como silêncio.
  function onAudio(chunk) {
    if (!wanted) return;
    const fix = audioFix(Date.now() - t0, pos, chunk.length / FRAME);
    if (fix < 0) return;
    pos += fix;
    for (let off = 0; off < chunk.length;) {
      const idx = Math.floor(pos / PER), at = pos % PER, len = Math.min(chunk.length - off, (PER - at) * FRAME);
      if (idx !== fdIdx) { closePcm(); fd = fs.openSync(pcmPath(idx), 'w'); fdIdx = idx; }
      fs.writeSync(fd, chunk, off, len, at * FRAME);
      off += len; pos += len / FRAME;
    }
  }
  // Junta o som de `from` segundos (desde t0) até o fim do que já foi gravado.
  async function writeSound(file, from) {
    const start = Math.max(0, Math.round(from * RATE)), end = pos, out = fs.createWriteStream(file);
    for (let i = Math.floor(start / PER); i * PER < end; i++) {
      const full = Buffer.alloc(PER * FRAME);
      try { fs.readFileSync(pcmPath(i)).copy(full); } catch { /* sem som neste trecho */ }
      if (!out.write(full.subarray(Math.max(0, start - i * PER) * FRAME))) await new Promise(r => out.once('drain', r));
    }
    await new Promise((ok, no) => { out.on('error', no); out.end(ok); });
  }

  function launch(ff) {
    const c = getCfg(), born = Date.now();
    const last = segs().pop(); const next = last ? Number(last.name.slice(1, 9)) + 1 : 0;
    const clock = `setpts='if(eq(N\\,0)\\,st(0\\,RTCTIME)\\,0)*0+PTS-STARTPTS+(ld(0)-${t0 * 1000})/(TB*1000000)'`;
    const args = ['-hide_banner', '-loglevel', 'warning',
      '-filter_complex', `${grab(c.fps)},${clock}${enc.vf}[v]`,
      '-map', '[v]', '-fps_mode', 'passthrough', ...enc.args, '-b:v', (MBPS[c.quality] || MBPS.equilibrada) + 'M', '-g', String(c.fps * SEG),
      '-f', 'segment', '-segment_time', String(SEG), '-segment_format', 'mpegts', '-segment_format_options', 'mpegts_copyts=1', '-segment_start_number', String(next), path.join(bufDir(), 's%08d.ts')];
    const p = proc = spawn(ff, args, { windowsHide: true });
    p.stderr.on('data', d => send('job:log', { job: 'clips', text: d.toString('utf8') }));
    p.on('error', () => { /* o evento close cuida */ });
    p.on('close', () => {
      if (proc === p) proc = null;
      if (!wanted) return clear();
      // Trocar a resolução ou abrir um jogo em tela cheia pode derrubar a captura: tenta de novo.
      fails = Date.now() - born < 5000 ? fails + 1 : 0;
      if (fails >= 4) { stop().catch(() => {}); toast('A gravação parou: o FFmpeg não conseguiu capturar a tela.', 'warn'); return; }
      setTimeout(() => { if (wanted && !proc) launch(ff); }, 1000);
    });
  }

  function tick() {
    if (Date.now() % 5000 > 500) return;
    const old = Math.min(Date.now() - (getCfg().seconds + 3 * SEG) * 1000, rec ? rec.from : Infinity, saving ? keepFrom : Infinity);
    for (const s of segs()) if (s.t < old) { try { fs.unlinkSync(path.join(bufDir(), s.name)); } catch { /* em uso */ } }
    for (const f of pcms()) if (t0 + (Number(f.slice(1, 9)) + 1) * SEG * 1000 < old) { try { fs.unlinkSync(path.join(bufDir(), f)); } catch { /* em uso */ } }
    if (rec) fs.statfs(bufDir(), (e, st) => { if (!e && st.bavail * st.bsize < 2e9 && rec) { toast('Pouco espaço em disco: a gravação foi encerrada e salva.', 'warn'); record().catch(() => {}); } });
  }

  async function start() {
    if (wanted) return { ok: true, ...state() };
    const ff = await findFfmpeg();
    if (!ff) return { ok: false, error: 'FFmpeg não encontrado. Instale pelo botão Instalar FFmpeg.' };
    if (!(await pickEncoder(ff))) return { ok: false, error: 'O FFmpeg não conseguiu capturar a tela. Atualize o FFmpeg e o driver de vídeo.' };
    clear();
    hasAudio = false;
    if (getCfg().audio) {
      hasAudio = await audio.start(onAudio).then(() => true, () => false);
      if (!hasAudio) toast('Não consegui captar o som do Windows. Gravando só a imagem.', 'warn');
    }
    wanted = true; fails = 0; t0 = Date.now(); pos = 0;
    launch(ff);
    timer = setInterval(tick, 500);
    emit();
    return { ok: true, ...state() };
  }

  async function stop() {
    if (rec) await record().catch(() => {});
    wanted = false; clearInterval(timer); audio.stop(); hasAudio = false;
    if (proc) proc.kill();
    emit();
    return { ok: true, ...state() };
  }

  // Espera o pedaço em gravação fechar para não perder os últimos segundos.
  async function closedSegment() {
    const cur = segs().pop(); if (!cur) return null;
    for (let i = 0; i < 40 && proc; i++) {
      await new Promise(r => setTimeout(r, 150));
      if (segs().pop().name > cur.name) break;
    }
    return cur.name;
  }

  async function write(from) {
    if (!wanted) return { ok: false, error: 'A gravação não está ligada.' };
    saving++; keepFrom = Math.min(keepFrom, from);
    try {
      const last = await closedSegment();
      const list = last ? pick(segs(), from, last) : [];
      if (!list.length) return { ok: false, error: 'Buffer ainda vazio. Espere alguns segundos.' };
      const out = path.join(outDir(), `clipe-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`);
      const sound = path.join(bufDir(), 'som.raw'), pts = hasAudio ? firstPts(fs.readFileSync(path.join(bufDir(), list[0].name))) : null;
      if (pts !== null) await writeSound(sound, pts);
      const p = spawn(encFor, ['-v', 'error', '-y', '-dts_delta_threshold', '86400', '-f', 'mpegts', '-i', 'pipe:0',
        ...(pts !== null ? ['-f', 's16le', '-ar', String(RATE), '-ch_layout', 'stereo', '-i', sound, '-map', '0:v', '-map', '1:a', '-af', 'apad', '-shortest', '-c:a', 'aac', '-b:a', '160k'] : []),
        '-c:v', 'copy', '-movflags', '+faststart', out], { windowsHide: true });
      p.stdin.on('error', () => {});
      const code = new Promise(r => { p.on('close', r); p.on('error', () => r(-1)); });
      for (const s of list) for await (const b of fs.createReadStream(path.join(bufDir(), s.name))) if (!p.stdin.write(b)) await Promise.race([new Promise(r => p.stdin.once('drain', r)), code]);
      p.stdin.end();
      const rc = await code; fs.rmSync(sound, { force: true });
      if (rc !== 0 || !fs.existsSync(out)) { try { fs.unlinkSync(out); } catch { /* não criou */ } return { ok: false, error: 'Falha ao salvar o clipe.' }; }
      send('clips:saved', { file: out });
      return { ok: true, file: out };
    } finally { if (!--saving) keepFrom = Infinity; }
  }
  // Um salvamento por vez.
  const queued = from => (chain = chain.catch(() => {}).then(() => write(from)));
  const save = () => queued(Date.now() - getCfg().seconds * 1000);

  // Liga ou encerra a gravação sem limite; ao encerrar, salva o arquivo.
  async function record() {
    if (!wanted) return { ok: false, error: 'A gravação não está ligada.' };
    if (!rec) { rec = { from: Date.now() }; emit(); return { ok: true, recording: true }; }
    if (rec.ending) return rec.ending;
    return (rec.ending = finish(rec.from));
  }
  async function finish(from) {
    const job = queued(from); keepFrom = Math.min(keepFrom, from);
    const r = await job; rec = null; emit();
    return { ...r, recording: false };
  }
  return { start, stop, save, record, state, kill: () => { wanted = false; if (proc) proc.kill(); } };
}

module.exports = { createClips, audioFix, firstPts, pick };
