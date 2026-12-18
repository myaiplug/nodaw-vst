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
function stopNow(cb) {
  if (!st.playing) { cb && cb(); return; }
  const c = st.ctx, t = c.currentTime, src = st.src, node = st.node; st.playing = false; st.node = null; st.src = null;
  st.out.gain.cancelScheduledValues(t); st.out.gain.setValueAtTime(st.out.gain.value, t); st.out.gain.linearRampToValueAtTime(0, t + 0.035);
  setTimeout(() => { try { src.stop(); } catch (e) {} src.disconnect(); node.port.postMessage({ stop: true }); node.disconnect(); cb && cb(); }, 60);
  $('.play').classList.remove('on'); $('.play').textContent = '▶ Play';
}
async function toggle() {
  try { await ensureCtx(); } catch (e) { err('Audio could not start: ' + e.message); return; }
  if (st.playing) stopNow(); else startAt(0);
}
function position() { if (!st.playing) return 0; const dur = st.isLoop ? LOOP_SEC : st.buf.duration; return ((st.ctx.currentTime - st.t0) % dur + dur) % dur; }

// ---------- sources ----------
async function decode(ab) { const oc = new OfflineAudioContext(2, 1, 44100); return await oc.decodeAudioData(ab); }
async function loadDemo() { const r = await fetch(LOOP); if (!r.ok) throw new Error('demo loop ' + r.status); st.buf = await decode(await r.arrayBuffer()); st.isLoop = true; buildPeaks(); }
async function loadFile(f) {
  if (!f) return; $('.srcname').textContent = 'Decoding ' + f.name + '…';
  try { const b = await decode(await f.arrayBuffer()); const wasPlaying = st.playing;
    stopNow(() => { st.buf = b; st.isLoop = false; st.name = f.name; $('.srcname').textContent = f.name; buildPeaks(); if (wasPlaying) startAt(0); });
    if (!wasPlaying) { st.buf = b; st.isLoop = false; st.name = f.name; $('.srcname').textContent = f.name; buildPeaks(); }
    $('.bpmhint').style.display = 'block';
  } catch (e) { $('.srcname').textContent = st.name; err('Could not decode that file (' + (e.message || e) + '). Try WAV, MP3, M4A or OGG.'); }
}
function useDemo() { const go = () => loadDemo().then(() => { st.name = 'Demo loop · 90 BPM (synthesised)'; $('.srcname').textContent = st.name; setBpm(LOOP_BPM); $('.bpmhint').style.display = 'none'; });
  if (st.playing) stopNow(() => go().then(() => startAt(0))); else go(); }
function setBpm(v) { v = Math.min(240, Math.max(40, +v || 120)); st.bpm = v; $('#bpm').value = v; send({ tempo: v }); }

// ---------- offline render (export + self-test) ----------
async function render(params, seconds) {
  const b = st.buf, sr = b.sampleRate, oc = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  await oc.audioWorklet.addModule(WORKLET);
  const p = { ...params }; if (PLUG === 'chronos-weaver' && p.source === 'Snapshot') p.capture = true; // a fresh engine captures B at the start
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
  try { const secs = st.isLoop ? 2 * LOOP_SEC : Math.min(st.buf.duration + 3, 240); const r = await render(st.params, secs);
    const a = document.createElement('a'); a.href = URL.createObjectURL(wav(r)); const pr = $('#preset').value || 'custom';
    a.download = `nodaw-${PLUG}-${pr.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}${st.params.bypass ? '-bypass' : ''}.wav`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  } catch (e) { err('Export failed: ' + e.message); } finally { btn.disabled = false; btn.textContent = label; }
}
// self-test hook: processed vs bypass on the demo loop, second pass (after warm-up)
async function selfTest(presetName) {
  if (!st.isLoop) await loadDemo();
  const p = { ...st.defs, ...((st.meta.presets[presetName] || {}).params || {}) };
  const a = await render({ ...p, bypass: false }, 2 * LOOP_SEC), b = await render({ ...p, bypass: true }, 2 * LOOP_SEC);
  const from = Math.floor(LOOP_SEC * a.sampleRate); let d = 0, e = 0, be = 0, nan = 0;
  for (let c = 0; c < 2; c++) { const x = a.getChannelData(c), y = b.getChannelData(c); for (let i = from; i < x.length; i++) { if (!Number.isFinite(x[i])) nan++; const q = x[i] - y[i]; d += q * q; e += x[i] * x[i]; be += y[i] * y[i]; } }
  const n = 2 * (a.length - from), db = v => 10 * Math.log10(v / n + 1e-24);
  return { preset: presetName, outDb: db(e), bypassDb: db(be), diffDb: db(d), nonFinite: nan, sampleRate: a.sampleRate };
}

