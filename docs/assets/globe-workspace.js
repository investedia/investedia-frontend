/* Investedia globe workspace (owner 29 Nov 2026, concept C "hybrid").
   One panel system for the globe app: panels are docked (left / right / bottom regions) by default and can be
   detached to float, moved, resized, minimised to the dock, restored, closed, re-docked; the layout is saved.
   Panels register once: InvWorkspace.register(id, { title, icon, render(body, api), region, onClose }).
   Phone (≤ 820 px): no floating windows; one bottom sheet (peek / half / full) with chips to switch panels. */
(() => {
  const KEY = 'inv-ws-v1', SNAP = 8, MINW = 260, MINH = 150, PHONE = () => innerWidth <= 820;
  const DEF = () => ({ regions: { left: { w: 320 }, right: { w: 380 }, bottom: { h: 138 } }, panels: {} });
  let L = DEF(); try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.regions) L = s; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) {} };
  const REG = {}, EL = {}; let zTop = 40, sheet = { h: 'half', active: null };
  const ICON = {
    glob: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    news: '<path d="M5 5h11v14H5zM16 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', star: '<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>',
    bld: '<path d="M4 20V9l5-3v14M9 20V4l7 3v13M16 11h4v9M3 20h18"/>', pin: '<path d="M12 21s-6-5.3-6-11a6 6 0 0 1 12 0c0 5.7-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'
  };
  const B = { det: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M9 10h6v5"/>', dock: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M14 5v14"/>', exp: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>', shr: '<path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7"/>', min: '<path d="M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>' };
  const sv = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const root = document.createElement('div'); root.id = 'ws'; document.body.append(root);
  const dock = document.createElement('div'); dock.id = 'wsDock'; dock.setAttribute('role', 'toolbar'); dock.setAttribute('aria-label', 'Minimised panels'); document.body.append(dock);
  const guides = document.createElement('div'); guides.id = 'wsGuides'; document.body.append(guides);
  const zone = document.createElement('div'); zone.id = 'wsZone'; document.body.append(zone);
  const st = id => L.panels[id] || (L.panels[id] = { mode: 'docked', region: REG[id]?.region || 'right', open: false });
  // the area the regions live in: below the top bar, right of the toolkit
  const area = () => ({ top: 64, left: 84, right: innerWidth - 10, bottom: innerHeight - 10 });

  function frame(id) {
    const r = REG[id], el = document.createElement('section'); el.className = 'wsp'; el.dataset.id = id; el.setAttribute('aria-label', r.title);
    el.innerHTML = `<header class="wsh"><span class="wst">${sv(ICON[r.icon] || ICON.glob)}<b></b></span><span class="wss"></span>
      <button class="wsb" data-a="det" aria-label="Detach or dock">${sv(B.det)}</button><button class="wsb" data-a="exp" aria-label="Expand">${sv(B.exp)}</button>
      <button class="wsb" data-a="min" aria-label="Minimise">${sv(B.min)}</button><button class="wsb" data-a="x" aria-label="Close">${sv(B.x)}</button></header>
      <div class="wsbody"></div>${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map(d => `<i class="wsr wsr-${d}" data-d="${d}"></i>`).join('')}`;
    el.querySelector('.wst b').textContent = r.title;
    el.addEventListener('pointerdown', () => raise(id), true);
    el.querySelector('header').addEventListener('pointerdown', e => { if (e.target.closest('button') || PHONE()) return; startMove(id, e); });
    el.querySelectorAll('.wsr').forEach(h => h.addEventListener('pointerdown', e => startResize(id, e, h.dataset.d)));
    el.querySelector('header').addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; ({ det: () => toggleDock(id), exp: () => toggleExpand(id), min: () => minimise(id), x: () => close(id) })[b.dataset.a](); });
    el.querySelector('header').addEventListener('dblclick', e => { if (!e.target.closest('button')) toggleExpand(id); });
    root.append(el); EL[id] = el; r.render(el.querySelector('.wsbody'), api(id)); return el;
  }
  const api = id => ({ setTitle: t => { const b = EL[id]?.querySelector('.wst b'); if (b) b.textContent = t; REG[id].title = t; paintDock(); }, size: () => EL[id]?.querySelector('.wsbody').clientWidth || 0 });
  function raise(id) { const s = st(id); if (s.mode === 'floating') { s.z = ++zTop; EL[id] && (EL[id].style.zIndex = s.z); } document.querySelectorAll('.wsp').forEach(e => e.classList.toggle('focus', e.dataset.id === id)); }

  // ---------- layout ----------
  function layout() {
    const A = area(), phone = PHONE(); document.body.classList.toggle('ws-phone', phone);
    const open = Object.keys(REG).filter(id => st(id).open && !st(id).min);
    const inReg = g => open.filter(id => st(id).mode === 'docked' && st(id).region === g);
    const R = L.regions, has = { left: inReg('left').length, right: inReg('right').length, bottom: inReg('bottom').length };
    R.left.w = Math.max(MINW, Math.min(R.left.w, innerWidth * .45)); R.right.w = Math.max(MINW, Math.min(R.right.w, innerWidth * .7)); R.bottom.h = Math.max(130, Math.min(R.bottom.h, innerHeight * .5));
    const box = { left: has.left ? { x: A.left, y: A.top + 76, w: R.left.w, h: A.bottom - A.top - 76 } : null, right: has.right ? { x: A.right - R.right.w, y: A.top, w: R.right.w, h: A.bottom - A.top } : null };
    const bx = (box.left ? A.left + R.left.w + 10 : A.left), br = (box.right ? A.right - R.right.w - 10 : A.right);
    box.bottom = has.bottom ? { x: bx, y: A.bottom - R.bottom.h, w: br - bx, h: R.bottom.h } : null;
    if (box.left && box.bottom) {} // bottom sits between the side regions
    document.documentElement.style.setProperty('--ws-right', box.right ? (R.right.w + 20) + 'px' : '0px');
    document.documentElement.style.setProperty('--ws-left', box.left ? (R.left.w + 94) + 'px' : '84px');
    document.documentElement.style.setProperty('--ws-bottom', box.bottom ? (R.bottom.h + 20) + 'px' : '0px');
    for (const id of Object.keys(REG)) { const s = st(id), el = EL[id]; if (!el) continue;
      const vis = s.open && !s.min && (!phone || sheet.active === id); el.hidden = !vis; if (!vis) continue;
      el.classList.toggle('docked', s.mode === 'docked' && !phone); el.classList.toggle('floating', s.mode === 'floating' && !phone); el.classList.toggle('sheet', phone); el.classList.toggle('expanded', !!s.exp && !phone);
      el.querySelector('[data-a="det"]').innerHTML = sv(s.mode === 'docked' ? B.det : B.dock); el.querySelector('[data-a="det"]').setAttribute('aria-label', s.mode === 'docked' ? 'Detach' : 'Dock');
      el.querySelector('[data-a="exp"]').innerHTML = sv(s.exp ? B.shr : B.exp); el.querySelector('[data-a="exp"]').setAttribute('aria-label', s.exp ? 'Back to normal size' : 'Expand');
      let p;
      if (phone) { const h = { peek: 210, half: Math.round(innerHeight * .58), full: innerHeight - 8 }[sheet.h]; p = { x: 0, y: innerHeight - h, w: innerWidth, h }; }
      else if (s.exp) { p = { x: A.left + 10, y: A.top, w: A.right - A.left - 10, h: A.bottom - A.top }; el.style.zIndex = ++zTop; }
      else if (s.mode === 'docked') { const g = s.region, list = inReg(g), i = list.indexOf(id), b = box[g];
        if (g === 'bottom') { const w = (b.w - 10 * (list.length - 1)) / list.length; p = { x: b.x + i * (w + 10), y: b.y, w, h: b.h }; }
        else { const h = (b.h - 10 * (list.length - 1)) / list.length; p = { x: b.x, y: b.y + i * (h + 10), w: b.w, h }; } }
      else { s.w = Math.max(MINW, Math.min(s.w || 400, innerWidth - 20)); s.h = Math.max(MINH, Math.min(s.h || 520, innerHeight - 20)); s.x = Math.max(6 - s.w + 120, Math.min(s.x ?? (innerWidth - s.w) / 2, innerWidth - 120)); s.y = Math.max(6, Math.min(s.y ?? 90, innerHeight - 44)); p = { x: s.x, y: s.y, w: s.w, h: s.h }; el.style.zIndex = s.z || ++zTop; }
      Object.assign(el.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px' }); if (s.mode === 'docked' && !s.exp && !phone) el.style.zIndex = 30; }
    paintEdges(box); paintDock(); paintSheet();
  }
  // region edges you can drag to make a region wider or taller
  const edges = {}; function paintEdges(box) { for (const g of ['left', 'right', 'bottom']) { let e = edges[g]; if (!e) { e = edges[g] = document.createElement('i'); e.className = 'wse wse-' + g; e.setAttribute('aria-hidden', 'true'); document.body.append(e); e.addEventListener('pointerdown', ev => startEdge(g, ev)); }
    const b = box[g]; e.hidden = !b || PHONE(); if (!b) continue; Object.assign(e.style, g === 'bottom' ? { left: b.x + 'px', top: (b.y - 7) + 'px', width: b.w + 'px', height: '6px' } : { left: (g === 'right' ? b.x - 7 : b.x + b.w + 1) + 'px', top: b.y + 'px', height: b.h + 'px', width: '6px' }); } }
  function startEdge(g, e) { e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, R = L.regions[g], v0 = g === 'bottom' ? R.h : R.w; edges[g].setPointerCapture(e.pointerId); document.body.classList.add('ws-drag');
    const mv = ev => { if (g === 'bottom') R.h = v0 - (ev.clientY - y0); else R.w = v0 + (g === 'right' ? -(ev.clientX - x0) : ev.clientX - x0); layout(); };
    const up = () => { edges[g].removeEventListener('pointermove', mv); document.body.classList.remove('ws-drag'); save(); };
    edges[g].addEventListener('pointermove', mv); edges[g].addEventListener('pointerup', up, { once: true }); }

  // ---------- move / resize with snapping ----------
  function others(id) { return [...document.querySelectorAll('.wsp:not([hidden])')].filter(e => e.dataset.id !== id).map(e => e.getBoundingClientRect()); }
  function snap(x, y, w, h, id) { const R = others(id), xs = [10, innerWidth - 10, ...R.flatMap(r => [r.left, r.right])], ys = [10, innerHeight - 10, ...R.flatMap(r => [r.top, r.bottom])], g = [];
    for (const v of xs) { if (Math.abs(x - v) < SNAP) { x = v; g.push(['v', v]); } else if (Math.abs(x + w - v) < SNAP) { x = v - w; g.push(['v', v]); } }
    for (const v of ys) { if (Math.abs(y - v) < SNAP) { y = v; g.push(['h', v]); } else if (Math.abs(y + h - v) < SNAP) { y = v - h; g.push(['h', v]); } }
    guides.innerHTML = g.map(([k, v]) => `<i class="wsg ${k}" style="${k === 'v' ? 'left' : 'top'}:${v}px"></i>`).join(''); return [x, y]; }
  function dropZone(x, y) { const A = area(); if (x < A.left + 60) return 'left'; if (x > innerWidth - 60) return 'right'; if (y > innerHeight - 50) return 'bottom'; return null; }
  function startMove(id, e) { const s = st(id), el = EL[id]; e.preventDefault(); raise(id);
    if (s.exp) return; const r = el.getBoundingClientRect(); let fromDock = s.mode === 'docked';
    const dx = e.clientX - r.left, dy = e.clientY - r.top, hd = el.querySelector('header'); hd.setPointerCapture(e.pointerId); let moved = false, zoneG = null; document.body.classList.add('ws-drag');
    const mv = ev => { if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return; moved = true;
      if (fromDock) { s.mode = 'floating'; s.w = Math.min(r.width, 440); s.h = Math.min(r.height, 560); fromDock = false; }
      let [x, y] = snap(ev.clientX - Math.min(dx, s.w - 40), ev.clientY - dy, s.w, s.h, id); s.x = x; s.y = y;
      zoneG = dropZone(ev.clientX, ev.clientY); paintZone(zoneG); layout(); };
    const up = () => { hd.removeEventListener('pointermove', mv); guides.innerHTML = ''; paintZone(null); document.body.classList.remove('ws-drag');
      if (moved && zoneG) { s.mode = 'docked'; s.region = zoneG; } layout(); save(); };
    hd.addEventListener('pointermove', mv); hd.addEventListener('pointerup', up, { once: true }); }
  function paintZone(g) { if (!g) { zone.hidden = true; return; } const A = area(), R = L.regions; zone.hidden = false;
    const z = { left: { x: A.left, y: A.top + 76, w: R.left.w, h: A.bottom - A.top - 76 }, right: { x: A.right - R.right.w, y: A.top, w: R.right.w, h: A.bottom - A.top }, bottom: { x: A.left, y: A.bottom - R.bottom.h, w: A.right - A.left, h: R.bottom.h } }[g];
    Object.assign(zone.style, { left: z.x + 'px', top: z.y + 'px', width: z.w + 'px', height: z.h + 'px' }); zone.innerHTML = `<b>Release to dock ${g}</b>`; }
  function startResize(id, e, d) { const s = st(id), el = EL[id]; e.preventDefault(); e.stopPropagation(); if (PHONE()) return;
    if (s.mode === 'docked') { const g = s.region; if ((g === 'right' && d.includes('w')) || (g === 'left' && d.includes('e'))) return startEdge(g, e); if (g === 'bottom' && d.includes('n')) return startEdge(g, e); return; }
    const r = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, h = e.target; h.setPointerCapture(e.pointerId); document.body.classList.add('ws-drag');
    const mv = ev => { const dx = ev.clientX - x0, dy = ev.clientY - y0; let x = r.left, y = r.top, w = r.width, hh = r.height;
      if (d.includes('e')) w = r.width + dx; if (d.includes('s')) hh = r.height + dy; if (d.includes('w')) { w = r.width - dx; x = r.left + dx; } if (d.includes('n')) { hh = r.height - dy; y = r.top + dy; }
      w = Math.max(MINW, w); hh = Math.max(MINH, hh); if (d.includes('w')) x = r.right - w; if (d.includes('n')) y = r.bottom - hh; Object.assign(s, { x, y, w, h: hh }); layout(); };
    const up = () => { h.removeEventListener('pointermove', mv); document.body.classList.remove('ws-drag'); save(); };
    h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up, { once: true }); }

  // ---------- actions ----------
  function open(id, opts = {}) { const r = REG[id]; if (!r) return; const s = st(id); s.open = true; s.min = false; if (!EL[id]) frame(id); else if (opts.rerender) r.render(EL[id].querySelector('.wsbody'), api(id));
    sheet.active = id; if (PHONE() && sheet.h === 'peek') sheet.h = 'half'; raise(id); layout(); save(); }
  function close(id) { const s = st(id); s.open = false; s.exp = false; REG[id].onClose && REG[id].onClose(); if (sheet.active === id) sheet.active = Object.keys(REG).find(k => st(k).open && !st(k).min) || null; layout(); save(); }
  function minimise(id) { const s = st(id); s.min = true; s.exp = false; if (sheet.active === id) sheet.active = Object.keys(REG).find(k => k !== id && st(k).open && !st(k).min) || null; layout(); save(); }
  function restore(id) { const s = st(id); s.min = false; s.open = true; sheet.active = id; raise(id); layout(); save(); }
  function toggleDock(id) { const s = st(id); if (s.mode === 'docked') { const r = EL[id].getBoundingClientRect(); Object.assign(s, { mode: 'floating', x: r.left - 40, y: r.top + 30, w: Math.min(r.width, 440), h: Math.min(r.height, 560) }); } else { s.mode = 'docked'; s.region = s.region || REG[id].region || 'right'; } s.exp = false; layout(); save(); }
  function toggleExpand(id) { const s = st(id); s.exp = !s.exp; layout(); save(); }
  function reset() { const keep = Object.fromEntries(Object.keys(REG).map(id => [id, st(id).open])); L = DEF(); for (const id of Object.keys(REG)) { st(id).open = keep[id]; st(id).region = REG[id].region || 'right'; } layout(); save(); }
  function paintDock() { const mins = Object.keys(REG).filter(id => st(id).open && st(id).min);
    dock.innerHTML = mins.map(id => `<button data-id="${id}" title="Restore ${REG[id].title}">${sv(ICON[REG[id].icon] || ICON.glob)}<span>${REG[id].title}</span></button>`).join('') + (mins.length ? '<button class="rs" data-reset="1" title="Restore the default layout">Reset layout</button>' : '');
    dock.hidden = PHONE() || !dock.innerHTML; }
  dock.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.reset) reset(); else restore(b.dataset.id); });

  // ---------- phone: one sheet, chips switch panels, grip changes height ----------
  const chips = document.createElement('div'); chips.id = 'wsChips'; document.body.append(chips);
  function paintSheet() { const phone = PHONE(), list = Object.keys(REG).filter(id => st(id).open); chips.hidden = !phone || !sheet.active;
    if (chips.hidden) return; const h = { peek: 210, half: Math.round(innerHeight * .58), full: innerHeight - 8 }[sheet.h];
    chips.style.bottom = (h - 2) + 'px'; chips.innerHTML = `<i class="grip" aria-label="Drag to resize"></i><div>${list.map(id => `<button data-id="${id}" aria-pressed="${id === sheet.active}">${sv(ICON[REG[id].icon] || ICON.glob)}${REG[id].title}</button>`).join('')}</div>`; }
  chips.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) { sheet.active = b.dataset.id; st(b.dataset.id).min = false; layout(); } });
  chips.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; const y0 = e.clientY, h0 = sheet.h; chips.setPointerCapture(e.pointerId);
    const up = ev => { const dy = ev.clientY - y0, order = ['peek', 'half', 'full'], i = order.indexOf(h0);
      if (Math.abs(dy) < 8) sheet.h = order[(i + 1) % 3]; else if (dy < 0) sheet.h = order[Math.min(2, i + 1)]; else if (i === 0) { minimise(sheet.active); return; } else sheet.h = order[i - 1]; layout(); };
    chips.addEventListener('pointerup', up, { once: true }); });

  let rz = 0; addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(layout); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { const f = document.querySelector('.wsp.focus:not([hidden])'); if (f && st(f.dataset.id).exp) toggleExpand(f.dataset.id); } });
  window.InvWorkspace = { register(id, def) { REG[id] = def; const s = st(id); if (s.open) { frame(id); } layout(); }, open, close, minimise, restore, reset, isOpen: id => !!(st(id).open && !st(id).min), layout, state: () => L };
})();
