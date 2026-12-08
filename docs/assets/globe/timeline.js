/* Globe page timeline (owner 8 Dec 2026): history 2000 → now on the Globe page only (homepage untouched).
   "take ribbon", "remove the play button", then "keep current ribbon just let ppl be able to zoom into it".
   The ribbon: article counts over time with one dated window, sent to the globe(s) and the feed. Drag the window to move it, click to jump,
   presets Live/7D/30D/1Y/5Y/All. Zoom: mouse wheel or pinch on the ribbon, − / + / Fit buttons, double-click zooms to the window;
   sideways scroll, Shift + wheel or a two-finger slide moves along. Bars are months when zoomed out and days from about 3 years in.
   "Live" returns to the usual recent window. Deep links: ?from=YYYY-MM[-DD]&to=YYYY-MM[-DD]. */
(() => {
  const T = window.InvGlobeTL, A = window.InvArchive; if (!T || !A) return;
  const qs = new URLSearchParams(location.search);
  const DAY = 864e5, M0 = Date.UTC(2000, 0, 1), now = () => Date.now(), phone = () => innerWidth <= 820;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fmtN = n => n.toLocaleString('en-US'), d = t => new Date(t), Y = t => d(t).getUTCFullYear(), Mo = t => d(t).getUTCMonth();
  const dd = t => `${d(t).getUTCDate()} ${MON[Mo(t)]} ${Y(t)}`;
  function label(r) {
    if (!r) return 'Live · last 2 days';
    const a = r.a, b = Math.min(r.b, now()), span = b - a;
    if (span <= DAY + 1) return dd(a);
    if (Y(a) === Y(b) && Mo(a) === Mo(b)) return `${d(a).getUTCDate()}–${d(b).getUTCDate()} ${MON[Mo(a)]} ${Y(a)}`;
    if (Mo(a) === 0 && d(a).getUTCDate() === 1 && span > 360 * DAY && span < 367 * DAY) return String(Y(a));
    return `${MON[Mo(a)]} ${Y(a)} – ${MON[Mo(b)]} ${Y(b)}`;
  }
  let MONTHS = [], MAXM = 1, YEARS = {}, MAXY = 1;
  // ---------- shared state: one window, sent to the globe(s) and the feed ----------
  const S = T.S; let cur = null, sel = 0, tmr = 0; const subs = [];
  function setRange(r, quick) {
    cur = r ? { a: Math.max(M0, r.a), b: Math.min(now(), r.b) } : null; subs.forEach(f => f(cur));
    clearTimeout(tmr); tmr = setTimeout(() => apply(cur), quick ? 0 : 140);
  }
  async function apply(r) {
    const my = ++sel; S.range = r;
    const send = (f, tries) => { if (my !== sel) return; let fn; try { fn = f.contentWindow?.InvGlobeSetRange; } catch {}
      if (fn) { try { fn(r ? r.a : null, r ? r.b : null); } catch {} } else if (tries < 100) setTimeout(() => send(f, tries + 1), 300); };  // the globe may still be loading (deep links)
    T.frames().forEach(f => send(f, 0));
    const drop = () => { for (const s of S.arch || []) if (S.byId[s.id] === s) delete S.byId[s.id]; };  // articles of an earlier window leave the lookup with it
    if (!r) { drop(); S.arch = null; T.renderTab(); count(null); return; }
    count('…');
    let rows; try { rows = await A.range(r.a, r.b); } catch { count('could not load'); return; }
    if (my !== sel) return;
    drop(); S.arch = rows.map(A.story).reverse(); for (const s of S.arch) if (!S.byId[s.id]) S.byId[s.id] = s;
    T.renderTab(); count(rows.length);
  }
  const counters = []; function count(n) { counters.forEach(el => el.textContent = n == null ? '' : typeof n === 'number' ? fmtN(n) + (n === 1 ? ' article' : ' articles') : n); }


  const css = document.createElement('style'); css.textContent = `
body.tx #tl,body.tx #tlBtn{display:none!important}
.tx-box{position:fixed;z-index:16;color:var(--tx,#f4f4f5);font:13px/1.35 Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.tx-box button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
.tx-seg{display:flex;gap:2px;padding:3px;border-radius:999px;background:rgba(255,255,255,.06)}
.tx-seg button{padding:5px 11px;border-radius:999px;font-size:12.5px;color:rgba(244,244,245,.72)}
.tx-seg button[aria-pressed=true]{background:#f4f4f5;color:#0a0a0b;font-weight:600}
.tx-live{display:inline-flex;align-items:center;gap:6px}.tx-live::before{content:"";width:7px;height:7px;border-radius:50%;background:#FF7A1A;box-shadow:0 0 0 3px rgba(255,122,26,.18)}
.tx-k{font-size:10.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:rgba(244,244,245,.5)}
.tx-c{color:rgba(244,244,245,.6);font-size:12.5px}
#txA{left:84px;right:392px;bottom:30px;border-radius:18px;padding:12px 14px 10px}
#txA .hd{display:flex;align-items:center;gap:12px;margin-bottom:8px}
#txA .rd b{display:block;font-size:15px;font-weight:600;letter-spacing:-.01em}
#txA .sp{flex:1}
#txA .zm{display:flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:rgba(255,255,255,.06)}
#txA .zm button{min-width:28px;height:26px;padding:0 8px;border-radius:999px;font-size:15px;line-height:1;color:rgba(244,244,245,.8)}
#txA .zm button.fit{font-size:12px}
#txA .zm button:hover:not(:disabled){background:rgba(255,255,255,.08)}
#txA .zm button:disabled{opacity:.3;cursor:default}
#txA .zv{font-size:11px;color:rgba(244,244,245,.5);padding:0 4px;white-space:nowrap}
.tx-rb{position:relative;height:46px;touch-action:none;cursor:grab}
.tx-rb canvas{position:absolute;inset:0;width:100%;height:100%}
.tx-rb .br{position:absolute;top:-3px;bottom:-3px;border:1.5px solid #FF7A1A;border-radius:7px;background:rgba(255,122,26,.10);box-shadow:0 0 18px rgba(255,122,26,.25);pointer-events:none;min-width:3px}
.tx-yl{position:relative;height:16px;margin-top:4px;font-size:11px;color:rgba(244,244,245,.5);overflow:hidden}
.tx-yl span{position:absolute;transform:translateX(-50%);white-space:nowrap}
.tx-yl .nw{color:#FF7A1A;font-weight:600;transform:translateX(-100%)}
.tx-yl .l0{transform:none}
@media(max-width:820px){
 #txA{left:8px;right:8px;bottom:calc(var(--sheetH,34vh) + 10px);padding:10px 10px 8px;border-radius:16px}
 #txA .hd{flex-wrap:wrap;gap:8px}#txA .tx-seg{order:3;width:100%;justify-content:space-between}#txA .tx-seg button{padding:5px 9px}
 #txA .zv{display:none}
 .tx-rb{height:38px}
}`;
  document.head.append(css); document.body.classList.add('tx');

  const PRE = [['live', 'Live'], ['7', '7D'], ['30', '30D'], ['365', '1Y'], ['1826', '5Y'], ['all', 'All']];
  const preset = k => k === 'live' ? null : k === 'all' ? { a: M0, b: now() } : { a: now() - (+k) * DAY, b: now() };
  const segPre = txt => { const s = document.createElement('div'); s.className = 'tx-seg' + (txt ? ' txt' : '');
    s.innerHTML = PRE.map(([k, t]) => `<button data-k="${k}" aria-pressed="${k === 'live'}">${k === 'live' ? '<span class="tx-live">Live</span>' : t}</button>`).join('');
    s.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; setRange(preset(b.dataset.k)); };
    subs.push(r => { const m = r && PRE.find(([k]) => k !== 'live' && r.b >= now() - DAY && (k === 'all' ? r.a <= M0 + DAY : Math.abs(r.b - r.a - k * DAY) < DAY));
      s.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(r ? !!m && x.dataset.k === m[0] : x.dataset.k === 'live'))); });
    return s; };

  // ---------- zoomable view of the ribbon ----------
  const MIN_SPAN = 14 * DAY, FULL = () => ({ a: M0, b: now() });
  let view = FULL(); const days = {};
  const clampV = v => { const f = FULL(), s = Math.min(f.b - f.a, Math.max(MIN_SPAN, v.b - v.a)); let a = Math.max(f.a, Math.min(f.b - s, v.a)); return { a, b: a + s }; };
  const isFull = () => view.a <= M0 + DAY && view.b >= now() - DAY;
  const dailyMode = () => view.b - view.a <= 3.2 * 365 * DAY;
  function loadDays(y) { if (days[y]) return; days[y] = 'loading';
    A.range(Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1) - 1).then(rows => { const c = {}; for (const r of rows) { const k = Math.floor(r.t / DAY); c[k] = (c[k] || 0) + 1; }
      days[y] = Object.entries(c).map(([k, n]) => [k * DAY, n, DAY]); redraw(); }).catch(() => { days[y] = []; }); }
  function bars() {
    if (!dailyMode()) return MONTHS.map(([t, c]) => [t, c, Date.UTC(Y(t), Mo(t) + 1, 1) - t]);
    const out = []; for (let y = Y(view.a); y <= Y(view.b); y++) { loadDays(y); if (Array.isArray(days[y])) for (const b of days[y]) out.push(b); else { // month bars stand in while the year loads
      for (const [t, c] of MONTHS) if (Y(t) === y) { const len = Date.UTC(y, Mo(t) + 1, 1) - t; out.push([t, c / (len / DAY), len]); } } }
    return out; }
  let redraw = () => {};

  // ---------- the ribbon ----------
  function build() {
    const el = document.createElement('section'); el.id = 'txA'; el.className = 'tx-box glass'; el.setAttribute('aria-label', 'Timeline');
    el.innerHTML = `<div class="hd"><div class="rd"><span class="tx-k">Showing</span><b></b></div><span class="tx-c"></span><span class="sp"></span>
      <div class="zm" role="group" aria-label="Zoom the timeline"><span class="zv"></span><button class="zo" aria-label="Zoom out">−</button><button class="zi" aria-label="Zoom in">+</button><button class="fit" aria-label="Show all years">Fit</button></div></div>
      <div class="tx-rb" role="slider" tabindex="0" aria-label="Time window. Drag to move, scroll or pinch to zoom"><canvas></canvas><div class="br"></div></div><div class="tx-yl"></div>`;
    el.querySelector('.hd').append(segPre()); document.body.append(el);
    const rb = el.querySelector('.tx-rb'), cv = rb.querySelector('canvas'), br = rb.querySelector('.br'), yl = el.querySelector('.tx-yl'), rd = el.querySelector('.rd b'), zv = el.querySelector('.zv');
    counters.push(el.querySelector('.tx-c'));
    const span = () => view.b - view.a, t2f = t => (t - view.a) / span(), f2t = f => view.a + f * span();
    function labels(w) {
      const s = span(), out = []; let fmt;
      if (s > 6 * 365 * DAY) { const st = [1, 2, 4, 5, 10].find(k => (s / (365 * DAY)) / k * 46 <= w) || 10; for (let y = Math.ceil(Y(view.a) / st) * st; y <= Y(view.b); y += st) out.push([Date.UTC(y, 0, 1), String(y)]); }
      else if (s > 100 * DAY) { const st = [1, 2, 3, 6, 12].find(k => (s / (30.4 * DAY)) / k * 56 <= w) || 12; for (let t = Date.UTC(Y(view.a), Math.ceil(Mo(view.a) / st) * st, 1); t <= view.b; t = Date.UTC(Y(t), Mo(t) + st, 1))
          out.push([t, Mo(t) === 0 ? String(Y(t)) : MON[Mo(t)]]); }
      else { const st = [1, 2, 5, 7, 14].find(k => (s / DAY) / k * 52 <= w) || 14; for (let t = Math.ceil(view.a / DAY) * DAY; t <= view.b; t += st * DAY) out.push([t, d(t).getUTCDate() === 1 || t === Math.ceil(view.a / DAY) * DAY ? dd(t).replace(/ \d{4}$/, '') : String(d(t).getUTCDate())]); }
      const nowIn = view.b >= now() - DAY;
      yl.innerHTML = out.filter(([t]) => t >= view.a && (!nowIn || t2f(t) < .93)).map(([t, s2]) => `<span style="left:${t2f(t) * 100}%"${t2f(t) < .02 ? ' class="l0"' : ''}>${s2}</span>`).join('') + (nowIn ? '<span class="nw" style="left:100%">Now</span>' : '');
    }
    function draw() {
      const w = rb.clientWidth, h = rb.clientHeight; if (!w) return; const dp = devicePixelRatio || 1; cv.width = w * dp; cv.height = h * dp; const g = cv.getContext('2d'); g.scale(dp, dp);
      const vis = bars().filter(([t, , len]) => t + len > view.a && t < view.b), mx = Math.log1p(Math.max(1, ...vis.map(b => b[1]))), lmx = Math.max(1, vis.map(b => b[1]).sort((x, y) => x - y)[Math.floor(vis.length * .97)] || 1), lin = !isFull();  /* zoomed in: plain heights, so busy days stand out */
      for (const [t, c, len] of vis) { const x = t2f(t) * w, bw = len / span() * w, inW = cur && t + len > cur.a && t <= cur.b, hh = c ? Math.max(2, (lin ? Math.min(1, c / lmx) : Math.log1p(c) / mx) * (h - 4)) : 0;
        g.fillStyle = inW ? '#FF7A1A' : 'rgba(255,255,255,.3)'; g.fillRect(x, h - hh, Math.max(1, bw - (bw > 3 ? 1 : 0)), hh); }
      if (cur && cur.b >= view.a && cur.a <= view.b) { const l = Math.max(0, t2f(cur.a)), r = Math.min(1, t2f(cur.b)); br.style.display = ''; br.style.left = l * 100 + '%'; br.style.width = Math.max(.3, (r - l) * 100) + '%'; }
      else br.style.display = 'none';
      labels(w); rd.textContent = label(cur);
      el.querySelector('.fit').disabled = el.querySelector('.zo').disabled = isFull(); el.querySelector('.zi').disabled = span() <= MIN_SPAN + DAY;
      zv.textContent = isFull() ? '' : (Y(view.a) === Y(view.b) ? (Mo(view.a) === Mo(view.b) ? MONL[Mo(view.a)] + ' ' + Y(view.a) : MON[Mo(view.a)] + '–' + MON[Mo(view.b)] + ' ' + Y(view.a)) : Y(view.a) + '–' + Y(view.b)) + (dailyMode() ? ' · days' : '');
    }
    redraw = () => requestAnimationFrame(draw);
    const zoom = (k, at) => { const t = at ?? (cur && cur.b >= view.a && cur.a <= view.b ? (cur.a + cur.b) / 2 : (view.a + view.b) / 2), s = span() * k; view = clampV({ a: t - (t - view.a) * k, b: t - (t - view.a) * k + s }); redraw(); };
    const fitWin = () => { if (!cur) { view = FULL(); return redraw(); } const s = cur.b - cur.a; view = clampV({ a: cur.a - s * 1.5, b: cur.b + s * 1.5 }); redraw(); };
    el.querySelector('.zi').onclick = () => zoom(1 / 2.5); el.querySelector('.zo').onclick = () => zoom(2.5); el.querySelector('.fit').onclick = () => { view = FULL(); redraw(); };
    // pointer: one finger / mouse moves or sets the window; two fingers pinch to zoom and slide to pan
    const fx = x => { const r = rb.getBoundingClientRect(); return Math.min(1, Math.max(0, (x - r.left) / r.width)); };
    const pts = new Map(); let drag = null, pinch = null;
    rb.addEventListener('pointerdown', e => { rb.setPointerCapture(e.pointerId); pts.set(e.pointerId, e.clientX);
      if (pts.size === 2) { const [x1, x2] = [...pts.values()]; pinch = { d: Math.max(20, Math.abs(x1 - x2)), mid: f2t(fx((x1 + x2) / 2)), v: { ...view } }; drag = null; return; }
      const t = f2t(fx(e.clientX)), len = cur ? cur.b - cur.a : 30 * DAY;
      if (cur && t >= cur.a && t <= cur.b) drag = { off: t - cur.a, len }; else { drag = { off: len / 2, len }; setRange({ a: t - len / 2, b: t + len / 2 }); } });
    rb.addEventListener('pointermove', e => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e.clientX);
      if (pinch && pts.size === 2) { const [x1, x2] = [...pts.values()], k = pinch.d / Math.max(20, Math.abs(x1 - x2)), s = (pinch.v.b - pinch.v.a) * k, fm = fx((x1 + x2) / 2);
        view = clampV({ a: pinch.mid - fm * s, b: pinch.mid - fm * s + s }); redraw(); return; }
      if (!drag) return; const a = Math.max(M0, Math.min(now() - drag.len, f2t(fx(e.clientX)) - drag.off)); setRange({ a, b: a + drag.len }); });
    const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null; };
    rb.addEventListener('pointerup', up); rb.addEventListener('pointercancel', up);
    rb.addEventListener('wheel', e => { e.preventDefault(); const r = rb.getBoundingClientRect();
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; view = clampV({ a: view.a + dx / r.width * span(), b: view.b + dx / r.width * span() }); return redraw(); }
      zoom(Math.exp(Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 0.05 : 0.002)))), f2t(fx(e.clientX))); }, { passive: false });
    rb.addEventListener('dblclick', e => { e.preventDefault(); fitWin(); });
    rb.addEventListener('keydown', e => { if (e.key === '+' || e.key === '=') { e.preventDefault(); return zoom(1 / 2); } if (e.key === '-' || e.key === '_') { e.preventDefault(); return zoom(2); }
      if (!/Arrow(Left|Right)/.test(e.key)) return; e.preventDefault(); const r = cur || preset('30'), st = (r.b - r.a + 1) * (e.key === 'ArrowLeft' ? -1 : 1); setRange({ a: r.a + st, b: r.b + st }); });
    // a window chosen from the presets or a link that falls outside the zoomed view brings the view to it
    subs.push(r => { if (r && (r.a < view.a || r.b > view.b) && !drag && !isFull()) { if (r.b - r.a > span()) view = FULL(); else { const s = span(), c = (r.a + r.b) / 2; view = clampV({ a: c - s / 2, b: c + s / 2 }); } } redraw(); });
    addEventListener('resize', redraw); draw();
  }

  A.meta().then(m => {
    MONTHS = Object.entries(m.months).map(([k, c]) => [Date.UTC(+k.slice(0, 4), +k.slice(5) - 1, 1), c]).sort((a, b) => a[0] - b[0]); MAXM = Math.max(1, ...MONTHS.map(x => x[1]));
    YEARS = m.years; MAXY = Math.max(1, ...Object.values(YEARS));
    build();
    // deep links for previews and sharing: ?from=YYYY-MM[-DD]&to=YYYY-MM[-DD]; &zoom=1 opens zoomed in on the window
    const p = s => s && /^\d{4}-\d{2}(-\d{2})?$/.test(s) ? Date.parse(s.length === 7 ? s + '-01' : s) : NaN, fa = p(qs.get('from')), ta = p(qs.get('to'));
    if (Number.isFinite(fa)) { const tb = Number.isFinite(ta) ? (qs.get('to').length === 7 ? Date.UTC(Y(ta), Mo(ta) + 1, 1) - 1 : ta + DAY - 1) : now(); setRange({ a: fa, b: tb }, true);
      if (qs.get('zoom') === '1') { const s = Math.max(MIN_SPAN, (tb - fa) * 4); view = clampV({ a: (fa + tb) / 2 - s / 2, b: (fa + tb) / 2 + s / 2 }); redraw(); } }
  }).catch(() => {});
  window.InvGlobeTimeline = { setRange, get range() { return cur; }, get view() { return view; }, set view(v) { view = clampV(v); redraw(); } };
})();