// ---------- UI ----------
// Faceplate controls that mirror each VST product shot:
// rotary knobs, module panels, hero params, not slider lists.

const A0 = 135, SWEEP = 270; // degrees, matching the real plugin kit
const pt = (r, deg) => [50 + r * Math.cos((deg * Math.PI) / 180), 50 + r * Math.sin((deg * Math.PI) / 180)];
function arc(r, a0, a1) {
  if (Math.abs(a1 - a0) < 0.05) return "";
  const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

// Per-plugin faceplate maps — order and heroes match the product shots / real VST UIs
const FACEPLATES = {
  screw: {
    panels: [
      { title: "Screw", id: "screw", keys: [
        { k: "pitch", hero: true }, { k: "wow" }, { k: "wow_rate" }, { k: "flutter" }, { k: "lowpass" }
      ]},
      { title: "Tone & Space", id: "tone", keys: [
        { k: "bass" }, { k: "rev_mix" }, { k: "rev_decay" }, { k: "rev_size" }, { k: "rev_damp" }, { k: "rev_pre" }
      ]},
      { title: "Output", id: "out", keys: [
        { k: "in_gain" }, { k: "mix" }, { k: "out_gain" }, { k: "width" }, { k: "ceiling" }
      ], bools: ["limiter"] },
    ],
    chop: true,
  },
  racks: {
    panels: [
      { title: "Saturator", id: "sat", keys: [
        { k: "sat_drive" }, { k: "sat_tone" }, { k: "sat_mix" }
      ], choices: ["sat_curve"], bools: ["sat_on", "sat_auto"] },
      { title: "Spatial", id: "sp", keys: [
        { k: "sp_width" }, { k: "sp_haas" }, { k: "sp_pan" }, { k: "sp_mid" }, { k: "sp_side" }, { k: "sp_mono" }
      ], bools: ["sp_on"] },
      { title: "Reactor", id: "lim", keys: [
        { k: "lim_gain" }, { k: "lim_ceiling" }, { k: "lim_release" }
      ], bools: ["lim_on", "lim_adaptive"] },
      { title: "Master", id: "mst", keys: [
        { k: "in_gain" }, { k: "mix" }, { k: "out_gain" }
      ], choices: ["order"] },
    ],
    // EQ bands are dense — tabbed secondary strip
    eqBands: true,
  },
  "harmonic-space": {
    panels: [
      { title: "Amp", id: "amp", keys: [{ k: "amp", hero: true }, { k: "sub" }, { k: "sub_freq" }] },
      { title: "Filters", id: "flt", keys: [{ k: "hpf" }, { k: "lpf" }] },
      { title: "Delay", id: "dly", keys: [
        { k: "dly_mix" }, { k: "dly_time" }, { k: "dly_fb" }, { k: "dly_tone" }
      ], bools: ["dly_pp"] },
      { title: "Reverb", id: "rev", keys: [
        { k: "rev_mix" }, { k: "rev_decay" }, { k: "rev_size" }, { k: "rev_pre" }, { k: "rev_damp" }
      ] },
      { title: "Flanger", id: "fl", keys: [
        { k: "fl_mix" }, { k: "fl_rate" }, { k: "fl_depth" }, { k: "fl_fb" }
      ] },
      { title: "Master", id: "mst", keys: [
        { k: "out_gain" }, { k: "mix" }, { k: "width" }
      ] },
    ],
  },
  "chronos-dynamic-eq": {
    panels: [
      { title: "Master", id: "mst", keys: [
        { k: "in_gain" }, { k: "dyn_amount", hero: true }, { k: "mix" }, { k: "out_gain" }
      ] },
    ],
    bandTabs: true,
  },
  "temporal-pitch-portal": {
    panels: [
      { title: "Portal", id: "portal", keys: [
        { k: "time", hero: true }, { k: "pitch", hero: true }, { k: "glide" }
      ], choices: ["warp_mode", "warp_sync"] },
      { title: "Drift", id: "drift", keys: [{ k: "drift" }, { k: "drift_rate" }] },
      { title: "Tone", id: "tone", keys: [{ k: "tone" }] },
      { title: "Echo", id: "echo", keys: [{ k: "echo_mix" }, { k: "echo_time" }, { k: "echo_fb" }] },
      { title: "Master", id: "mst", keys: [{ k: "out_gain" }, { k: "mix" }] },
    ],
  },
  "chronos-weaver": {
    panels: [
      { title: "Morph", id: "morph", keys: [
        { k: "morph", hero: true }, { k: "weave" }
      ], choices: ["morph_mode", "source"], bools: ["capture"] },
      { title: "Freeze", id: "frz", keys: [{ k: "sustain" }], bools: ["freeze"] },
      { title: "Cloud", id: "cloud", keys: [
        { k: "cloud" }, { k: "grain" }, { k: "density" }, { k: "scatter" }
      ] },
      { title: "LFO", id: "lfo", keys: [{ k: "lfo_depth" }], choices: ["lfo_sync", "lfo_shape"] },
      { title: "Master", id: "mst", keys: [{ k: "out_gain" }, { k: "mix" }] },
    ],
  },
};

function paramById(id) {
  return (st.meta.params || []).find(p => p.id === id);
}

function buildControls() {
  const host = $('.ctls');
  if (!host) return;
  host.innerHTML = '';
  host.className = 'ctls face-host';

  const fp = FACEPLATES[PLUG];
  if (!fp) {
    // fallback: module groups with knobs
    return buildGenericFaceplate(host);
  }

  const rack = document.createElement('div');
  rack.className = 'rack';
  rack.dataset.plugin = PLUG;

  for (const panel of fp.panels) {
    const el = document.createElement('div');
    el.className = 'panel';
    el.dataset.panel = panel.id;
    const h = document.createElement('h3');
    h.innerHTML = panel.title.replace('&', '<i>&amp;</i>');
    el.appendChild(h);

    // bools / power first
    if (panel.bools) {
      const row = document.createElement('div');
      row.className = 'p-row';
      for (const id of panel.bools) {
        const p = paramById(id);
        if (p) row.appendChild(boolControl(p));
      }
      el.appendChild(row);
    }
    if (panel.choices) {
      const row = document.createElement('div');
      row.className = 'p-row';
      for (const id of panel.choices) {
        const p = paramById(id);
        if (p) row.appendChild(choiceControl(p));
      }
      el.appendChild(row);
    }

    const grid = document.createElement('div');
    grid.className = 'grid';
    // hero first layout: if any hero, put it spanning
    const heroes = (panel.keys || []).filter(s => s.hero);
    const normals = (panel.keys || []).filter(s => !s.hero);
    if (heroes.length) {
      const heroRow = document.createElement('div');
      heroRow.className = 'hero-row';
      for (const spec of heroes) {
        const p = paramById(spec.k);
        if (p) heroRow.appendChild(knobControl(p, true));
      }
      el.appendChild(heroRow);
    }
    for (const spec of normals) {
      const p = paramById(spec.k);
      if (p) grid.appendChild(knobControl(p, false));
    }
    el.appendChild(grid);
    rack.appendChild(el);
  }

  // Racks EQ band tabs (simplified visual strip)
  if (fp.eqBands) {
    const eq = document.createElement('div');
    eq.className = 'panel panel-eq';
    eq.innerHTML = '<h3>7-Band EQ</h3>';
    const tabs = document.createElement('div');
    tabs.className = 'eq-tabs';
    const body = document.createElement('div');
    body.className = 'eq-body';
    let active = 0;
    const bands = [];
    for (let n = 1; n <= 7; n++) {
      const freq = paramById(`eq${n}_freq`);
      const gain = paramById(`eq${n}_gain`);
      const q = paramById(`eq${n}_q`);
      if (!freq) continue;
      bands.push({ n, freq, gain, q });
      const t = document.createElement('button');
      t.type = 'button';
      t.textContent = String(n);
      t.dataset.i = bands.length - 1;
      tabs.appendChild(t);
    }
    const show = (i) => {
      active = i;
      [...tabs.children].forEach((b, k) => b.classList.toggle('sel', k === i));
      body.innerHTML = '';
      const b = bands[i];
      if (!b) return;
      if (b.freq) body.appendChild(knobControl(b.freq, false));
      if (b.gain) body.appendChild(knobControl(b.gain, false));
      if (b.q) body.appendChild(knobControl(b.q, false));
      // re-apply values
      for (const id of [b.freq && b.freq.id, b.gain && b.gain.id, b.q && b.q.id]) {
        if (id && st.ui[id]) st.ui[id](st.params[id]);
      }
    };
    tabs.onclick = (e) => {
      const btn = e.target.closest('button');
      if (btn) show(+btn.dataset.i);
    };
    eq.appendChild(tabs);
    eq.appendChild(body);
    rack.insertBefore(eq, rack.children[1] || null);
    show(0);
  }

  // Dynamic EQ band tabs
  if (fp.bandTabs) {
    const eq = document.createElement('div');
    eq.className = 'panel panel-eq wide';
    eq.innerHTML = '<h3>Bands</h3>';
    const tabs = document.createElement('div');
    tabs.className = 'eq-tabs';
    const body = document.createElement('div');
    body.className = 'eq-body band-grid';
    const bands = [];
    for (let n = 1; n <= 7; n++) {
      const on = paramById(`b${n}_on`);
      const type = paramById(`b${n}_type`);
      const freq = paramById(`b${n}_freq`);
      const gain = paramById(`b${n}_gain`);
      const q = paramById(`b${n}_q`);
      const mode = paramById(`b${n}_mode`);
      const thresh = paramById(`b${n}_thresh`);
      const ratio = paramById(`b${n}_ratio`);
      if (!freq) continue;
      bands.push({ n, on, type, freq, gain, q, mode, thresh, ratio });
      const t = document.createElement('button');
      t.type = 'button';
      t.textContent = String(n);
      t.dataset.i = bands.length - 1;
      tabs.appendChild(t);
    }
    const show = (i) => {
      [...tabs.children].forEach((b, k) => b.classList.toggle('sel', k === i));
      body.innerHTML = '';
      const b = bands[i];
      if (!b) return;
      if (b.on) body.appendChild(boolControl(b.on));
      if (b.type) body.appendChild(choiceControl(b.type));
      if (b.mode) body.appendChild(choiceControl(b.mode));
      const knobs = document.createElement('div');
      knobs.className = 'grid';
      for (const p of [b.freq, b.gain, b.q, b.thresh, b.ratio]) {
        if (p && p.kind === 'float') knobs.appendChild(knobControl(p, false));
      }
      body.appendChild(knobs);
      for (const p of [b.on, b.type, b.mode, b.freq, b.gain, b.q, b.thresh, b.ratio]) {
        if (p && st.ui[p.id]) st.ui[p.id](st.params[p.id]);
      }
    };
    tabs.onclick = (e) => {
      const btn = e.target.closest('button');
      if (btn) show(+btn.dataset.i);
    };
    eq.appendChild(tabs);
    eq.appendChild(body);
    rack.appendChild(eq);
    show(0);
  }

  host.appendChild(rack);

  // Chop depth mini knob sits in the existing steps area for Screw
  if (fp.chop) {
    const depth = paramById('chop_depth');
    const slot = document.querySelector('.steps');
    // depth is controlled near steps via existing chop UI; also expose in faceplate if needed
    // pattern/rate already in side or we add compact selects above steps
    ensureChopControls(depth);
  }
}

function ensureChopControls(depthParam) {
  const screen = document.querySelector('.screen');
  if (!screen || PLUG !== 'screw') return;
  let bar = screen.querySelector('.chop-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'chop-bar';
    const steps = screen.querySelector('.steps');
    if (steps) screen.insertBefore(bar, steps);
    else screen.appendChild(bar);
  }
  bar.innerHTML = '';
  const title = document.createElement('span');
  title.className = 'chop-title';
  title.textContent = 'CHOP';
  bar.appendChild(title);
  for (const id of ['chop_pattern', 'chop_rate']) {
    const p = paramById(id);
    if (p) bar.appendChild(choiceControl(p));
  }
  if (depthParam) bar.appendChild(knobControl(depthParam, false, true));
}

function buildGenericFaceplate(host) {
  const ps = st.meta.params.filter(p => p.kind !== 'bypass');
  const mods = [];
  for (const p of ps) {
    const m = p.module || 'Main';
    let g = mods.find(x => x.name === m);
    if (!g) mods.push(g = { name: m, ps: [] });
    g.ps.push(p);
  }
  const rack = document.createElement('div');
  rack.className = 'rack';
  for (const g of mods) {
    const el = document.createElement('div');
    el.className = 'panel';
    el.innerHTML = `<h3>${g.name}</h3>`;
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const p of g.ps) {
      if (p.kind === 'float') grid.appendChild(knobControl(p, false));
      else if (p.kind === 'choice') el.appendChild(choiceControl(p));
      else if (p.kind === 'bool') el.appendChild(boolControl(p));
    }
    el.appendChild(grid);
    rack.appendChild(el);
  }
  host.appendChild(rack);
}

