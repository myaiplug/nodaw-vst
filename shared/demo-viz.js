// NoDAW spectrum + chop visualizer (VST product-shot parity)
import { CHOP_PATTERNS } from './dsp.js';

const FMIN = 20, FMAX = 20000, DBMIN = -84, DBMAX = 6;

export function createVisualizer({ st, set, $, PLUG, ACC, ACC2, send }) {
  let stepEls = null;

  function fitCanvas(cv) {
    const d = Math.min(2, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.floor(r.width * d)), h = Math.max(1, Math.floor(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return d;
  }

  function drawSpectrum(cv) {
    if (!cv) return;
    const d = fitCanvas(cv), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#07050c'; g.fillRect(0, 0, W, H);
    const fx = f => Math.log(f / FMIN) / Math.log(FMAX / FMIN) * W;
    const dy = db => (1 - (db - DBMIN) / (DBMAX - DBMIN)) * H;
    g.strokeStyle = 'rgba(154,145,176,.10)'; g.lineWidth = 1;
    g.fillStyle = 'rgba(154,145,176,.45)'; g.font = `${10 * d}px "JetBrains Mono", monospace`;
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      const x = fx(f); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      g.fillText(f >= 1000 ? (f / 1000) + 'k' : String(f), x + 3 * d, H - 5 * d);
    }
    for (let db = -72; db <= 0; db += 12) {
      const y = dy(db); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }
    if (!st.ctx || !st.anIn || !st.anOut) return;
    const sr = st.ctx.sampleRate;
    const curve = an => {
      const a = new Float32Array(an.frequencyBinCount);
      an.getFloatFrequencyData(a);
      const pts = [], cols = Math.min(W, 640);
      for (let i = 0; i <= cols; i++) {
        const f0 = FMIN * Math.pow(FMAX / FMIN, i / cols);
        const f1 = FMIN * Math.pow(FMAX / FMIN, (i + 1) / cols);
        let k0 = Math.floor(f0 / sr * an.fftSize), k1 = Math.max(k0, Math.floor(f1 / sr * an.fftSize));
        let m = -200;
        for (let k = k0; k <= k1 && k < a.length; k++) m = Math.max(m, a[k]);
        pts.push([i / cols * W, dy(Math.max(DBMIN, m + 6))]);
      }
      return pts;
    };
    if (st.playing || st.paused) {
      const pin = curve(st.anIn);
      g.beginPath(); pin.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.strokeStyle = 'rgba(220,214,236,.35)'; g.lineWidth = 1.2 * d; g.stroke();
      const po = curve(st.anOut);
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, ACC + '99'); grd.addColorStop(1, ACC2 + '05');
      g.beginPath(); g.moveTo(0, H); po.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(W, H); g.closePath();
      g.fillStyle = grd; g.fill();
      g.beginPath(); po.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
      g.strokeStyle = ACC; g.lineWidth = 1.6 * d; g.stroke();
    }
  }

  function patternNow() {
    const n = st.params.chop_pattern;
    const f = CHOP_PATTERNS.find(p => p[0] === n);
    return f ? f[1].slice() : (Array.isArray(st.params.custom_pattern) ? st.params.custom_pattern.slice() : new Array(16).fill(0));
  }

  function buildSteps() {
    const host = document.querySelector('.steps');
    if (!host || PLUG !== 'screw') return;
    host.style.display = 'grid';
    host.innerHTML = '';
    stepEls = [];
    if (!Array.isArray(st.params.custom_pattern)) st.params.custom_pattern = (CHOP_PATTERNS[5] && CHOP_PATTERNS[5][1] ? CHOP_PATTERNS[5][1].slice() : new Array(16).fill(1));
    for (let i = 0; i < 16; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', 'Chop step ' + (i + 1));
      b.onclick = () => {
        const cur = patternNow();
        cur[i] = cur[i] === 2 ? 1 : cur[i] === 1 ? 0 : 2;
        st.params.custom_pattern = cur;
        if (send) send({ params: { custom_pattern: cur } });
        set('chop_pattern', 'Custom');
      };
      host.appendChild(b);
      stepEls.push(b);
    }
  }

  function drawSteps() {
    if (!stepEls) return;
    const pat = patternNow();
    const on = st.playing && st.info && !st.params.bypass ? st.info.step : -1;
    stepEls.forEach((b, i) => { b.dataset.l = String(pat[i] != null ? pat[i] : 0); b.classList.toggle('now', i === on); });
  }

  function levelFromAnalyser(an) {
    if (!an) return { peak: -90, rms: -90 };
    const data = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(data);
    let peak = 0, sum = 0;
    for (let i = 0; i < data.length; i++) { const x = Math.abs(data[i]); if (x > peak) peak = x; sum += data[i] * data[i]; }
    const rms = Math.sqrt(sum / data.length);
    return { peak: 20 * Math.log10(peak + 1e-9), rms: 20 * Math.log10(rms + 1e-9) };
  }

  function drawMeterBars() {
    const fill = (sel, db) => {
      const el = document.querySelector(sel);
      if (!el) return;
      const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
      el.style.width = pct + '%';
    };
    const out = levelFromAnalyser(st.anOut);
    fill('.bar.l > i', out.peak);
    fill('.bar.r > i', out.rms);
    const mv = document.querySelector('.mval');
    if (mv) mv.textContent = (out.peak > -90 ? out.peak.toFixed(1) : '—') + ' dBFS';
    st.lastPeak = [out.peak, out.peak];
    st.lastRms = [out.rms, out.rms];
  }

  function tick() {
    const spec = document.querySelector('#spec');
    if (spec) drawSpectrum(spec);
    drawSteps();
    drawMeterBars();
  }

  return { buildSteps, drawSteps, drawSpectrum, tick, fitCanvas };
}
