// NoDAW rotary faceplate controls
import { A0, SWEEP, arc, FACEPLATES } from './faceplates.js';

export function createFaceplateUI({ st, set, toNorm, fromNorm, fmt, ACC, ACC2, PLUG }) {
  function paramById(id) {
    return (st.meta && st.meta.params || []).find(p => p.id === id);
  }
  function markCustom() {
    const sel = document.querySelector('#preset');
    if (sel) sel.dataset.custom = '1';
  }
  function knobControl(p, hero) {
    const cell = document.createElement('div');
    cell.className = 'knob' + (hero ? ' hero' : '');
    cell.dataset.id = p.id;
    const face = document.createElement('div');
    face.className = 'k-face';
    const uid = 'k' + String(p.id).replace(/[^a-z0-9]/gi, '');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('class', 'k-svg');
    svg.innerHTML =
      '<defs><linearGradient id="kr' + uid + '" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="' + ACC + '"/><stop offset="100%" stop-color="' + ACC2 + '"/></linearGradient></defs>' +
      '<circle cx="50" cy="50" r="42" fill="#12101a" stroke="rgba(220,214,236,.12)" stroke-width="2"/>' +
      '<path class="k-track" fill="none" stroke="rgba(220,214,236,.18)" stroke-width="5" stroke-linecap="round"/>' +
      '<path class="k-arc" fill="none" stroke="url(#kr' + uid + ')" stroke-width="5" stroke-linecap="round"/>' +
      '<line class="k-needle" x1="50" y1="50" x2="50" y2="18" stroke="#f4f0ff" stroke-width="2.5" stroke-linecap="round"/>' +
      '<circle cx="50" cy="50" r="6" fill="#1a1624" stroke="' + ACC + '" stroke-width="1.5"/>';
    face.appendChild(svg);
    const lab = document.createElement('div'); lab.className = 'k-label'; lab.textContent = p.name || p.id;
    const val = document.createElement('div'); val.className = 'k-val';
    cell.appendChild(face); cell.appendChild(lab); cell.appendChild(val);
    const track = svg.querySelector('.k-track');
    const arcEl = svg.querySelector('.k-arc');
    const needle = svg.querySelector('.k-needle');
    track.setAttribute('d', arc(40, A0, A0 + SWEEP));
    function ui(v) {
      const t = toNorm(p, v);
      const ang = A0 + SWEEP * t;
      arcEl.setAttribute('d', arc(40, A0, ang));
      const rad = (ang * Math.PI) / 180;
      needle.setAttribute('x2', (50 + 32 * Math.cos(rad)).toFixed(2));
      needle.setAttribute('y2', (50 + 32 * Math.sin(rad)).toFixed(2));
      val.textContent = fmt(p, v);
    }
    const cur = st.params[p.id] != null ? st.params[p.id] : (p.default != null ? p.default : p.min);
    ui(cur);
    let dragging = false;
    function fromPointer(e) {
      const r = svg.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let ang = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI;
      let rel = ang - A0;
      while (rel < 0) rel += 360;
      while (rel > 360) rel -= 360;
      if (rel > SWEEP) rel = rel > SWEEP + (360 - SWEEP) / 2 ? 0 : SWEEP;
      const t = Math.min(1, Math.max(0, rel / SWEEP));
      set(p.id, fromNorm(p, t)); markCustom();
    }
    face.addEventListener('pointerdown', e => { dragging = true; face.setPointerCapture(e.pointerId); fromPointer(e); e.preventDefault(); });
    face.addEventListener('pointermove', e => { if (dragging) fromPointer(e); });
    face.addEventListener('pointerup', e => { dragging = false; try { face.releasePointerCapture(e.pointerId); } catch (_) {} });
    face.addEventListener('dblclick', () => { set(p.id, p.default != null ? p.default : p.min); markCustom(); });
    st.ui[p.id] = ui;
    return cell;
  }
  function buildControls() {
    const host = document.querySelector('.ctls') || document.querySelector('.face-host');
    if (!host) return;
    const fp = FACEPLATES[PLUG];
    host.innerHTML = '';
    host.classList.add('face-host');
    if (!fp) { host.innerHTML = '<p class="hint">No faceplate map for ' + PLUG + '</p>'; return; }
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
        const hero = typeof slot === 'object' && !!slot.hero;
        const p = paramById(key);
        if (!p || p.kind === 'bool' || p.kind === 'choice') continue;
        grid.appendChild(knobControl(p, hero));
      }
      el.appendChild(grid);
      rack.appendChild(el);
    }
    host.appendChild(rack);
  }
  return { buildControls, paramById, knobControl };
}
