/* Globe page timeline (owner 8 Dec 2026): "take ribbon", "remove the play button", "give 3 other UI's for ribbon".
   History 2000 → now on the Globe page only (homepage untouched). One dated window, sent to the globe(s) and the feed.
   Preview switch (?tl=r0|r1|r2|r3, labelled on screen):
     r0 Ribbon · current   monthly bars 2000 → now, drag the window, presets
     r1 Slim               one thin full-width line: presets, bars, the date rides on the window
     r2 Handles            heat strip; drag either end to stretch or shrink the window
     r3 Zoom               all years on top picks the year; the year below, day by day, picks the exact days
   "Live" returns to the usual recent window. Deep links: ?from=YYYY-MM[-DD]&to=YYYY-MM[-DD]. */
(() => {
  const T = window.InvGlobeTL, A = window.InvArchive; if (!T || !A) return;
  const qs = new URLSearchParams(location.search), OPTS = ['r0', 'r1', 'r2', 'r3'], OPT = OPTS.includes(qs.get('tl')) ? qs.get('tl') : 'r0';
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
    if (!r) { S.arch = null; T.renderTab(); count(null); return; }
    count('…');
    let rows; try { rows = await A.range(r.a, r.b); } catch { count('could not load'); return; }
    if (my !== sel) return;
    S.arch = rows.map(A.story).reverse(); for (const s of S.arch) if (!S.byId[s.id]) S.byId[s.id] = s;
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
.tx-seg.txt{background:none;padding:0;gap:0}.tx-seg.txt button{padding:4px 7px;font-size:12px}
.tx-seg.txt button[aria-pressed=true]{background:none;color:#FF9B4D;box-shadow:inset 0 -2px 0 #FF7A1A;border-radius:0}
.tx-live{display:inline-flex;align-items:center;gap:6px}.tx-live::before{content:"";width:7px;height:7px;border-radius:50%;background:#FF7A1A;box-shadow:0 0 0 3px rgba(255,122,26,.18)}
.tx-k{font-size:10.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:rgba(244,244,245,.5)}
.tx-c{color:rgba(244,244,245,.6);font-size:12.5px}
.tx-box .hd{display:flex;align-items:center;gap:12px;margin-bottom:8px}
.tx-box .rd b{display:block;font-size:15px;font-weight:600;letter-spacing:-.01em}
.tx-box .sp{flex:1}
.tx-rb{position:relative;touch-action:none;cursor:grab}
.tx-rb canvas{position:absolute;inset:0;width:100%;height:100%}
.tx-rb .br{position:absolute;top:-3px;bottom:-3px;border:1.5px solid #FF7A1A;border-radius:7px;background:rgba(255,122,26,.10);box-shadow:0 0 18px rgba(255,122,26,.25);pointer-events:none;min-width:3px}
.tx-rb .br i{position:absolute;top:50%;width:8px;height:24px;margin-top:-12px;border-radius:4px;background:#FF7A1A;box-shadow:0 0 0 2px #0a0a0b}
.tx-rb .br .hl{left:-5px}.tx-rb .br .hr{right:-5px}
.tx-yl{position:relative;height:16px;margin-top:4px;font-size:11px;color:rgba(244,244,245,.5)}
.tx-yl span{position:absolute;transform:translateX(-50%);white-space:nowrap}
.tx-yl .nw{color:#FF7A1A;font-weight:600;transform:translateX(-100%)}
#txR0,#txR2,#txR3{left:84px;right:392px;bottom:30px;border-radius:18px;padding:12px 14px 10px}
#txR0 .tx-rb{height:46px}
/* R1 · Slim */
#txR1{left:84px;right:392px;bottom:16px;border-radius:14px;padding:30px 12px 6px;display:flex;align-items:flex-start;gap:12px}
#txR1 .st{flex:1;min-width:0;position:relative}
#txR1 .tx-rb{height:24px}
#txR1 .tx-rb .br{top:-2px;bottom:-2px;border-radius:5px}
#txR1 .tag{position:absolute;top:-28px;transform:translateX(-50%);white-space:nowrap;padding:3px 9px;border-radius:999px;background:#FF7A1A;color:#0a0a0b;font-size:12px;font-weight:600;pointer-events:none}
#txR1 .tag span{font-weight:500;opacity:.75}
#txR1 .tx-seg{margin-top:3px}
/* R2 · Handles */
#txR2 .rd b{font-size:20px;letter-spacing:-.02em}
#txR2 .tx-rb{height:34px;border-radius:8px;overflow:visible}
#txR2 .tx-rb .br{top:-4px;bottom:-4px;border-width:2px;background:rgba(255,255,255,.06)}
/* R3 · Zoom */
#txR3 .tx-rb.ov{height:22px}
#txR3 .tx-rb.dt{height:44px}
#txR3 .zl{display:flex;align-items:center;gap:8px;margin:6px 0 4px;font-size:11px;color:rgba(244,244,245,.5)}
#txR3 .zl b{color:#f4f4f5;font-size:12px}
#txR3 .zl hr{flex:1;border:0;border-top:1px dashed rgba(255,255,255,.14);margin:0}
#txSw{position:fixed;z-index:40;top:14px;left:50%;transform:translateX(-50%);display:flex;gap:2px;padding:3px;border-radius:999px;font:600 12px Inter,system-ui,sans-serif;background:rgba(255,122,26,.95)!important;color:#0a0a0b}
#txSw a{padding:5px 10px;border-radius:999px;color:#0a0a0b;text-decoration:none;white-space:nowrap}
#txSw a[aria-current=true]{background:#0a0a0b;color:#fff}
@media(max-width:820px){
 #txSw{top:100px;left:12px;transform:none;font-size:11px}#txSw a{padding:5px 8px}
 #txR0,#txR1,#txR2,#txR3{left:8px;right:8px;bottom:calc(var(--sheetH,34vh) + 10px);padding:10px 10px 8px;border-radius:16px}
 .tx-box .hd{flex-wrap:wrap;gap:8px}.tx-box .hd .tx-seg{order:3;width:100%;justify-content:space-between}.tx-box .tx-seg button{padding:5px 9px}
 #txR0 .tx-rb{height:38px}
 #txR1{flex-direction:column;padding-top:34px;gap:6px}#txR1 .st{width:100%}#txR1 .tx-seg{order:2;width:100%;justify-content:space-between;margin:0}
 #txR2 .rd b{font-size:17px}
}`;
  document.head.append(css); document.body.classList.add('tx', 'tx-' + OPT);

  // preview switch, labelled on screen (owner rule: options labelled on the image)
  const sw = document.createElement('nav'); sw.id = 'txSw'; sw.className = 'glass'; sw.setAttribute('aria-label', 'Timeline preview');
  sw.innerHTML = [['r0', 'Ribbon · current'], ['r1', 'R1 · Slim'], ['r2', 'R2 · Handles'], ['r3', 'R3 · Zoom']].map(([k, t]) => { const u = new URL(location.href); u.searchParams.set('tl', k);
    return `<a href="${u.pathname + u.search}" aria-current="${k === OPT}">${t}</a>`; }).join('');
  document.body.append(sw);

  const PRE = [['live', 'Live'], ['7', '7D'], ['30', '30D'], ['365', '1Y'], ['1826', '5Y'], ['all', 'All']];
  const preset = k => k === 'live' ? null : k === 'all' ? { a: M0, b: now() } : { a: now() - (+k) * DAY, b: now() };
  const segPre = txt => { const s = document.createElement('div'); s.className = 'tx-seg' + (txt ? ' txt' : '');
    s.innerHTML = PRE.map(([k, t]) => `<button data-k="${k}" aria-pressed="${k === 'live'}">${k === 'live' ? '<span class="tx-live">Live</span>' : t}</button>`).join('');
    s.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; setRange(preset(b.dataset.k)); };
    subs.push(r => { const m = r && PRE.find(([k]) => k !== 'live' && r.b >= now() - DAY && (k === 'all' ? r.a <= M0 + DAY : Math.abs(r.b - r.a - k * DAY) < DAY));
      s.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(r ? !!m && x.dataset.k === m[0] : x.dataset.k === 'live'))); });
    return s; };
  const monthBars = () => MONTHS.map(([t, c]) => [t, c, Date.UTC(Y(t), Mo(t) + 1, 1) - t]);

  /* One strip: bars (or heat cells) over a time domain, with the window drawn on top. Drag the window to move it, click elsewhere to
     jump there (same length), drag an end to resize it (handles), arrow keys step by the window's length. */
  function strip(o) {
    const rb = document.createElement('div'); rb.className = 'tx-rb ' + (o.cls || ''); rb.tabIndex = 0; rb.setAttribute('role', 'slider'); rb.setAttribute('aria-label', o.label || 'Time window');
    rb.innerHTML = '<canvas></canvas><div class="br">' + (o.handles ? '<i class="hl"></i><i class="hr"></i>' : '') + '</div>';
    const cv = rb.firstChild, br = rb.lastChild, span = () => o.to() - o.from(), t2f = t => (t - o.from()) / span(), f2t = f => o.from() + f * span();
    function draw() {
      const w = rb.clientWidth, h = rb.clientHeight; if (!w) return; const dp = devicePixelRatio || 1; cv.width = w * dp; cv.height = h * dp; const g = cv.getContext('2d'); g.scale(dp, dp);
      const bg = o.bg && o.bg(); if (bg) { g.fillStyle = 'rgba(255,255,255,.08)'; const x0 = t2f(bg[0]) * w; g.fillRect(x0, 0, t2f(bg[1]) * w - x0, h); }
      const bars = o.bars(); const srt = bars.map(b => b[1]).sort((x, y) => x - y); o.maxLin = Math.max(1, srt[Math.floor(srt.length * .9)] || 1);  /* 90th percentile: one busy month does not flatten the rest */ const mx = Math.log1p(o.max ? o.max(bars) : Math.max(1, ...bars.map(b => b[1])));
      for (const [t, c, len] of bars) { const x = t2f(t) * w, bw = len / span() * w, inW = cur && t + len > cur.a && t <= cur.b, k = c ? Math.log1p(c) / mx : 0;
        if (o.heat) { const q = c ? Math.min(1, Math.pow(c / o.maxLin, 2.2)) : 0; g.fillStyle = `rgba(255,122,26,${c ? (.08 + .92 * q).toFixed(3) : .03})`; g.fillRect(x, 0, Math.max(1, bw - (bw > 4 ? 1 : 0)), h); continue; }
        const hh = c ? Math.max(2, k * (h - 4)) : 0; g.fillStyle = inW ? '#FF7A1A' : 'rgba(255,255,255,.3)'; g.fillRect(x, h - hh, Math.max(1, bw - (bw > 3 ? 1 : 0)), hh); }
      if (cur && cur.b >= o.from() && cur.a <= o.to()) { const l = Math.max(0, t2f(cur.a)), r = Math.min(1, t2f(cur.b)); br.style.display = ''; br.style.left = l * 100 + '%'; br.style.width = Math.max(.3, (r - l) * 100) + '%'; }
      else br.style.display = 'none';
      o.after && o.after(t2f);
    }
    let drag = null; const fx = e => { const r = rb.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    const edge = e => { if (!o.handles || !cur) return ''; const w = rb.clientWidth, x = fx(e) * w, l = t2f(cur.a) * w, r = t2f(cur.b) * w; return Math.abs(x - l) < 12 ? 'a' : Math.abs(x - r) < 12 ? 'b' : ''; };
    rb.addEventListener('pointerdown', e => { rb.setPointerCapture(e.pointerId); const t = f2t(fx(e)), m = edge(e); if (m) { drag = { m }; return; }
      const len = cur ? cur.b - cur.a : (o.defLen || 30 * DAY);
      if (cur && t >= cur.a && t <= cur.b) drag = { m: 'move', off: t - cur.a, len }; else { drag = { m: 'move', off: len / 2, len }; setRange({ a: t - len / 2, b: t + len / 2 }); } });
    rb.addEventListener('pointermove', e => { if (!drag) { rb.style.cursor = edge(e) ? 'ew-resize' : ''; return; } const t = f2t(fx(e)), MIN = DAY - 1;
      if (drag.m === 'a') setRange({ a: Math.min(t, cur.b - MIN), b: cur.b }); else if (drag.m === 'b') setRange({ a: cur.a, b: Math.max(t, cur.a + MIN) });
      else { const a = Math.max(M0, Math.min(now() - drag.len, t - drag.off)); setRange({ a, b: a + drag.len }); } });
    rb.addEventListener('pointerup', () => drag = null); rb.addEventListener('pointercancel', () => drag = null);
    rb.addEventListener('keydown', e => { if (!/Arrow(Left|Right)/.test(e.key)) return; e.preventDefault(); const r = cur || preset('30'), st = (r.b - r.a + 1) * (e.key === 'ArrowLeft' ? -1 : 1); setRange({ a: r.a + st, b: r.b + st }); });
    subs.push(draw); addEventListener('resize', draw); requestAnimationFrame(draw);
    return { el: rb, draw };
  }
  const yearLabels = (el, step) => { const w = el.clientWidth || 800, s = step || (w < 500 ? 5 : w < 900 ? 4 : 2), t2f = t => (t - M0) / (now() - M0); let h = '';
    for (let y = 2000; y <= Y(now()); y += s) if (y < Y(now()) - 1) h += `<span style="left:${t2f(Date.UTC(y, 0, 1)) * 100}%">${y}</span>`;
    el.innerHTML = h + '<span class="nw" style="left:100%">Now</span>'; };
  const box = (id, html) => { const el = document.createElement('section'); el.id = id; el.className = 'tx-box glass'; el.setAttribute('aria-label', 'Timeline'); el.innerHTML = html; document.body.append(el); return el; };
  const readout = el => { const rd = el.querySelector('.rd b'); counters.push(el.querySelector('.tx-c')); subs.push(r => rd.textContent = label(r)); rd.textContent = label(null); };
  const HD = '<div class="hd"><div class="rd"><span class="tx-k">Showing</span><b></b></div><span class="tx-c"></span><span class="sp"></span></div>';
  const overview = (o = {}) => strip(Object.assign({ from: () => M0, to: now, bars: monthBars, max: () => MAXM }, o));

  // ---------- Ribbon · current (owner's pick, without play) ----------
  function buildR0() {
    const el = box('txR0', HD + '<div class="tx-yl"></div>'); el.querySelector('.hd').append(segPre()); readout(el);
    const s = overview(); el.querySelector('.tx-yl').before(s.el); const yl = el.querySelector('.tx-yl'); subs.push(() => yearLabels(yl)); addEventListener('resize', () => yearLabels(yl)); yearLabels(yl);
  }
  // ---------- R1 · Slim: one line, the date rides on the window ----------
  function buildR1() {
    const el = box('txR1', '<div class="st"><span class="tag"></span><div class="tx-yl"></div></div>'); el.prepend(segPre(true)); counters.push({ set textContent(v) { tagN = v; tag(); } });
    let tagN = ''; const tg = el.querySelector('.tag'), st = el.querySelector('.st'), yl = el.querySelector('.tx-yl');
    const s = overview({ after: t2f => { if (!cur) return; const f = (t2f(cur.a) + t2f(cur.b)) / 2, w = st.clientWidth, half = tg.offsetWidth / 2; tg.style.left = Math.max(half, Math.min(w - half, f * w)) + 'px'; } });
    function tag() { tg.innerHTML = cur ? `${label(cur)}${tagN ? ' <span>· ' + tagN + '</span>' : ''}` : 'Live · last 2 days'; if (!cur) tg.style.left = 'calc(100% - ' + (tg.offsetWidth / 2) + 'px)'; else s.draw(); }
    st.insertBefore(s.el, yl); subs.push(() => { tag(); yearLabels(yl); }); addEventListener('resize', () => yearLabels(yl)); yearLabels(yl); tag();
  }
  // ---------- R2 · Handles: heat strip, drag either end to stretch the window ----------
  function buildR2() {
    const el = box('txR2', HD + '<div class="tx-yl"></div>'); el.querySelector('.hd').append(segPre()); readout(el);
    const s = overview({ heat: true, handles: true, defLen: 30 * DAY, label: 'Time window: drag to move, drag either end to resize' });
    const yl = el.querySelector('.tx-yl'); yl.before(s.el); subs.push(() => yearLabels(yl)); addEventListener('resize', () => yearLabels(yl)); yearLabels(yl);
  }
  // ---------- R3 · Zoom: all years on top picks the year, the year below (day by day) picks the days ----------
  function buildR3() {
    const el = box('txR3', HD + '<div class="zl"><b></b><hr><span>day by day</span></div><div class="tx-yl mo"></div>'); el.querySelector('.hd').append(segPre()); readout(el);
    let fy = Y(now()); const days = {}, yb = el.querySelector('.zl b'), mo = el.querySelector('.tx-yl.mo');
    const yA = () => Date.UTC(fy, 0, 1), yB = () => Math.min(now(), Date.UTC(fy + 1, 0, 1) - 1);
    const load = y => { if (days[y]) return; days[y] = []; A.range(Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1) - 1).then(rows => { const c = {}; for (const r of rows) { const k = Math.floor(r.t / DAY); c[k] = (c[k] || 0) + 1; }
      days[y] = Object.entries(c).map(([k, n]) => [k * DAY, n, DAY]); if (y === fy) det.draw(); }).catch(() => {}); };
    const ov = overview({ cls: 'ov', label: 'Choose the year', bg: () => [yA(), yB()], defLen: 7 * DAY });
    const det = strip({ cls: 'dt', from: yA, to: () => Date.UTC(fy + 1, 0, 1) - 1, bars: () => days[fy] || [], defLen: 7 * DAY, label: 'Choose the days',
      after: () => { yb.textContent = fy; mo.innerHTML = MON.map((m, i) => `<span style="left:${(Date.UTC(fy, i, 15) - yA()) / (Date.UTC(fy + 1, 0, 1) - yA()) * 100}%">${phone() ? m[0] : m}</span>`).join(''); } });
    el.querySelector('.zl').before(ov.el); el.querySelector('.zl').after(det.el);
    subs.push(r => { const y = r ? Y(r.a) : Y(now()); if (y !== fy) { fy = y; } load(fy); ov.draw(); det.draw(); }); load(fy);
  }

  A.meta().then(m => {
    MONTHS = Object.entries(m.months).map(([k, c]) => [Date.UTC(+k.slice(0, 4), +k.slice(5) - 1, 1), c]).sort((a, b) => a[0] - b[0]); MAXM = Math.max(1, ...MONTHS.map(x => x[1]));
    YEARS = m.years; MAXY = Math.max(1, ...Object.values(YEARS));
    ({ r0: buildR0, r1: buildR1, r2: buildR2, r3: buildR3 })[OPT]();
    // deep links for previews and sharing: ?from=YYYY-MM[-DD]&to=YYYY-MM[-DD]
    const p = s => s && /^\d{4}-\d{2}(-\d{2})?$/.test(s) ? Date.parse(s.length === 7 ? s + '-01' : s) : NaN, fa = p(qs.get('from')), ta = p(qs.get('to'));
    if (Number.isFinite(fa)) { const tb = Number.isFinite(ta) ? (qs.get('to').length === 7 ? Date.UTC(Y(ta), Mo(ta) + 1, 1) - 1 : ta + DAY - 1) : now(); setRange({ a: fa, b: tb }, true); }
    else subs.forEach(f => f(cur));
  }).catch(() => {});
  window.InvGlobeTimeline = { setRange, get range() { return cur; } };
})();
