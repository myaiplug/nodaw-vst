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
