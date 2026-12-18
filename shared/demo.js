// NoDAW browser demo — page side. The DSP runs in ./worklet.js (the plugin's engine ported to an AudioWorklet).
import { CHOP_PATTERNS } from './dsp.js';
const root = document.getElementById('demo');
const PLUG = root.dataset.plugin, PROC = root.dataset.proc;
const WORKLET = new URL('./worklet.js', location.href).href, META = new URL('./meta.json', location.href).href;
const LOOP = new URL('../assets/demo-loop.mp3', location.href).href, LOOP_BPM = 90, LOOP_SEC = 16 * 60 / LOOP_BPM;
const $ = s => root.querySelector(s);
const css = getComputedStyle(document.documentElement);
const ACC = (getComputedStyle(root).getPropertyValue('--acc') || '#a78bfa').trim(), ACC2 = (getComputedStyle(root).getPropertyValue('--acc2') || '#e879f9').trim();
const st = { meta: null, params: {}, defs: {}, ui: {}, ctx: null, buf: null, isLoop: true, name: 'Demo loop · 90 BPM (synthesised)', bpm: LOOP_BPM,
  playing: false, paused: false, pauseOff: 0, node: null, src: null, out: null, t0: 0, off: 0, info: null, peaks: null, hold: [-90, -90], workletReady: null,
  recording: false, recChunks: [], mediaDest: null, mediaRec: null, lastPeak: [-90, -90], lastRms: [-90, -90] };

function err(msg) { const e = $('.err'); e.textContent = msg; e.style.display = 'block'; }
// ---------- parameter mapping (apf curves) ----------
function toNorm(p, v) { const lo = p.min, hi = p.max; v = Math.min(hi, Math.max(lo, v));
  if (p.curve === 'Curve::Log' && lo > 0) return Math.log(v / lo) / Math.log(hi / lo);
  const m = /Power\(([\d.]+)\)/.exec(p.curve || ''); const t = (v - lo) / (hi - lo); return m ? Math.pow(t, 1 / parseFloat(m[1])) : t; }
function fromNorm(p, t) { const lo = p.min, hi = p.max; t = Math.min(1, Math.max(0, t));
  if (p.curve === 'Curve::Log' && lo > 0) return lo * Math.pow(hi / lo, t);
  const m = /Power\(([\d.]+)\)/.exec(p.curve || ''); return lo + (hi - lo) * (m ? Math.pow(t, parseFloat(m[1])) : t); }
function fmt(p, v) { const d = p.decimals != null ? parseInt(p.decimals, 10) : (Math.abs(p.max - p.min) > 50 ? 0 : 1);
  let s = Number(v).toFixed(isNaN(d) ? 1 : d); if (p.unit === 'Hz' && v >= 1000) s = (v / 1000).toFixed(v >= 10000 ? 1 : 2) + 'k';
  return s + (p.unit ? (p.unit === 'Hz' && v >= 1000 ? 'Hz' : ' ' + p.unit) : ''); }