function knobControl(p, hero, mini) {
  const cell = document.createElement('div');
  cell.className = 'knob' + (hero ? ' hero' : '') + (mini ? ' mini' : '');
  cell.dataset.id = p.id;

  const face = document.createElement('div');
  face.className = 'k-face';
  face.setAttribute('role', 'slider');
  face.setAttribute('aria-label', p.name);
  face.setAttribute('aria-valuemin', p.min);
  face.setAttribute('aria-valuemax', p.max);
  face.tabIndex = 0;

  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'k-svg');
  const uid = p.id.replace(/[^a-z0-9]/gi, '');
  // ticks
  let ticks = '';
  for (let i = 0; i <= 10; i++) {
    const a = A0 + (SWEEP * i) / 10;
    const [x0, y0] = pt(i % 5 === 0 ? 44.5 : 45.5, a);
    const [x1, y1] = pt(48.5, a);
    ticks += `<line class="k-tick${i % 5 === 0 ? ' maj' : ''}" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke-width="1.4" stroke-linecap="round"/>`;
  }
  svg.innerHTML = `
    <defs>
      <radialGradient id="kb${uid}" cx="38%" cy="32%" r="62%">
        <stop offset="0%" stop-color="#2e2a3a"/>
        <stop offset="55%" stop-color="#14121c"/>
        <stop offset="100%" stop-color="#06050a"/>
      </radialGradient>
      <linearGradient id="kr${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="rgba(255,255,255,.2)"/>
        <stop offset="100%" stop-color="rgba(0,0,0,.55)"/>
      </linearGradient>
      <filter id="kg${uid}"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>
    <circle class="k-well" cx="50" cy="50" r="47" fill="#0a0810"/>
    ${ticks}
    <path class="k-track" d="${arc(40, A0, A0 + SWEEP)}" fill="none" stroke-width="5" stroke-linecap="round"/>
    <path class="k-ring" d="" fill="none" stroke-width="5" stroke-linecap="round" filter="url(#kg${uid})"/>
    <circle cx="50" cy="54" r="34" fill="rgba(0,0,0,.35)"/>
    <circle class="k-body" cx="50" cy="50" r="31" fill="url(#kb${uid})" stroke="url(#kr${uid})" stroke-width="1.2"/>
    <circle class="k-cap" cx="50" cy="50" r="22" fill="#1a1724" stroke="rgba(0,0,0,.7)" stroke-width="0.8"/>
    <circle cx="50" cy="50" r="21.2" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="0.8"/>
    <line class="k-ptr" x1="50" y1="50" x2="50" y2="24" stroke-width="3.4" stroke-linecap="round"/>
  `;
  face.appendChild(svg);

  const label = document.createElement('div');
  label.className = 'k-label';
  label.textContent = p.name;

  const value = document.createElement('div');
  value.className = 'k-value';
  value.title = 'Click to type · double-click knob to reset';

  cell.append(face, label, value);

  const bipolar = p.min < 0 && p.max > 0;

  const ui = (v) => {
    const t = toNorm(p, v);
    const ang = A0 + t * SWEEP;
    const [px, py] = pt(26, ang);
    const ptr = svg.querySelector('.k-ptr');
    ptr.setAttribute('x2', px.toFixed(2));
    ptr.setAttribute('y2', py.toFixed(2));
    const ring = svg.querySelector('.k-ring');
    if (bipolar) {
      const mid = toNorm(p, 0);
      const a = Math.min(t, mid), b = Math.max(t, mid);
      ring.setAttribute('d', arc(40, A0 + a * SWEEP, A0 + b * SWEEP));
    } else {
      ring.setAttribute('d', arc(40, A0, A0 + Math.max(0.001, t) * SWEEP));
    }
    value.textContent = fmt(p, v);
    face.setAttribute('aria-valuenow', v);
    face.setAttribute('aria-valuetext', fmt(p, v));
  };

  let dragging = false, startY = 0, startT = 0;
  face.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    face.setPointerCapture(e.pointerId);
    dragging = true; startY = e.clientY; startT = toNorm(p, st.params[p.id]);
    cell.classList.add('active');
  });
  face.addEventListener('pointermove', e => {
    if (!dragging) return;
    const sens = e.shiftKey ? 0.0012 : 0.0045;
    let t = Math.min(1, Math.max(0, startT + (startY - e.clientY) * sens));
    let v = fromNorm(p, t);
    const d = parseInt(p.decimals, 10);
    if (!isNaN(d)) v = +v.toFixed(Math.max(d, p.max - p.min <= 2 ? 3 : d));
    set(p.id, v, true); ui(v); markCustom();
  });
  const end = e => { dragging = false; cell.classList.remove('active'); try { face.releasePointerCapture(e.pointerId); } catch (_) {} };
  face.addEventListener('pointerup', end);
  face.addEventListener('pointercancel', end);
  face.addEventListener('dblclick', () => { set(p.id, p.def); markCustom(); });
  face.addEventListener('wheel', e => {
    e.preventDefault();
    const t = toNorm(p, st.params[p.id]) + (e.deltaY > 0 ? -0.02 : 0.02) * (e.shiftKey ? 0.25 : 1);
    let v = fromNorm(p, Math.min(1, Math.max(0, t)));
    const d = parseInt(p.decimals, 10);
    if (!isNaN(d)) v = +v.toFixed(Math.max(d, 1));
    set(p.id, v); markCustom();
  }, { passive: false });
  face.addEventListener('keydown', e => {
    const dir = e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    const step = (e.shiftKey ? 0.01 : 0.05) * dir;
    let v = fromNorm(p, Math.min(1, Math.max(0, toNorm(p, st.params[p.id]) + step)));
    set(p.id, v); markCustom();
  });
  value.addEventListener('click', () => {
    const raw = prompt(p.name, String(st.params[p.id]));
    if (raw == null) return;
    let v = parseFloat(raw);
    if (isNaN(v)) return;
    v = Math.min(p.max, Math.max(p.min, v));
    set(p.id, v); markCustom();
  });

  st.ui[p.id] = ui;
  return cell;
}

