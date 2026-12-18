// NoDAW browser demo — page side. The DSP runs in ./worklet.js (the plugin's engine ported to an AudioWorklet).
import { CHOP_PATTERNS } from './dsp.js';
import { A0, SWEEP, pt, arc, FACEPLATES } from './faceplates.js';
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
function toNorm(p, v) { const lo = p.min, hi = p.max; v = Math.min(hi, Math.max(lo, v));
  if (p.curve === 'Curve::Log' && lo > 0) return Math.log(v / lo) / Math.log(hi / lo);
  const m = /Power\(([\d.]+)\)/.exec(p.curve || ''); const t = (v - lo) / (hi - lo); return m ? Math.pow(t, 1 / parseFloat(m[1])) : t; }
function fromNorm(p, t) { const lo = p.min, hi = p.max; t = Math.min(1, Math.max(0, t));
  if (p.curve === 'Curve::Log' && lo > 0) return lo * Math.pow(hi / lo, t);
  const m = /Power\(([\d.]+)\)/.exec(p.curve || ''); return lo + (hi - lo) * (m ? Math.pow(t, parseFloat(m[1])) : t); }
function fmt(p, v) { const d = p.decimals != null ? parseInt(p.decimals, 10) : (Math.abs(p.max - p.min) > 50 ? 0 : 1);
  let s = Number(v).toFixed(isNaN(d) ? 1 : d); if (p.unit === 'Hz' && v >= 1000) s = (v / 1000).toFixed(v >= 10000 ? 1 : 2) + 'k';
  return s + (p.unit ? (p.unit === 'Hz' && v >= 1000 ? 'Hz' : ' ' + p.unit) : ''); }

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
const FREE_EXPORT_SEC = 45;
function syncTransportUI() {
  const play = $('.btn-play') || $('.play');
  const pause = $('.btn-pause');
  const stop = $('.btn-stop');
  const rec = $('.btn-rec');
  if (play) { play.classList.toggle('on', st.playing && !st.paused); play.textContent = st.playing && !st.paused ? '▶ Playing' : '▶ Play'; }
  if (pause) { pause.disabled = !st.playing && !st.paused; pause.classList.toggle('on', st.paused); pause.textContent = st.paused ? '❚❚ Paused' : '❚❚ Pause'; }
  if (stop) stop.disabled = !st.playing && !st.paused;
  if (rec) { rec.classList.toggle('on', st.recording); rec.textContent = st.recording ? '● REC' : '● Record'; }
}
function position() {
  if (st.paused) return st.pauseOff;
  if (!st.playing) return 0;
  const dur = st.isLoop ? LOOP_SEC : (st.buf ? st.buf.duration : 0);
  if (!dur) return 0;
  return ((st.ctx.currentTime - st.t0) % dur + dur) % dur;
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
  if (st.out && c) { st.out.gain.cancelScheduledValues(t); st.out.gain.setValueAtTime(st.out.gain.value, t); st.out.gain.linearRampToValueAtTime(0, t + 0.035); }
  setTimeout(() => { try { src && src.stop(); } catch (e) {} try { src && src.disconnect(); } catch (e) {} try { if (node) { node.port.postMessage({ stop: true }); node.disconnect(); } } catch (e) {} cb && cb(); }, 60);
  syncTransportUI();
}
async function doPlay() {
  try { await ensureCtx(); } catch (e) { err('Audio could not start: ' + e.message); return; }
  if (!st.buf) { err('No audio loaded'); return; }
  if (st.playing && !st.paused) return;
  const off = st.paused ? st.pauseOff : 0; st.paused = false; startAt(off);
  if (st.recording && st.mediaRec && st.mediaRec.state === 'inactive') { try { st.mediaRec.start(250); } catch (e) {} }
  syncTransportUI();
}
function doPause() {
  if (!st.playing || st.paused) return;
  st.pauseOff = position(); st.paused = true;
  const c = st.ctx, t = c.currentTime, src = st.src, node = st.node;
  st.playing = false; st.node = null; st.src = null;
  if (st.out) { st.out.gain.cancelScheduledValues(t); st.out.gain.setValueAtTime(st.out.gain.value, t); st.out.gain.linearRampToValueAtTime(0, t + 0.03); }
  setTimeout(() => { try { src && src.stop(); } catch (e) {} try { src && src.disconnect(); } catch (e) {} try { node && node.port.postMessage({ stop: true }); node.disconnect(); } catch (e) {} }, 50);
  syncTransportUI();
}
function doStop() {
  st.paused = false; st.pauseOff = 0;
  stopNow(() => { if (st.recording) stopRecording(false); syncTransportUI(); });
  syncTransportUI();
}
async function toggle() { if (st.playing && !st.paused) doPause(); else await doPlay(); }
function ensureMediaDest() {
  if (st.mediaDest || !st.ctx || !st.out) return;
  st.mediaDest = st.ctx.createMediaStreamDestination(); st.out.connect(st.mediaDest);
}
function startRecording() {
  if (st.recording) return;
  try { ensureMediaDest(); } catch (e) { err('Record setup failed: ' + e.message); return; }
  if (!st.mediaDest) { err('Record not available'); return; }
  st.recChunks = [];
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
  try { st.mediaRec = mime ? new MediaRecorder(st.mediaDest.stream, { mimeType: mime }) : new MediaRecorder(st.mediaDest.stream); } catch (e) { err('MediaRecorder unavailable: ' + e.message); return; }
  st.mediaRec.ondataavailable = e => { if (e.data && e.data.size) st.recChunks.push(e.data); };
  st.mediaRec.onstop = () => {}; st.recording = true;
  if (st.playing && !st.paused) { try { st.mediaRec.start(250); } catch (e) {} }
  syncTransportUI();
}
function stopRecording(download) {
  if (!st.recording) return; st.recording = false;
  const rec = st.mediaRec; st.mediaRec = null;
  const finish = async () => {
    if (!download || !st.recChunks.length) { st.recChunks = []; syncTransportUI(); return; }
    const blob = new Blob(st.recChunks, { type: rec && rec.mimeType || 'audio/webm' }); st.recChunks = [];
    try {
      const ab = await blob.arrayBuffer(); const buf = await st.ctx.decodeAudioData(ab.slice(0));
      const a = document.createElement('a'); a.href = URL.createObjectURL(wav(buf));
      const pr = ($('#preset') && $('#preset').value) || 'take';
      a.download = `nodaw-${PLUG}-${pr.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-rec.wav`;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    } catch (e) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `nodaw-${PLUG}-rec.webm`;
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
    syncTransportUI();
  };
  if (rec && rec.state !== 'inactive') { rec.onstop = finish; try { rec.stop(); } catch (e) { finish(); } } else finish();
  syncTransportUI();
}
function toggleRecord() { if (st.recording) stopRecording(true); else startRecording(); }
function upgradeTransportDOM() {
  const box = document.querySelector('.box.transport');
  if (!box) return;
  const ab = box.querySelector('.ab');
  const abHTML = ab ? ab.outerHTML : '<div class="ab" style="grid-column:1/-1"><button class="a sel" type="button">A · Effect</button><button class="b" type="button">B · Bypass</button></div>';
  box.innerHTML = `<div class="trow"><button class="btn btn-play play" type="button">▶ Play</button><button class="btn btn-pause" type="button">❚❚ Pause</button><button class="btn btn-stop" type="button">■ Stop</button><button class="btn btn-rec" type="button">● Record</button></div>${abHTML}`;
  const exp = document.querySelector('.exp');
  if (exp) { exp.textContent = '⤓ Free export WAV (≤' + FREE_EXPORT_SEC + 's)'; exp.title = 'Browser demo free export is limited to ' + FREE_EXPORT_SEC + ' seconds. Full-length export is in the VST.'; }
}
async function decode(ab) { const oc = new OfflineAudioContext(2, 1, 44100); return await oc.decodeAudioData(ab); }
async function loadDemo() { const r = await fetch(LOOP); if (!r.ok) throw new Error('demo loop ' + r.status); st.buf = await decode(await r.arrayBuffer()); st.isLoop = true; buildPeaks(); }
async function loadFile(f) {
  if (!f) return; $('.srcname').textContent = 'Decoding ' + f.name + '…';
  try { const b = await decode(await f.arrayBuffer()); const wasPlaying = st.playing;
    stopNow(() => { st.buf = b; st.isLoop = false; st.name = f.name; $('.srcname').textContent = f.name; buildPeaks(); if (wasPlaying) startAt(0); });
    if (!wasPlaying) { st.buf = b; st.isLoop = false; st.name = f.name; $('.srcname').textContent = f.name; buildPeaks(); }
    $('.bpmhint').style.display = 'block';
  } catch (e) { $('.srcname').textContent = st.name; err('Could not decode that file (' + (e.message || e) + ').'); }
}
function useDemo() { const go = () => loadDemo().then(() => { st.name = 'Demo loop · 90 BPM (synthesised)'; $('.srcname').textContent = st.name; setBpm(LOOP_BPM); $('.bpmhint').style.display = 'none'; });
  if (st.playing) stopNow(() => go().then(() => startAt(0))); else go(); }