// ---------- audio ----------
function send(msg) { if (st.node) st.node.port.postMessage(msg); }
function set(id, v, quiet) { st.params[id] = v; send({ params: { [id]: v } }); if (!quiet && st.ui[id]) st.ui[id](v); }
async function ensureCtx() {
  if (!st.ctx) { const AC = window.AudioContext || window.webkitAudioContext; st.ctx = new AC({ latencyHint: 'interactive' });
    if (!st.ctx.audioWorklet) throw new Error('This browser has no AudioWorklet support.');
    st.workletReady = st.ctx.audioWorklet.addModule(WORKLET);
    const c = st.ctx; st.out = c.createGain(); st.out.gain.value = 0; st.anIn = c.createAnalyser(); st.anOut = c.createAnalyser();
    for (const a of [st.anIn, st.anOut]) { a.fftSize = 4096; a.smoothingTimeConstant = 0.78; }
    st.split = c.createChannelSplitter(2); st.anL = c.createAnalyser(); st.anR = c.createAnalyser(); st.anL.fftSize = st.anR.fftSize = 2048;
    st.out.connect(st.anOut); st.out.connect(c.destination); st.out.connect(st.split); st.split.connect(st.anL, 0); st.split.connect(st.anR, 1); }
  await st.workletReady; if (st.ctx.state !== 'running') await st.ctx.resume();
}
function makeNode(c, params, startFrame) {
  return new AudioWorkletNode(c, PROC, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers',
    processorOptions: { params: { ...params }, tempo: st.bpm, startFrame } });
}
function startAt(offset) {
  const c = st.ctx, t0 = c.currentTime + 0.06, dur = st.isLoop ? LOOP_SEC : st.buf.duration; offset = ((offset % dur) + dur) % dur;
  const src = c.createBufferSource(); src.buffer = st.buf; src.loop = true; if (st.isLoop) { src.loopStart = 0; src.loopEnd = Math.min(LOOP_SEC, st.buf.duration); }
  const node = makeNode(c, st.params, Math.round((t0 - offset) * c.sampleRate));
  node.port.onmessage = e => { if (e.data && e.data.info) st.info = e.data.info; };
  src.connect(node); node.connect(st.out); src.connect(st.anIn); src.start(t0, offset);
  st.out.gain.cancelScheduledValues(t0); st.out.gain.setValueAtTime(0, t0); st.out.gain.linearRampToValueAtTime(1, t0 + 0.03);
  st.src = src; st.node = node; st.t0 = t0 - offset; st.playing = true; st.paused = false; syncTransportUI();
}
function stopNow(cb) {
  if (!st.playing && !st.paused) { cb && cb(); return; }
  const c = st.ctx, t = c && c.currentTime, src = st.src, node = st.node;
  st.playing = false; st.paused = false; st.pauseOff = 0; st.node = null; st.src = null;
  if (st.out && c) {
    st.out.gain.cancelScheduledValues(t);
    st.out.gain.setValueAtTime(st.out.gain.value, t);
    st.out.gain.linearRampToValueAtTime(0, t + 0.035);
  }
  setTimeout(() => {
    try { src && src.stop(); } catch (e) {}
    try { src && src.disconnect(); } catch (e) {}
    try { if (node) { node.port.postMessage({ stop: true }); node.disconnect(); } } catch (e) {}
    cb && cb();
  }, 60);
  syncTransportUI();
}
const FREE_EXPORT_SEC = 45;

function syncTransportUI() {
  const play = $('.btn-play') || $('.play');
  const pause = $('.btn-pause');
  const stop = $('.btn-stop');
  const rec = $('.btn-rec');
  if (play) {
    play.classList.toggle('on', st.playing && !st.paused);
    play.textContent = st.playing && !st.paused ? '▶ Playing' : '▶ Play';
  }
  if (pause) {
    pause.disabled = !st.playing && !st.paused;
    pause.classList.toggle('on', st.paused);
    pause.textContent = st.paused ? '❚❚ Paused' : '❚❚ Pause';
  }
  if (stop) stop.disabled = !st.playing && !st.paused;
  if (rec) {
    rec.classList.toggle('on', st.recording);
    rec.textContent = st.recording ? '● REC' : '● Record';
  }
  const exp = $('.exp');
  if (exp && !exp.dataset.baseLabel) exp.dataset.baseLabel = exp.textContent || 'Export WAV';
}

function position() {
  if (st.paused) return st.pauseOff;
  if (!st.playing) return 0;
  const dur = st.isLoop ? LOOP_SEC : (st.buf ? st.buf.duration : 0);
  if (!dur) return 0;
  return ((st.ctx.currentTime - st.t0) % dur + dur) % dur;
}

async function doPlay() {
  try { await ensureCtx(); } catch (e) { err('Audio could not start: ' + e.message); return; }
  if (!st.buf) { err('No audio loaded'); return; }
  if (st.playing && !st.paused) return;
  const off = st.paused ? st.pauseOff : 0;
  st.paused = false;
  startAt(off);
  if (st.recording && st.mediaRec && st.mediaRec.state === 'inactive') {
    try { st.mediaRec.start(250); } catch (e) {}
  }
  syncTransportUI();
}