function choiceControl(p) {
  const wrap = document.createElement('div');
  wrap.className = 'choice-wrap';
  const lab = document.createElement('span');
  lab.className = 'c-lab';
  lab.textContent = p.name;
  wrap.appendChild(lab);
  const short = p.choices && p.choices.length <= 6 && p.choices.every(c => String(c).length <= 10);
  if (short) {
    const seg = document.createElement('div');
    seg.className = 'seg';
    p.choices.forEach(c => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = c;
      b.onclick = () => { set(p.id, c); markCustom(); };
      seg.appendChild(b);
    });
    st.ui[p.id] = v => [...seg.children].forEach(b => b.classList.toggle('sel', b.textContent === v));
    wrap.appendChild(seg);
  } else {
    const s = document.createElement('select');
    s.setAttribute('aria-label', p.name);
    (p.choices || []).forEach(c => s.add(new Option(c, c)));
    s.onchange = () => { set(p.id, s.value, true); markCustom(); };
    st.ui[p.id] = v => { s.value = v; };
    wrap.appendChild(s);
  }
  return wrap;
}

function boolControl(p) {
  if (PLUG === 'chronos-weaver' && p.id === 'capture') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn mom';
    b.textContent = '◉ Capture B';
    b.onclick = () => { set('capture', true); setTimeout(() => set('capture', false), 400); };
    st.ui[p.id] = v => b.classList.toggle('primary', !!v);
    return b;
  }
  const lab = document.createElement('label');
  lab.className = 'sw-lab';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sw';
  b.setAttribute('role', 'switch');
  b.setAttribute('aria-label', p.name);
  b.onclick = () => { set(p.id, !st.params[p.id]); markCustom(); };
  const span = document.createElement('span');
  span.textContent = p.name;
  lab.append(b, span);
  st.ui[p.id] = v => { b.classList.toggle('on', !!v); b.setAttribute('aria-checked', !!v); };
  return lab;
}