function setBpm(v) { v = Math.min(240, Math.max(40, +v || 120)); st.bpm = v; $('#bpm').value = v; send({ tempo: v }); }
async function render(params, seconds) {
  const b = st.buf, sr = b.sampleRate, oc = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  await oc.audioWorklet.addModule(WORKLET);
  const p = { ...params }; if (PLUG === 'chronos-weaver' && p.source === 'Snapshot') p.capture = true;
  const s = oc.createBufferSource(); s.buffer = b; if (st.isLoop) { s.loop = true; s.loopEnd = Math.min(LOOP_SEC, b.duration); }
  const n = makeNode(oc, p, 0); s.connect(n); n.connect(oc.destination); s.start(0); return await oc.startRendering();
}
function wav(buf) {
  const n = buf.length, ch = 2, out = new DataView(new ArrayBuffer(44 + n * ch * 2)), w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * ch * 2, true);
  const L = buf.getChannelData(0), R = buf.getChannelData(1); let o = 44;
  for (let i = 0; i < n; i++) { for (const x of [L[i], R[i]]) { const v = Math.max(-1, Math.min(1, x)); out.setInt16(o, v < 0 ? v * 32768 : v * 32767, true); o += 2; } }
  return new Blob([out], { type: 'audio/wav' });
}
async function exportWav() {
  const btn = $('.exp'); btn.disabled = true; const label = btn.textContent; btn.textContent = 'Rendering…';
  try {
    const raw = st.isLoop ? 2 * LOOP_SEC : Math.min((st.buf ? st.buf.duration : 0) + 3, 240);
    const secs = Math.min(raw, FREE_EXPORT_SEC);
    const r = await render(st.params, secs);
    const a = document.createElement('a'); a.href = URL.createObjectURL(wav(r)); const pr = $('#preset').value || 'custom';
    a.download = `nodaw-${PLUG}-${pr.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}${st.params.bypass ? '-bypass' : ''}.wav`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  } catch (e) { err('Export failed: ' + e.message); } finally { btn.disabled = false; btn.textContent = label; }
}

