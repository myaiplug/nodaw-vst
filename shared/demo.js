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
  playing: false, node: null, src: null, out: null, t0: 0, off: 0, info: null, peaks: null, hold: [-90, -90], workletReady: null };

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
  st.src = src; st.node = node; st.t0 = t0 - offset; st.playing = true; $('.play').classList.add('on'); $('.play').textContent = '■ Stop';
}
function stop() {
  if (!st.playing) return; const t = st.ctx.currentTime; st.out.gain.cancelScheduledValues(t); st.out.gain.setValueAtTime(st.out.gain.value, t); st.out.gain.linearRampToValueAtTime(0, t + 0.04);
  try { st.src.stop(t + 0.05); } catch (_) {}
  st.playing = false; $('.play').classList.remove('on'); $('.play').textContent = '▶ Play';
  st.off = ((st.ctx.currentTime - st.t0) % (st.isLoop ? LOOP_SEC : st.buf.duration) + (st.isLoop ? LOOP_SEC : st.buf.duration)) % (st.isLoop ? LOOP_SEC : st.buf.duration);
}
function toggle() { if (st.playing) stop(); else startAt(st.off); }

// ---------- UI helpers ----------
function knobSvg(r = 28) {
  const s = r * 2 + 8; return `<svg class="k-face" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}"><defs><radialGradient id="kg" cx="35%" cy="30%" r="70%"><stop offset="0%" stop-color="#3a3550"/><stop offset="100%" stop-color="#14111d"/></radialGradient><filter id="glow"><feGaussianBlur stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><circle cx="${r+4}" cy="${r+4}" r="${r}" fill="url(#kg)" stroke="#2a2338" stroke-width="1.5"/><circle cx="${r+4}" cy="${r+4}" r="${r-6}" fill="#0c0a12" stroke="#1e1830" stroke-width="1"/><g class="needle" transform="rotate(0 ${r+4} ${r+4})"><line x1="${r+4}" y1="${r+4}" x2="${r+4}" y2="${4 + 4}" stroke="var(--acc)" stroke-width="2.5" stroke-linecap="round" filter="url(#glow)"/><circle cx="${r+4}" cy="${r+4}" r="3.5" fill="#ece8f6"/></g></svg>`;
}
function knobControl(p, hero = false) {
  const el = document.createElement('div'); el.className = 'knob' + (hero ? ' hero' : ''); el.dataset.id = p.id;
  el.innerHTML = knobSvg(hero ? 38 : 28) + `<div class="k-label">${p.name || p.id}</div><div class="k-val">${fmt(p, st.params[p.id] ?? p.default)}</div>`;
  const needle = el.querySelector('.needle');
  const valEl = el.querySelector('.k-val');
  const A0 = 135, SWEEP = 270; // degrees, matching the real plugin kit
  const pt = (r, deg) => [50 + r * Math.cos((deg - 90) * Math.PI / 180), 50 + r * Math.sin((deg - 90) * Math.PI / 180)];
  function update(v) {
    const t = toNorm(p, v); const ang = A0 + t * SWEEP; needle.setAttribute('transform', `rotate(${ang} ${50} ${50})`);
    valEl.textContent = fmt(p, v);
  }
  st.ui[p.id] = update; update(st.params[p.id] ?? p.default);
  let drag = false, lastY = 0;
  const onMove = e => {
    if (!drag) return; const dy = (e.touches ? e.touches[0].clientY : e.clientY) - lastY; lastY = e.touches ? e.touches[0].clientY : e.clientY;
    const range = p.max - p.min; const step = range / 200; let v = st.params[p.id] - dy * step; v = Math.max(p.min, Math.min(p.max, v));
    set(p.id, v);
  };
  const onUp = () => { drag = false; el.classList.remove('dragging'); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('touchmove', onMove); window.removeEventListener('touchend', onUp); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); drag = true; el.classList.add('dragging'); lastY = e.clientY; window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); });
  el.addEventListener('touchstart', e => { e.preventDefault(); drag = true; el.classList.add('dragging'); lastY = e.touches[0].clientY; window.addEventListener('touchmove', onMove, { passive: false }); window.addEventListener('touchend', onUp); }, { passive: false });
  return el;
}

// FACEPLATES layout tables matching the real VST product shots / ui/ layouts
const FACEPLATES = {
  screw: {
    panels: [
      { title: "Screw", id: "screw", keys: [{ k: "amount", hero: true }, { k: "rate" }, { k: "depth" }, { k: "feedback" }] },
      { title: "Tone & Space", id: "tone", keys: [{ k: "tone" }, { k: "space" }, { k: "width" }] },
      { title: "Output", id: "out", keys: [{ k: "mix" }, { k: "output" }] }
    ],
    chop: true
  },
  // ... more panels for other plugins continue in next chunks
};
