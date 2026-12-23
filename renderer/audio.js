'use strict';
// Janela oculta dos Clipes: capta o som que o Windows está tocando e manda em blocos PCM (s16le, 48 kHz, estéreo).
window.startCapture = async () => {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  stream.getVideoTracks().forEach(t => t.stop());
  if (!stream.getAudioTracks().length) throw new Error('sem som');
  const ctx = new AudioContext({ sampleRate: 48000 });
  const node = ctx.createScriptProcessor(2048, 2, 2);
  node.onaudioprocess = e => {
    const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1), pcm = new Int16Array(l.length * 2);
    for (let i = 0; i < l.length; i++) { pcm[2 * i] = Math.max(-1, Math.min(1, l[i])) * 32767; pcm[2 * i + 1] = Math.max(-1, Math.min(1, r[i])) * 32767; }
    window.afina.call('clips:pcm', pcm).catch(() => {});
  };
  ctx.createMediaStreamSource(stream).connect(node); node.connect(ctx.destination);
  await ctx.resume();
  window.__keep = { stream, ctx, node };
  return true;
};
