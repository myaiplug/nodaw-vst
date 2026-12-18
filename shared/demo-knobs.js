// NoDAW rotary faceplate — layout matches VST product shots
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
      '<stop offset="0%" stop-color="' + ACC + '"/><stop offset="100%" stop-color="' + ACC2 + '"/></linearGradient>' +
      '<filter id="kg' + uid + '"><feGaussianBlur stdDeviation="1.2"/></filter></defs>' +
      '<circle cx="50" cy="50" r="44" fill="#0e0c14" stroke="rgba(220,214,236,.1)" stroke-width="1.5"/>' +
      '<circle cx="50" cy="50" r="36" fill="#16121f" stroke="rgba(0,0,0,.4)" stroke-width="1"/>' +
      '<path class="k-track" fill="none" stroke="rgba(220,214,236,.14)" stroke-width="4.5" stroke-linecap="round"/>' +
      '<path class="k-arc" fill="none" stroke="url(#kr' + uid + ')" stroke-width="4.5" stroke-linecap="round" filter="url(#kg' + uid + ')"/>' +
      '<line class="k-needle" x1="50" y1="50" x2="50" y2="16" stroke="#f4f0ff" stroke-width="2.4" stroke-linecap="round"/>' +
      '<circle cx="50" cy="50" r="5" fill="#1a1624" stroke="' + ACC + '" stroke-width="1.4"/>';
    face.appendChild(svg);
    const lab = document.createElement('div'); lab.className = 'k-label'; lab.textContent = (p.name || p.id).toUpperCase();
    const val = document.createElement('div'); val.className = 'k-val';
    cell.appendChild(face); cell.appendChild(lab); cell.appendChild(val);
    const track = svg.querySelector('.k-track');
    const arcEl = svg.querySelector('.k-arc');
    const needle = svg.querySelector('.k-needle');
    track.setAttribute('d', arc(38, A0, A0 + SWEEP));
    function ui(v) {
      const t = toNorm(p, v);
      const ang = A0 + SWEEP * t;
      arcEl.setAttribute('d', arc(38, A0, ang));
      const rad = (ang * Math.PI) / 180;
      needle.setAttribute('x2', (50 + 30 * Math.cos(rad)).toFixed(2));
      needle.setAttribute('y2', (50 + 30 * Math.sin(rad)).toFixed(2));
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
      let t = Math.min(1, Math.max(0, rel / SWEEP));
      if (e.shiftKey) t = Math.round(t * 40) / 40;
      set(p.id, fromNorm(p, t)); markCustom();
    }
    face.addEventListener('pointerdown', e => { dragging = true; cell.classList.add('active'); face.setPointerCapture(e.pointerId); fromPointer(e); e.preventDefault(); });
    face.addEventListener('pointermove', e => { if (dragging) fromPointer(e); });
    face.addEventListener('pointerup', e => { dragging = false; cell.classList.remove('active'); try { face.releasePointerCapture(e.pointerId); } catch (_) {} });
    face.addEventListener('dblclick', () => { set(p.id, p.default != null ? p.default : p.min); markCustom(); });
    st.ui[p.id] = ui;
    return cell;
  }

  function boolControl(p) {
    const wrap = document.createElement('label');
    wrap.className = 'bool-tog';
    const inp = document.createElement('input');
    inp.type = 'checkbox';
    inp.checked = !!(st.params[p.id] != null ? st.params[p.id] : p.default);
    const span = document.createElement('span');
    span.textContent = (p.name || p.id).toUpperCase();
    inp.onchange = () => { set(p.id, inp.checked ? 1 : 0); markCustom(); };
    st.ui[p.id] = v => { inp.checked = !!v; };
    wrap.appendChild(inp); wrap.appendChild(span);
    return wrap;
  }

  function choiceControl(p) {
    const wrap = document.createElement('div');
    wrap.className = 'choice';
    const lab = document.createElement('div'); lab.className = 'choice-lab'; lab.textContent = (p.name || p.id).toUpperCase();
    const sel = document.createElement('select');
    const opts = p.choices || p.options || [];
    for (const o of opts) {
      const op = document.createElement('option');
      op.value = typeof o === 'string' ? o : o.id || o.value;
      op.textContent = typeof o === 'string' ? o : o.label || o.name || op.value;
      sel.appendChild(op);
    }
    const cur = st.params[p.id] != null ? st.params[p.id] : p.default;
    sel.value = cur;
    sel.onchange = () => { set(p.id, sel.value); markCustom(); };
    st.ui[p.id] = v => { sel.value = v; };
    wrap.appendChild(lab); wrap.appendChild(sel);
    return wrap;
  }

  function buildControls() {
    const host = document.querySelector('.ctls') || document.querySelector('.face-host');
    if (!host) return;
    const fp = FACEPLATES[PLUG];
    host.innerHTML = '';
    host.classList.add('face-host', 'ctls');
    if (!fp) { host.innerHTML = '<p class="hint">No faceplate map for ' + PLUG + '</p>'; return; }
    const rack = document.createElement('div');
    rack.className = 'rack';
    rack.dataset.plugin = PLUG;
    for (const panel of fp.panels || []) {
      const el = document.createElement('section');
      el.className = 'panel';
      el.dataset.panel = panel.id || '';
      const h = document.createElement('h3');
      h.className = 'panel-title';
      h.textContent = panel.title;
      el.appendChild(h);
      if (panel.bools) {
        const row = document.createElement('div'); row.className = 'p-row';
        for (const id of panel.bools) { const p = paramById(id); if (p) row.appendChild(boolControl(p)); }
        el.appendChild(row);
      }
      if (panel.choices) {
        const row = document.createElement('div'); row.className = 'p-row';
        for (const id of panel.choices) { const p = paramById(id); if (p) row.appendChild(choiceControl(p)); }
        el.appendChild(row);
      }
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
      const grid = document.createElement('div');
      grid.className = 'panel-grid';
      for (const spec of normals) {
        const p = paramById(spec.k);
        if (!p || p.kind === 'bool' || p.kind === 'choice') continue;
        grid.appendChild(knobControl(p, false));
      }
      el.appendChild(grid);
      rack.appendChild(el);
    }
    host.appendChild(rack);
  }

  return { buildControls, paramById, knobControl };
}