function paramById(id) { return (st.meta && st.meta.params || []).find(p => p.id === id); }
function buildControls() {
  const host = document.querySelector('.face-host') || document.querySelector('#params') || document.querySelector('.box.params');
  if (!host) return;
  const fp = FACEPLATES[PLUG];
  host.innerHTML = '';
  host.classList.add('face-host');
  if (!fp) { host.innerHTML = '<p class="muted">No faceplate map for ' + PLUG + '</p>'; return; }
  const rack = document.createElement('div');
  rack.className = 'rack';
  for (const panel of fp.panels || []) {
    const el = document.createElement('section');
    el.className = 'panel';
    el.dataset.panel = panel.id || '';
    const h = document.createElement('h3');
    h.className = 'panel-title';
    h.textContent = panel.title;
    el.appendChild(h);
    const grid = document.createElement('div');
    grid.className = 'panel-grid';
    for (const slot of panel.keys || []) {
      const key = typeof slot === 'string' ? slot : slot.k;
      const p = paramById(key);
      if (!p) continue;
      const cell = document.createElement('div');
      cell.className = 'knob-cell' + (slot.hero ? ' hero' : '');
      const lab = document.createElement('div');
      lab.className = 'knob-label';
      lab.textContent = p.name || key;
      const val = document.createElement('div');
      val.className = 'knob-val';
      val.textContent = fmt(p, st.params[key] != null ? st.params[key] : p.default);
      const range = document.createElement('input');
      range.type = 'range'; range.min = 0; range.max = 1; range.step = 0.001;
      range.value = toNorm(p, st.params[key] != null ? st.params[key] : (p.default != null ? p.default : p.min));
      range.addEventListener('input', () => { const v = fromNorm(p, +range.value); set(key, v); val.textContent = fmt(p, v); });
      st.ui[key] = (v) => { range.value = toNorm(p, v); val.textContent = fmt(p, v); };
      cell.appendChild(lab); cell.appendChild(range); cell.appendChild(val);
      grid.appendChild(cell);
    }
    el.appendChild(grid);
    rack.appendChild(el);
  }
  host.appendChild(rack);
}
function buildPeaks() {
  if (!st.buf) { st.peaks = null; return; }
  const ch = st.buf.getChannelData(0), n = 256, step = Math.max(1, Math.floor(ch.length / n));
  const peaks = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0; const o = i * step;
    for (let j = 0; j < step && o + j < ch.length; j++) m = Math.max(m, Math.abs(ch[o + j]));
    peaks[i] = m;
  }
  st.peaks = peaks;
}
function drawMeter() {
  const c = document.querySelector('.meter canvas') || document.querySelector('#meter');
  if (!c || !st.anOut) return;
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height;
  const data = new Float32Array(st.anOut.fftSize);
  st.anOut.getFloatTimeDomainData(data);
  let peak = 0, sum = 0;
  for (let i = 0; i < data.length; i++) { const x = data[i]; peak = Math.max(peak, Math.abs(x)); sum += x * x; }
  const rms = Math.sqrt(sum / data.length);
  const peakDb = 20 * Math.log10(peak + 1e-9);
  const rmsDb = 20 * Math.log10(rms + 1e-9);
  st.lastPeak = [peakDb, peakDb]; st.lastRms = [rmsDb, rmsDb];
  ctx.fillStyle = '#0a0a12'; ctx.fillRect(0, 0, w, h);
  const toY = db => Math.max(0, Math.min(h, h * (1 - (db + 60) / 60)));
  ctx.fillStyle = peakDb > -1 ? '#f43f5e' : '#34d399';
  ctx.fillRect(w * 0.2, toY(peakDb), w * 0.25, h - toY(peakDb));
  ctx.fillStyle = '#60a5fa';
  ctx.fillRect(w * 0.55, toY(rmsDb), w * 0.25, h - toY(rmsDb));
}
function tick() { drawMeter(); requestAnimationFrame(tick); }
async function boot() {
  try {
    st.meta = await (await fetch(META)).json();
    for (const p of st.meta.params) st.defs[p.id] = p.kind === 'float' ? p.default : (p.default != null ? p.default : 0);
    st.params = { ...st.defs };
    const sel = document.querySelector('#preset');
    if (sel && st.meta.presets) {
      sel.innerHTML = '';
      for (const name of Object.keys(st.meta.presets)) {
        const o = document.createElement('option'); o.value = name; o.textContent = name; sel.appendChild(o);
      }
      const first = Object.keys(st.meta.presets)[0];
      if (first) {
        sel.value = first;
        const pr = st.meta.presets[first];
        if (pr && pr.params) for (const [k, v] of Object.entries(pr.params)) st.params[k] = v;
      }
      sel.onchange = () => {
        const pr = st.meta.presets[sel.value];
        if (pr && pr.params) for (const [k, v] of Object.entries(pr.params)) set(k, v);
      };
    }
    buildControls();
    upgradeTransportDOM();
    await loadDemo();
    if ($('.srcname')) $('.srcname').textContent = st.name;
    const play = $('.btn-play') || $('.play');
    const pause = $('.btn-pause');
    const stop = $('.btn-stop');
    const rec = $('.btn-rec');
    if (play) play.onclick = () => doPlay();
    if (pause) pause.onclick = () => doPause();
    if (stop) stop.onclick = () => doStop();
    if (rec) rec.onclick = () => toggleRecord();
    const exp = $('.exp'); if (exp) exp.onclick = () => exportWav();
    const file = $('#file'); if (file) file.onchange = e => loadFile(e.target.files && e.target.files[0]);
    const demoBtn = $('.demo'); if (demoBtn) demoBtn.onclick = () => useDemo();
    tick();
    syncTransportUI();
  } catch (e) { err('Boot failed: ' + (e.message || e)); console.error(e); }
}
boot();