// Screw: the chop gate's 16 steps, drawn like the plugin (click cycles full → half → off; editing switches to Custom)
let stepEls = null;
function buildSteps() {
  const host = $('.steps'); if (!host || PLUG !== 'screw') return; host.style.display = 'grid'; stepEls = [];
  if (!Array.isArray(st.params.custom_pattern)) st.params.custom_pattern = CHOP_PATTERNS[5][1].slice();
  for (let i = 0; i < 16; i++) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Chop step ' + (i + 1));
    b.onclick = () => { const cur = patternNow().slice(); cur[i] = cur[i] === 2 ? 1 : cur[i] === 1 ? 0 : 2; st.params.custom_pattern = cur; send({ params: { custom_pattern: cur } }); set('chop_pattern', 'Custom'); markCustom(); };
    host.appendChild(b); stepEls.push(b); }
}
function patternNow() { const n = st.params.chop_pattern; const f = CHOP_PATTERNS.find(p => p[0] === n); return f ? f[1] : st.params.custom_pattern; }
function drawSteps() { if (!stepEls) return; const pat = patternNow(), on = st.playing && st.info && !st.params.bypass ? st.info.step : -1;
  stepEls.forEach((b, i) => { b.dataset.l = pat[i]; b.classList.toggle('now', i === on); }); }
