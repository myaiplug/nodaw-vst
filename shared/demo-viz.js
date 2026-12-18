// NoDAW spectrum + chop + header visualizer (VST product-shot parity)
import { CHOP_PATTERNS } from './dsp.js';

const FMIN = 20, FMAX = 20000, DBMIN = -84, DBMAX = 6;

export function createVisualizer({ st, set, $, PLUG, ACC, ACC2, send, toNorm, fromNorm, fmt }) {
  let stepEls = null;
  let dragHandle = null;

  function fitCanvas(cv) {
    const d = Math.min(2, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    const w = Math.max(1, Math.floor(r.width * d)), h = Math.max(1, Math.floor(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    return d;
  }

  function paramById(id) {
    return (st.meta && st.meta.params || []).find(p => p.id === id);
  }

  function fx(f, W) { return Math.log(Math.max(FMIN, f) / FMIN) / Math.log(FMAX / FMIN) * W; }
  function fFromX(x, W) { return FMIN * Math.pow(FMAX / FMIN, x / W); }
  function dy(db, H) { return (1 - (db - DBMIN) / (DBMAX - DBMIN)) * H; }

  function drawSpectrum(cv) {
    if (!cv) return;
    const d = fitCanvas(cv), g = cv.getContext('2d'), W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#07050c'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(154,145,176,.10)'; g.lineWidth = 1;
    g.fillStyle = 'rgba(154,145,176,.45)'; g.font = `${10 * d}px "JetBrains Mono", monospace`;
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      const x = fx(f, W); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      g.fillText(f >= 1000 ? (f / 1000) + 'k' : String(f), x + 3 * d, H - 5 * d);
    }
    for (let db = -72; db <= 0; db += 12) {
      const y = dy(db, H); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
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
        pts.push([i / cols * W, dy(Math.max(DBMIN, m + 6), H)]);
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
    const lp = st.params.lowpass;
    if (lp != null && Number.isFinite(+lp)) {
      const x = fx(+lp, W);
      const y = dy(-6, H);
      g.strokeStyle = 'rgba(244,240,255,.55)'; g.lineWidth = 1 * d;
      g.beginPath(); g.moveTo(x, 8 * d); g.lineTo(x, H - 8 * d); g.stroke();
      g.fillStyle = '#f4f0ff';
      g.beginPath(); g.arc(x, y, 5.5 * d, 0, Math.PI * 2); g.fill();
      g.strokeStyle = ACC; g.lineWidth = 1.5 * d; g.stroke();
    }
    const ro = document.querySelector('.readout');
    if (ro && st.params.pitch != null) {
      const stSem = +st.params.pitch;
      const speed = Math.pow(2, stSem / 12) * 100;
      ro.textContent = speed.toFixed(1) + '% SPEED';
    }
  }

  function wireSpectrumHandles(cv) {
    if (!cv || cv.dataset.handles === '1') return;
    cv.dataset.handles = '1';
    const hit = (e) => {
      const r = cv.getBoundingClientRect();
      const x = (e.clientX - r.left) * (cv.width / r.width);
      return fFromX(x, cv.width);
    };
    cv.addEventListener('pointerdown', e => {
      const p = paramById('lowpass');
      if (!p) return;
      dragHandle = 'lp';
      cv.setPointerCapture(e.pointerId);
      const f = Math.min(p.max, Math.max(p.min, hit(e)));
      set('lowpass', f);
      e.preventDefault();
    });
    cv.addEventListener('pointermove', e => {
      if (dragHandle !== 'lp') return;
      const p = paramById('lowpass');
      if (!p) return;
      const f = Math.min(p.max, Math.max(p.min, hit(e)));
      set('lowpass', f);
    });
    cv.addEventListener('pointerup', e => {
      dragHandle = null;
      try { cv.releasePointerCapture(e.pointerId); } catch (_) {}
    });
  }

  function patternNow() {
    const n = st.params.chop_pattern;
    const f = CHOP_PATTERNS.find(p => p[0] === n);
    return f ? f[1].slice() : (Array.isArray(st.params.custom_pattern) ? st.params.custom_pattern.slice() : new Array(16).fill(0));
  }

  function buildChopStrip() {
    if (PLUG !== 'screw') return;
    const screen = document.querySelector('.screen');
    if (!screen) return;
    let strip = screen.querySelector('.chop-strip');
    if (!strip) {
      strip = document.createElement('div');
      strip.className = 'chop-strip';
      const steps = screen.querySelector('.steps');
      if (steps) screen.insertBefore(strip, steps);
      else screen.appendChild(strip);
    }
    strip.innerHTML = '';
    const title = document.createElement('div');
    title.className = 'chop-title'; title.textContent = 'CHOP';
    strip.appendChild(title);

    const patP = paramById('chop_pattern');
    const rateP = paramById('chop_rate');
    const depthP = paramById('chop_depth');

    if (patP) {
      const wrap = document.createElement('div'); wrap.className = 'chop-field';
      const lab = document.createElement('label'); lab.textContent = 'PATTERN';
      const sel = document.createElement('select');
      const choices = patP.choices || CHOP_PATTERNS.map(p => p[0]);
      for (const c of choices) {
        const o = document.createElement('option');
        o.value = typeof c === 'string' ? c : c;
        o.textContent = o.value;
        sel.appendChild(o);
      }
      sel.value = st.params.chop_pattern || patP.def || choices[0];
      sel.onchange = () => set('chop_pattern', sel.value);
      st.ui.chop_pattern = v => { sel.value = v; };
      wrap.appendChild(lab); wrap.appendChild(sel); strip.appendChild(wrap);
    }
    if (rateP) {
      const wrap = document.createElement('div'); wrap.className = 'chop-field';
      const lab = document.createElement('label'); lab.textContent = 'RATE';
      const sel = document.createElement('select');
      for (const c of (rateP.choices || ['1/8', '1/4', '1/16'])) {
        const o = document.createElement('option'); o.value = c; o.textContent = c; sel.appendChild(o);
      }
      sel.value = st.params.chop_rate || rateP.def || '1/8';
      sel.onchange = () => set('chop_rate', sel.value);
      st.ui.chop_rate = v => { sel.value = v; };
      wrap.appendChild(lab); wrap.appendChild(sel); strip.appendChild(wrap);
    }
    if (depthP) {
      const wrap = document.createElement('div'); wrap.className = 'chop-field chop-depth';
      const lab = document.createElement('label'); lab.textContent = 'DEPTH';
      const val = document.createElement('div'); val.className = 'chop-depth-val';
      const range = document.createElement('input');
      range.type = 'range'; range.min = 0; range.max = 1; range.step = 0.01;
      const cur = st.params.chop_depth != null ? st.params.chop_depth : depthP.def;
      range.value = toNorm ? toNorm(depthP, cur) : cur;
      val.textContent = fmt ? fmt(depthP, cur) : String(cur);
      range.oninput = () => {
        const v = toNorm && fromNorm ? fromNorm(depthP, +range.value) : +range.value;
        set('chop_depth', v);
        val.textContent = fmt ? fmt(depthP, v) : String(v);
      };
      st.ui.chop_depth = v => {
        if (toNorm) range.value = toNorm(depthP, v);
        val.textContent = fmt ? fmt(depthP, v) : String(v);
      };
      wrap.appendChild(lab); wrap.appendChild(range); wrap.appendChild(val); strip.appendChild(wrap);
    }
  }

  function buildSteps() {
    const host = document.querySelector('.steps');
    if (!host || PLUG !== 'screw') return;
    host.style.display = 'grid';
    host.innerHTML = '';
    stepEls = [];
    if (!Array.isArray(st.params.custom_pattern)) {
      st.params.custom_pattern = (CHOP_PATTERNS[5] && CHOP_PATTERNS[5][1] ? CHOP_PATTERNS[5][1].slice() : new Array(16).fill(1));
    }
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
    stepEls.forEach((b, i) => {
      b.dataset.l = String(pat[i] != null ? pat[i] : 0);
      b.classList.toggle('now', i === on);
    });
  }

  function levelFromAnalyser(an) {
    if (!an) return { peak: -90, rms: -90 };
    const data = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(data);
    let peak = 0, sum = 0;
    for (let i = 0; i < data.length; i++) {
      const x = Math.abs(data[i]); if (x > peak) peak = x; sum += data[i] * data[i];
    }
    const rms = Math.sqrt(sum / data.length);
    return { peak: 20 * Math.log10(peak + 1e-9), rms: 20 * Math.log10(rms + 1e-9) };
  }

  function upgradeMeters() {
    const box = document.querySelector('.box .meter') || document.querySelector('.meter');
    if (!box || box.dataset.vst === '1') return;
    box.dataset.vst = '1';
    box.classList.add('vst-meters');
    box.innerHTML =
      '<div class="vm-col"><span class="vm-lab">IN</span><div class="vm-bar"><i class="vm-in"></i></div></div>' +
      '<div class="vm-col"><span class="vm-lab">OUT</span><div class="vm-bar"><i class="vm-out"></i></div></div>' +
      '<div class="vm-col"><span class="vm-lab">GR</span><div class="vm-bar gr"><i class="vm-gr"></i></div></div>' +
      '<div class="mval">— dBFS</div>';
  }

  function drawMeterBars() {
    const setH = (sel, db) => {
      const el = document.querySelector(sel);
      if (!el) return;
      const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
      el.style.height = pct + '%';
    };
    const out = levelFromAnalyser(st.anOut);
    const inn = levelFromAnalyser(st.anIn);
    setH('.vm-in', inn.peak);
    setH('.vm-out', out.peak);
    const gr = Math.min(0, out.peak - Math.max(inn.peak, out.peak));
    setH('.vm-gr', Math.abs(gr) > 0.5 ? -Math.abs(gr) : -90);
    const mv = document.querySelector('.mval');
    if (mv) mv.textContent = (out.peak > -90 ? out.peak.toFixed(1) : '—') + ' dBFS';
    st.lastPeak = [out.peak, out.peak];
    st.lastRms = [out.rms, out.rms];
  }

  function buildHeader() {
    const cons = document.querySelector('#demo .in') || document.querySelector('.console .in');
    if (!cons || cons.querySelector('.vst-header')) return;
    const hdr = document.createElement('div');
    hdr.className = 'vst-header';
    const plug = (PLUG || 'plugin').replace(/-/g, ' ').toUpperCase();
    hdr.innerHTML =
      '<div class="vh-brand">NODAW <span>' + plug + '</span></div>' +
      '<div class="vh-preset" id="vh-preset"></div>' +
      '<div class="vh-actions">' +
      '<button type="button" class="vh-ab a sel" data-ab="a">A</button>' +
      '<button type="button" class="vh-ab b" data-ab="b">B</button>' +
      '<button type="button" class="vh-bypass" id="vh-bypass">BYPASS</button>' +
      '</div>';
    cons.insertBefore(hdr, cons.firstChild);

    const syncPreset = () => {
      const sel = document.querySelector('#preset');
      const el = hdr.querySelector('#vh-preset');
      if (el && sel) el.textContent = sel.value || 'Preset';
    };
    const sel = document.querySelector('#preset');
    if (sel) {
      sel.addEventListener('change', syncPreset);
      syncPreset();
    }
    hdr.querySelectorAll('.vh-ab').forEach(btn => {
      btn.onclick = () => {
        const isB = btn.dataset.ab === 'b';
        set('bypass', isB ? 1 : 0);
        hdr.querySelectorAll('.vh-ab').forEach(b => b.classList.toggle('sel', b === btn));
        const sideA = document.querySelector('.ab .a');
        const sideB = document.querySelector('.ab .b');
        if (sideA && sideB) {
          sideA.classList.toggle('sel', !isB);
          sideB.classList.toggle('sel', isB);
        }
        const by = hdr.querySelector('#vh-bypass');
        if (by) by.classList.toggle('on', isB);
      };
    });
    const by = hdr.querySelector('#vh-bypass');
    if (by) {
      by.onclick = () => {
        const next = st.params.bypass ? 0 : 1;
        set('bypass', next);
        by.classList.toggle('on', !!next);
        hdr.querySelectorAll('.vh-ab').forEach(b => b.classList.toggle('sel', (b.dataset.ab === 'b') === !!next));
      };
    }
  }

  function tick() {
    const spec = document.querySelector('#spec');
    if (spec) {
      drawSpectrum(spec);
      wireSpectrumHandles(spec);
    }
    drawSteps();
    drawMeterBars();
  }

  function init() {
    buildHeader();
    buildChopStrip();
    buildSteps();
    upgradeMeters();
  }

  return { buildSteps, buildChopStrip, buildHeader, upgradeMeters, drawSteps, drawSpectrum, tick, init, fitCanvas };
}