function doPause() {
  if (!st.playing || st.paused) return;
  st.pauseOff = position();
  st.paused = true;
  // stop audio but keep paused state
  const c = st.ctx, t = c.currentTime, src = st.src, node = st.node;
  st.playing = false; st.node = null; st.src = null;
  if (st.out) {
    st.out.gain.cancelScheduledValues(t);
    st.out.gain.setValueAtTime(st.out.gain.value, t);
    st.out.gain.linearRampToValueAtTime(0, t + 0.03);
  }
  setTimeout(() => {
    try { src && src.stop(); } catch (e) {}
    try { src && src.disconnect(); } catch (e) {}
    try { node && node.port.postMessage({ stop: true }); node.disconnect(); } catch (e) {}
  }, 50);
  if (st.recording && st.mediaRec && st.mediaRec.state === 'recording') {
    try { st.mediaRec.pause && st.mediaRec.pause(); } catch (e) {}
  }
  syncTransportUI();
}

function doStop() {
  st.paused = false;
  st.pauseOff = 0;
  stopNow(() => {
    if (st.recording) stopRecording(false);
    syncTransportUI();
  });
  syncTransportUI();
}

async function toggle() {
  // back-compat: single play button still works
  if (st.playing && !st.paused) doPause();
  else await doPlay();
}

function ensureMediaDest() {
  if (st.mediaDest || !st.ctx || !st.out) return;
  st.mediaDest = st.ctx.createMediaStreamDestination();
  st.out.connect(st.mediaDest);
}

function startRecording() {
  if (st.recording) return;
  try { ensureMediaDest(); } catch (e) { err('Record setup failed: ' + e.message); return; }
  if (!st.mediaDest) { err('Record not available'); return; }
  st.recChunks = [];
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
    : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
  try {
    st.mediaRec = mime ? new MediaRecorder(st.mediaDest.stream, { mimeType: mime }) : new MediaRecorder(st.mediaDest.stream);
  } catch (e) { err('MediaRecorder unavailable: ' + e.message); return; }
  st.mediaRec.ondataavailable = e => { if (e.data && e.data.size) st.recChunks.push(e.data); };
  st.mediaRec.onstop = () => {};
  st.recording = true;
  if (st.playing && !st.paused) {
    try { st.mediaRec.start(250); } catch (e) {}
  }
  syncTransportUI();
}

function stopRecording(download) {
  if (!st.recording) return;
  st.recording = false;
  const rec = st.mediaRec;
  st.mediaRec = null;
  const finish = async () => {
    if (!download || !st.recChunks.length) { st.recChunks = []; syncTransportUI(); return; }
    const blob = new Blob(st.recChunks, { type: rec && rec.mimeType || 'audio/webm' });
    st.recChunks = [];
    try {
      // Prefer WAV for engineers: decode then re-wrap
      const ab = await blob.arrayBuffer();
      const buf = await st.ctx.decodeAudioData(ab.slice(0));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(wav(buf));
      const pr = ($('#preset') && $('#preset').value) || 'take';
      a.download = `nodaw-${PLUG}-${pr.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-rec.wav`;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    } catch (e) {
      // fallback: native blob
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `nodaw-${PLUG}-rec.webm`;
      document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
    syncTransportUI();
  };
  if (rec && rec.state !== 'inactive') {
    rec.onstop = finish;
    try { rec.stop(); } catch (e) { finish(); }
  } else finish();
  syncTransportUI();
}

function toggleRecord() {
  if (st.recording) stopRecording(true);
  else startRecording();
}

function upgradeTransportDOM() {
  const box = document.querySelector('.box.transport');
  if (!box) return;
  // Rebuild transport row while keeping A/B
  const ab = box.querySelector('.ab');
  const abHTML = ab ? ab.outerHTML : '<div class="ab" style="grid-column:1/-1"><button class="a sel" type="button">A · Effect</button><button class="b" type="button">B · Bypass</button></div>';
  box.innerHTML = `
    <div class="trow">
      <button class="btn btn-play play" type="button">▶ Play</button>
      <button class="btn btn-pause" type="button">❚❚ Pause</button>
      <button class="btn btn-stop" type="button">■ Stop</button>
      <button class="btn btn-rec" type="button">● Record</button>
    </div>
    ${abHTML}`;
  // Ensure export button label mentions free limit
  const exp = document.querySelector('.exp');
  if (exp) {
    exp.textContent = '⤓ Free export WAV (≤' + FREE_EXPORT_SEC + 's)';
    exp.title = 'Browser demo free export is limited to ' + FREE_EXPORT_SEC + ' seconds. Full-length export is in the VST.';
  }
}