function markCustom() { const s = $('#preset'); if (s.value && !s.value.endsWith('*')) { /* keep name, flag edits */ $('.pdesc').dataset.edited = '1'; $('.pdesc').textContent = (st.meta.presets[s.value] || {}).description + ' · edited'; } }
function applyPreset(name) {
  const pr = st.meta.presets[name]; if (!pr) return; const keep = st.params.bypass;
  const next = { ...st.defs, ...pr.params, bypass: keep, capture: false }; Object.assign(st.params, next); send({ params: next });
  for (const id in st.ui) st.ui[id](st.params[id]); $('.pdesc').textContent = pr.description || ''; $('.pdesc').dataset.edited = '';
}
function setAB(byp) { set('bypass', byp); $('.ab .a').classList.toggle('sel', !byp); $('.ab .b').classList.toggle('sel', byp); }

// ---------- drawing ----------
function fitCanvas(cv) { const r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2); const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } return d; }
function buildPeaks() { const b = st.buf, n = 1200, L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L, len = st.isLoop ? Math.min(b.length, Math.round(LOOP_SEC * b.sampleRate)) : b.length, pk = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.floor(i * len / n), z = Math.floor((i + 1) * len / n); let m = 0; for (let k = a; k < z; k += 4) m = Math.max(m, Math.abs(L[k]), Math.abs(R[k])); pk[i] = m; } st.peaks = pk; }
const FMIN = 20, FMAX = 20000, DBMIN = -96, DBMAX = 0;
function drawSpectrum(cv) {
  const d = fitCanvas(cv), g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
  const fx = f => Math.log(f / FMIN) / Math.log(FMAX / FMIN) * W, dy = db => (1 - (db - DBMIN) / (DBMAX - DBMIN)) * H;
  g.strokeStyle = 'rgba(154,145,176,.12)'; g.lineWidth = 1; g.fillStyle = 'rgba(154,145,176,.55)'; g.font = `${10 * d}px JetBrains Mono, monospace`;
  for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) { const x = fx(f); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + 'k' : f, x + 3 * d, H - 6 * d); }
  for (let db = -84; db < 0; db += 12) { const y = dy(db); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  if (!st.ctx) return; const sr = st.ctx.sampleRate;
  const curve = an => { const a = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(a); const pts = []; const cols = Math.min(W, 600);
    for (let i = 0; i <= cols; i++) { const f0 = FMIN * Math.pow(FMAX / FMIN, i / cols), f1 = FMIN * Math.pow(FMAX / FMIN, (i + 1) / cols); let k0 = Math.floor(f0 / sr * an.fftSize), k1 = Math.max(k0, Math.floor(f1 / sr * an.fftSize)); let m = -200;
      for (let k = k0; k <= k1 && k < a.length; k++) m = Math.max(m, a[k]); pts.push([i / cols * W, dy(Math.max(DBMIN, m + 6))]); } return pts; };
  if (st.playing) {
    const pin = curve(st.anIn); g.beginPath(); pin.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.strokeStyle = 'rgba(220,214,236,.35)'; g.lineWidth = 1.2 * d; g.stroke();
    const po = curve(st.anOut); const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, ACC + 'cc'); grd.addColorStop(1, ACC2 + '08');
    g.beginPath(); g.moveTo(0, H); po.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(W, H); g.closePath(); g.fillStyle = grd; g.globalAlpha = .45; g.fill(); g.globalAlpha = 1;
    g.beginPath(); po.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.strokeStyle = ACC; g.lineWidth = 1.8 * d; g.shadowColor = ACC; g.shadowBlur = 10 * d; g.stroke(); g.shadowBlur = 0;
  }
  const I = st.info; if (PLUG === 'chronos-weaver' && I && I.bdb && st.playing) { g.beginPath(); I.bdb.forEach((v, j) => { const f = 20 * Math.pow(1000, (j + 0.5) / 32), x = fx(f), y = dy(Math.max(DBMIN, v)); j ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.setLineDash([5 * d, 4 * d]); g.strokeStyle = ACC2; g.lineWidth = 1.4 * d; g.stroke(); g.setLineDash([]); }
}
function drawWave(cv) {
  const d = fitCanvas(cv), g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H); if (!st.peaks) return;
  const pk = st.peaks, n = pk.length, pos = st.buf ? position() / (st.isLoop ? LOOP_SEC : st.buf.duration) : 0;
  for (let x = 0; x < W; x += 2 * d) { const v = pk[Math.min(n - 1, Math.floor(x / W * n))], h = Math.max(1, v * H * 0.9); g.fillStyle = x / W < pos && st.playing ? ACC : 'rgba(154,145,176,.38)'; g.fillRect(x, (H - h) / 2, 1.2 * d, h); }
  if (st.playing) { g.fillStyle = '#fff'; g.fillRect(pos * W, 0, 1.5 * d, H); }
  if (st.isLoop) { g.fillStyle = 'rgba(154,145,176,.5)'; g.font = `${9 * d}px JetBrains Mono, monospace`; for (let b = 1; b < 4; b++) g.fillRect(b / 4 * W, 0, 1, 5 * d); }
}
const bars = {};
function drawMeter() {
  const el = $('.meter'); if (!st.playing || !st.anL) { for (const k of ['l', 'r']) { el.querySelector('.' + k + ' i').style.width = '0%'; } return; }
  const t = new Float32Array(st.anL.fftSize); const lvl = [];
  for (const [k, an] of [['l', st.anL], ['r', st.anR]]) { an.getFloatTimeDomainData(t); let pk = 0, s = 0; for (const v of t) { pk = Math.max(pk, Math.abs(v)); s += v * v; } lvl.push([20 * Math.log10(pk + 1e-9), 10 * Math.log10(s / t.length + 1e-12)]); }
  lvl.forEach(([pk, rms], i) => { const k = i ? 'r' : 'l', pc = v => Math.max(0, Math.min(100, (v + 60) / 60 * 100)); st.hold[i] = Math.max(pk, st.hold[i] - 0.4);
    el.querySelector('.' + k + ' i').style.width = pc(rms + 3).toFixed(1) + '%'; el.querySelector('.' + k + ' b').style.left = pc(st.hold[i]).toFixed(1) + '%'; });
  el.querySelector('.mval').textContent = `peak ${Math.max(...st.hold).toFixed(1)} dBFS`;
}
function readout() {
  const I = st.info, o = $('.readout'); if (!I || !st.playing) { o.textContent = st.params.bypass ? 'BYPASS' : ''; return; }
  const db = g => (20 * Math.log10(Math.max(g, 1e-6))).toFixed(1); let s = '';
  if (PLUG === 'screw') s = `LIMIT GR ${db(I.gr)} dB\nCHOP STEP ${String(I.step + 1).padStart(2, '0')}/16`;
  else if (PLUG === 'racks') s = `REACTOR GR ${db(I.gr)} dB\nCORRELATION ${I.corr.toFixed(2)}`;
  else if (PLUG === 'harmonic-space') s = `CORRELATION ${I.corr.toFixed(2)}`;
  else if (PLUG === 'chronos-dynamic-eq') s = 'DYN dB  ' + I.dyn.map(v => (v >= 0 ? '+' : '') + v.toFixed(1)).join(' ');
  else if (PLUG === 'temporal-pitch-portal') s = `PITCH ${I.pitch >= 0 ? '+' : ''}${I.pitch.toFixed(2)} st\nWARP PERIOD ${'▮'.repeat(Math.round(I.phase * 8))}${'▯'.repeat(8 - Math.round(I.phase * 8))}`;
  else if (PLUG === 'chronos-weaver') s = `MORPH ${(I.morph * 100).toFixed(0)}%  FREEZE ${(I.freeze * 100).toFixed(0)}%\nB ${st.params.source === 'Snapshot' ? (I.hasSnapshot ? 'SNAPSHOT HELD' : 'NO SNAPSHOT · PRESS CAPTURE B') : 'PAST ' + Math.round(st.params.weave) + ' ms'}`;
  o.textContent = (st.params.bypass ? 'BYPASS (A/B)\n' : '') + s;
}
function frame() { drawSpectrum($('#spec')); drawWave($('.wave')); drawMeter(); readout(); drawSteps(); requestAnimationFrame(frame); }

// ---------- boot ----------
async function boot() {
  const r = await fetch(META); st.meta = await r.json();
  for (const p of st.meta.params) st.defs[p.id] = p.kind === 'bypass' ? false : p.kind === 'choice' ? p.choices[p.def] : p.def;
  Object.assign(st.params, st.defs); buildControls(); buildSteps(); for (const id in st.ui) st.ui[id](st.params[id]);
  const sel = $('#preset'); sel.add(new Option('— Factory presets —', ''));
  const names = Object.keys(st.meta.presets).sort((a, b) => (a === 'Init') - (b === 'Init') || a.localeCompare(b)); for (const n of names) sel.add(new Option(n, n));
  sel.onchange = () => sel.value && applyPreset(sel.value);
  const first = root.dataset.preset; if (first && st.meta.presets[first]) { sel.value = first; applyPreset(first); }
  $('.play').onclick = toggle; $('.ab .a').onclick = () => setAB(false); $('.ab .b').onclick = () => setAB(true);
  $('.exp').onclick = exportWav; $('.load').onclick = () => $('#file').click(); $('#file').onchange = e => loadFile(e.target.files[0]); $('.usedemo').onclick = useDemo;
  $('#bpm').onchange = e => setBpm(e.target.value);
  $('.wave').onclick = e => { if (!st.playing) return; const r = e.currentTarget.getBoundingClientRect(), dur = st.isLoop ? LOOP_SEC : st.buf.duration; const off = (e.clientX - r.left) / r.width * dur; stopNow(() => startAt(off)); };
  const con = root; ['dragenter', 'dragover'].forEach(t => con.addEventListener(t, e => { e.preventDefault(); con.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(t => con.addEventListener(t, e => { e.preventDefault(); if (t === 'drop' || e.target === con) con.classList.remove('drag'); }));
  con.addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadFile(f); });
  document.addEventListener('keydown', e => { if (e.code === 'Space' && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); toggle(); } });
  await loadDemo(); $('.srcname').textContent = st.name; requestAnimationFrame(frame);
}
window.NoDAWDemo = { ready: boot().then(() => true).catch(e => { err('Demo failed to load: ' + e.message); throw e; }), selfTest, state: st,
  async workletLoads() { const oc = new OfflineAudioContext(2, 128, 44100); await oc.audioWorklet.addModule(WORKLET); new AudioWorkletNode(oc, PROC, { outputChannelCount: [2] }); return true; } };
