/* Investedia chart engine (charts lab, Style 1): canvas, zoom, pan, crosshair, level of detail, event pins that sit on the drawn line. Self-contained, no dependencies. */
/* Investedia chart engine — charts lab prototype (labs only, not loaded by any public page).
   Grown from assets/js/ichart.js (release branch): same principles, extended.
   - Canvas for data (base layer) + a separate overlay canvas for crosshair/hover, so hovering never redraws the data.
   - Level of detail: every series carries one or more resolutions as published (e.g. daily + monthly, quarterly + annual).
     The engine picks the finest one that fits the pixels, never derives finer data, and cross-fades when it switches.
   - Indexed data (sorted Float64Arrays, binary search), min/max column decimation, prefix sums for activity bins.
   - Gestures: wheel / trackpad scroll and pinch, drag with momentum, two-finger pinch, keyboard; double-click resets.
   - Views: absolute, percent change, rebased (=100). Mixed units are never forced onto one axis: two units get two axes,
     more than two switch to rebased and the chart says so.
   - Synchronised crosshair and view across charts in the same group.
   No smoothing of values: points are joined with straight segments (or steps for policy rates) exactly as observed. */
(function () {
  'use strict';
  const DAY = 864e5, YEAR = 365.2425 * DAY;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const groups = new Map();
  const perf = { frames: [], draws: [], push(ft, dt) { if (this.frames.length > 4000) { this.frames.splice(0, 2000); this.draws.splice(0, 2000); } this.frames.push(ft); this.draws.push(dt); } };

  // ---------- helpers ----------
  function lb(a, v) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  function niceStep(span, n) { const raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; }
  const NF = [0, 1, 2, 3, 4].map(d => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })); // cached: toLocaleString builds a formatter per call
  const fmtNum = (v, st) => { const a = Math.abs(v), d = st != null ? Math.max(0, Math.min(4, -Math.floor(Math.log10(st) + 1e-9))) : (a >= 100 ? 0 : a >= 10 ? 1 : 2); return (v < 0 ? '−' : '') + NF[d].format(a); };
  const fmtBig = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return s + (a >= 1e12 ? (a / 1e12).toFixed(a >= 1e13 ? 1 : 2) + 'T' : a >= 1e9 ? (a / 1e9).toFixed(a >= 1e11 ? 0 : 1) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(a >= 1e8 ? 0 : 1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'k' : a.toFixed(a >= 10 ? 0 : 2)); };
  const fmtDate = (x, step) => { const d = new Date(x); const D = d.getUTCDate(), M = MON[d.getUTCMonth()], Y = d.getUTCFullYear();
    return step === '1Y' ? String(Y) : step === '1M' ? M + ' ' + Y : step === 'FY' ? 'FY ended ' + D + ' ' + M + ' ' + Y : step === 'FQ' ? 'Quarter ended ' + D + ' ' + M + ' ' + Y : D + ' ' + M + ' ' + Y; };
  function timeTicks(x0, x1, px) {
    const span = x1 - x0, want = Math.max(2, Math.floor(px / (px < 500 ? 64 : 92)));
    const U = [[DAY, 'd', 1], [2 * DAY, 'd', 2], [7 * DAY, 'w', 1], [14 * DAY, 'w', 2], [30.44 * DAY, 'm', 1], [91.3 * DAY, 'm', 3], [182.6 * DAY, 'm', 6], [YEAR, 'y', 1], [2 * YEAR, 'y', 2], [5 * YEAR, 'y', 5], [10 * YEAR, 'y', 10]];
    const [, u, k] = U.find(c => span / c[0] <= want) || U[U.length - 1]; const out = []; const d = new Date(x0); d.setUTCHours(0, 0, 0, 0);
    if (u === 'd' || u === 'w') { if (u === 'w') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); let guard = 0;
      for (; +d <= x1 && guard < 400; guard++, d.setUTCDate(d.getUTCDate() + (u === 'd' ? k : 7 * k))) if (+d >= x0) out.push([+d, d.getUTCDate() === 1 || out.length === 0 && span < 40 * DAY ? d.getUTCDate() + ' ' + MON[d.getUTCMonth()] : String(d.getUTCDate()), d.getUTCDate() === 1]);
      return { ticks: out, unit: u }; }
    d.setUTCDate(1);
    if (u === 'm') { d.setUTCMonth(Math.floor(d.getUTCMonth() / k) * k); let guard = 0; for (; +d <= x1 && guard < 400; guard++, d.setUTCMonth(d.getUTCMonth() + k)) { if (+d < x0) continue; const m = d.getUTCMonth(); out.push([+d, m === 0 ? String(d.getUTCFullYear()) : MON[m], m === 0]); } return { ticks: out, unit: u }; }
    d.setUTCMonth(0); d.setUTCFullYear(Math.floor(d.getUTCFullYear() / k) * k); let guard = 0;
    for (; +d <= x1 && guard < 200; guard++, d.setUTCFullYear(d.getUTCFullYear() + k)) if (+d >= x0) out.push([+d, String(d.getUTCFullYear()), d.getUTCFullYear() % (k * 5 || 10) === 0]);
    return { ticks: out, unit: u };
  }
  function contextLabel(x0, x1) { const a = new Date(x0), b = new Date(x1), span = x1 - x0;
    if (span > 3 * YEAR) return a.getUTCFullYear() + ' – ' + b.getUTCFullYear();
    if (span > 150 * DAY) return MON[a.getUTCMonth()] + ' ' + a.getUTCFullYear() + ' – ' + MON[b.getUTCMonth()] + ' ' + b.getUTCFullYear();
    return a.getUTCDate() + ' ' + MON[a.getUTCMonth()] + (a.getUTCFullYear() !== b.getUTCFullYear() ? ' ' + a.getUTCFullYear() : '') + ' – ' + b.getUTCDate() + ' ' + MON[b.getUTCMonth()] + ' ' + b.getUTCFullYear(); }
  const STEPLABEL = { '1D': 'Daily', '1W': 'Weekly', '1M': 'Monthly', '1Q': 'Quarterly', FQ: 'Quarterly', '1Y': 'Annual', FY: 'Annual' };

  // Activity bins from a daily count array via prefix sums: O(bins · log n) at any zoom.
  function binsFor(x, cum, x0, x1, pxW) {
    const span = x1 - x0, cand = [['1D', DAY], ['1W', 7 * DAY], ['1M', 30.44 * DAY], ['1Q', 91.3 * DAY], ['1Y', YEAR]];
    let pick = cand[cand.length - 1]; for (const c of cand) if (pxW * c[1] / span >= 3) { pick = c; break; }
    const out = []; const d = new Date(x0); d.setUTCHours(0, 0, 0, 0); const step = pick[0];
    if (step === '1W') d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    if (step === '1M' || step === '1Q' || step === '1Y') { d.setUTCDate(1); if (step === '1Q') d.setUTCMonth(Math.floor(d.getUTCMonth() / 3) * 3); if (step === '1Y') d.setUTCMonth(0); }
    const adv = () => { if (step === '1D') d.setUTCDate(d.getUTCDate() + 1); else if (step === '1W') d.setUTCDate(d.getUTCDate() + 7); else d.setUTCMonth(d.getUTCMonth() + (step === '1M' ? 1 : step === '1Q' ? 3 : 12)); };
    let guard = 0;
    while (+d <= x1 && guard++ < 5000) { const a = +d; adv(); const b = +d; const i = lb(x, a), j = lb(x, b); const n = cum[j] - cum[i]; out.push([a, b, n]); }
    return { step, bins: out };
  }

  function makeRes(r) { // normalise a resolution: {step,label,x,y,[cum]}
    if (!(r.x instanceof Float64Array)) r.x = Float64Array.from(r.x);
    if (!(r.y instanceof Float64Array)) r.y = Float64Array.from(r.y, v => v == null ? NaN : v);
    if (r.cum === true) { const c = new Float64Array(r.y.length + 1); for (let i = 0; i < r.y.length; i++) c[i + 1] = c[i] + (isNaN(r.y[i]) ? 0 : r.y[i]); r.cum = c; }
    r.label = r.label || STEPLABEL[r.step] || r.step; return r;
  }

  // ---------- chart ----------
  function create(root, o) {
    const T = Object.assign({ bg: '#0a0a0b', grid: 'rgba(255,255,255,.055)', gridX: 'rgba(255,255,255,.035)', zero: 'rgba(255,255,255,.2)', axis: '#7c7c85', axisStrong: '#b4b4bc', cross: 'rgba(255,255,255,.32)', accent: '#FF7A1A', font: 'Inter, system-ui, sans-serif', fs: 11, lw: 1.5, area: false, lane: 2, laneH: 17, markerR: 3.5, tipClass: '', guide: 'rgba(255,255,255,.10)', stripH: 16 }, o.theme || {});
    const S = { x0: 0, x1: 1, tx0: 0, tx1: 1, ys: {}, tys: {}, alpha: {}, fade: new Map(), hover: null, sel: null, vel: 0, lastT: 0, dirty: true, odirty: true, mode: o.mode || 'abs', forced: null, hoverEv: null };
    const xType = o.xType || 'time', isT = xType === 'time';
    root.classList.add('ivc');
    root.innerHTML = `<div class="ivc-top"><span class="ivc-ctx"></span><span class="ivc-res"></span><span class="ivc-note"></span></div><div class="ivc-plot" tabindex="0" role="application" aria-label="${(o.label || 'Interactive chart').replace(/"/g, '&quot;')}. Scroll or pinch to zoom, drag to pan, arrow keys pan, plus and minus zoom, 0 resets."><canvas class="ivc-c"></canvas><div class="ivc-x" hidden><i class="ivc-xl"></i><i class="ivc-yl"></i><span class="ivc-dots"></span><span class="ivc-xc"></span><span class="ivc-yc"></span></div><div class="ivc-tip ${T.tipClass}" hidden></div><div class="ivc-state" hidden></div><div class="ivc-sr" aria-live="polite"></div></div>${o.navigator ? '<div class="ivc-nav"><canvas></canvas><div class="ivc-win"><i></i><i></i></div></div>' : ''}<div class="ivc-meta"></div>`;
    const plot = root.querySelector('.ivc-plot'), cv = plot.querySelector('canvas'), ctx = cv.getContext('2d');
    // crosshair, dots and date chip are positioned elements: hovering moves them (compositor only) and never repaints a canvas
    const xw = plot.querySelector('.ivc-x'), xl = xw.querySelector('.ivc-xl'), yl = xw.querySelector('.ivc-yl'), dotsEl = xw.querySelector('.ivc-dots'), xc = xw.querySelector('.ivc-xc'), yc = xw.querySelector('.ivc-yc');
    root.style.setProperty('--ivc-cross', T.cross); root.style.setProperty('--ivc-bg', T.bg); root.style.setProperty('--ivc-chip', T.chip || '#26262b'); root.style.setProperty('--ivc-chipink', T.chipInk || '#f4f4f2');
    const tip = plot.querySelector('.ivc-tip'), stEl = plot.querySelector('.ivc-state'), sr = plot.querySelector('.ivc-sr');
    const ctxEl = root.querySelector('.ivc-ctx'), resEl = root.querySelector('.ivc-res'), noteEl = root.querySelector('.ivc-note'), metaEl = root.querySelector('.ivc-meta');
    const nav = root.querySelector('.ivc-nav'), navc = nav && nav.querySelector('canvas'), win = nav && nav.querySelector('.ivc-win');
    let W = 0, H = 0, dpr = 1; const P = { l: 0, r: 0, t: 0, b: 22 };
    let series = [], events = o.events || [], items = o.items || [], bands = o.bands || [];
    let E = [0, 1];
    const minSpan = o.minSpan || (isT ? 5 * DAY : 1);

    function ext() { if (o.extent) return o.extent.slice(); let a = Infinity, b = -Infinity; for (const s of series) for (const r of s.res) if (r.x.length) { a = Math.min(a, r.x[0]); b = Math.max(b, r.x[r.x.length - 1]); } if (!isFinite(a)) return [0, 1]; const pad = (b - a) * (o.padX ?? .02); return [a - pad, b + pad]; }
    function setSeries(list, keepView) {
      series = list.map(s => { if (s.kind === 'heat') { s.x = s.x instanceof Float64Array ? s.x : Float64Array.from(s.x); s.rows.forEach(r => { if (!r.cum) { const c = new Float64Array(r.y.length + 1); for (let i = 0; i < r.y.length; i++) c[i + 1] = c[i] + (r.y[i] || 0); r.cum = c; } }); s.res = s.res || [{ step: '1D', x: s.x, y: s.rows[0].y }]; }
        s.res = s.res.map(makeRes); if (!(s.id in S.alpha)) S.alpha[s.id] = s.visible === false ? 0 : 1; return s; });
      E = ext(); if (!keepView) { const h = o.home || E; S.x0 = S.tx0 = h[0]; S.x1 = S.tx1 = h[1]; }
      else { setView(S.tx0, S.tx1, true); }
      S.cur = {}; layoutAxes(); targetY(true); S.dirty = true; meta(); kick(); drawNav();
    }
    // ---------- view geometry ----------
    const pw = () => W - P.l - P.r, ph = () => H - P.t - P.b;
    const X = x => P.l + (x - S.x0) / (S.x1 - S.x0) * pw(), XI = px => S.x0 + (px - P.l) / pw() * (S.x1 - S.x0);
    const Y = (v, ax) => { const r = S.ys[ax] || [0, 1]; return P.t + (r[1] - v) / (r[1] - r[0] || 1) * ph(); };
    function clampView(a, b) { let span = Math.max(minSpan, b - a); const full = E[1] - E[0]; if (span >= full) return [E[0], E[1]]; let c = (a + b) / 2; a = c - span / 2; b = c + span / 2; if (a < E[0]) { b += E[0] - a; a = E[0]; } if (b > E[1]) { a -= b - E[1]; b = E[1]; } return [a, b]; }
    function setView(a, b, immediate, fromSync) { [a, b] = clampView(a, b); S.tx0 = a; S.tx1 = b; if (immediate || RM) { S.x0 = a; S.x1 = b; } targetY(); S.dirty = true; kick(); if (!fromSync) syncView(a, b); }

    // ---------- resolution / mode ----------
    function pickRes(s) {
      if (s.force) { const f = s.res.find(r => r.step === s.force); if (f) return f; }
      const span = S.tx1 - S.tx0, minPx0 = s.kind === 'bar' ? 7 : (o.minPx || 1.2);
      let best = s.res[s.res.length - 1];
      for (const r of s.res) { // finest first
        if (!r.x.length) continue; const i = lb(r.x, S.tx0), j = lb(r.x, S.tx1), n = Math.max(1, j - i);
        const covers = r.x[0] <= S.tx1 && r.x[r.x.length - 1] >= S.tx0;
        const minPx = r.minPx || (r.kind === 'candle' ? 5 : minPx0); if (covers && pw() / n >= minPx || covers && n <= 2) { best = r; break; }
      }
      return best;
    }
    function effMode() { return S.forced || S.mode; }
    function layoutAxes() {
      const vis = series.filter(s => s.visible !== false && s.kind !== 'hist');
      const units = [...new Set(vis.map(s => s.unit || ''))];
      S.forced = null; let note = '';
      if (S.mode === 'abs' && units.length > 2) { S.forced = 'rebased'; note = units.length + ' different units: switched to rebased (index, start of view = 100) so lines can share one axis.'; }
      else if (S.mode === 'abs' && units.length === 2) note = 'Two units: ' + unitName(units[0]) + ' on the right axis, ' + unitName(units[1]) + ' on the left.';
      else if (effMode() === 'pct') note = 'Percent change from the first value in view.';
      else if (effMode() === 'rebased') note = note || 'Rebased: first value in view = 100.';
      S.units = units; noteEl.textContent = o.note === false ? '' : note;
      for (const s of series) s.ax = s.kind === 'hist' ? 'hist' : effMode() !== 'abs' ? 'R' : (units.indexOf(s.unit || '') === 1 ? 'L' : 'R');
      const leftUsed = series.some(s => s.ax === 'L' && s.visible !== false);
      const narrow = W < 520, side = T.axisSide || 'right', heat = series.some(s => s.kind === 'heat' && s.visible !== false);
      P.r = o.axis === false ? 6 : side === 'right' ? (narrow ? 44 : 56) : (o.padR ?? 10); P.l = leftUsed || side === 'left' ? (o.axisW ? o.axisW(narrow) : (narrow ? 44 : 56)) : (o.padL ?? 8);
      if (heat) { P.l = o.heatLabelW || (narrow ? 86 : 132); if (!series.some(s => s.kind !== 'heat' && s.visible !== false)) P.r = 10; }
      const laned = !T.marker || T.marker === 'dot' || T.marker === 'diamond';
      const laneN = events.length && laned ? (W < 520 ? Math.min(T.lane, 1) : T.lane) : 0;
      P.t = (o.padT ?? 10) + (events.length ? (laned ? laneN * T.laneH + 14 : T.marker === 'footnote' ? 20 : T.marker === 'flag' ? 4 : 8) : 0); P.b = o.xAxis === false ? 6 : 22;
      S.laneN = laneN;
    }
    function unitName(u) { return (o.units && o.units[u] && o.units[u].name) || u || 'value'; }
    function baseVal(s, r) { // first valid value at or after the view start (anchor)
      const a = o.anchor != null ? o.anchor : S.tx0; let i = lb(r.x, a); if (o.anchor != null && i > 0 && r.x[i] !== a) i--; for (; i < r.y.length; i++) if (!isNaN(r.y[i]) && r.y[i] !== 0) return r.y[i]; return NaN; }
    function tv(s, r, v, b) { const m = effMode(); if (s.kind === 'hist' || m === 'abs') return v; return m === 'pct' ? (v / b - 1) * 100 : v / b * 100; }
    function targetY(snap) {
      const lo = {}, hi = {}; const a = S.tx0, b = S.tx1;
      for (const s of series) { if (s.visible === false) continue; const ax = s.ax || 'R';
        if (s.kind === 'hist') { const r = s.res[0]; const B = binsFor(r.x, r.cum, a, b, pw() || 600); let m = 0; for (const q of B.bins) if (q[2] > m) m = q[2]; lo[ax] = 0; hi[ax] = Math.max(hi[ax] || 0, hv(m)); continue; }
        if (s.kind === 'heat') continue;
        const r = pickRes(s), bv = baseVal(s, r); let i = Math.max(0, lb(r.x, a) - 1), j = Math.min(r.x.length, lb(r.x, b) + 1); const cdl = r.kind === 'candle';
        for (let k = i; k < j; k++) { const v0 = r.y[k]; if (isNaN(v0)) continue; const vl = tv(s, r, cdl ? r.l[k] : v0, bv), vh = tv(s, r, cdl ? r.h[k] : v0, bv); if (!(ax in lo) || vl < lo[ax]) lo[ax] = vl; if (!(ax in hi) || vh > hi[ax]) hi[ax] = vh; }
        if (s.kind === 'bar' || o.zero) { lo[ax] = Math.min(lo[ax] ?? 0, 0); hi[ax] = Math.max(hi[ax] ?? 0, 0); } }
      for (const ax of Object.keys(lo)) { let l = lo[ax], h = hi[ax]; if (!isFinite(l) || !isFinite(h)) continue; const d = (h - l) || Math.abs(h) || 1; const z = ax === 'hist';
        S.tys[ax] = [z || (l >= 0 && (series.find(s => s.ax === ax && s.kind === 'bar'))) ? Math.min(0, l) : l - d * .08, h + d * (z ? .08 : .1)]; if (snap || !S.ys[ax] || RM) S.ys[ax] = S.tys[ax].slice(); }
    }

    // ---------- frame loop ----------
    let raf = 0, dead = false, lastFrame = 0;
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
    function frame(now) {
      raf = 0; if (dead) return; const dt = lastFrame ? Math.min(64, now - lastFrame) : 16; lastFrame = now; let busy = false;
      // momentum after a drag
      if (S.vel && !ptr.size) { const sp = S.tx1 - S.tx0, d = S.vel * dt; S.tx0 += d; S.tx1 += d; [S.tx0, S.tx1] = clampView(S.tx0, S.tx1); S.x0 = S.tx0; S.x1 = S.tx1; S.vel *= Math.exp(-dt / 325); if (Math.abs(S.vel * 16) < sp * 1e-4) S.vel = 0; targetY(); syncView(S.tx0, S.tx1); busy = true; S.dirty = true; }
      // eased view (wheel zoom / buttons)
      if (S.x0 !== S.tx0 || S.x1 !== S.tx1) { const k = 1 - Math.exp(-dt / 70), sp = S.tx1 - S.tx0; S.x0 += (S.tx0 - S.x0) * k; S.x1 += (S.tx1 - S.x1) * k; if (Math.abs(S.x0 - S.tx0) < sp * 1e-4 && Math.abs(S.x1 - S.tx1) < sp * 1e-4) { S.x0 = S.tx0; S.x1 = S.tx1; } busy = true; S.dirty = true; }
      for (const ax in S.tys) { const y = S.ys[ax], t = S.tys[ax]; if (!y) { S.ys[ax] = t.slice(); continue; } if (Math.abs(y[0] - t[0]) + Math.abs(y[1] - t[1]) > Math.abs(t[1] - t[0]) * 1e-4) { const k = 1 - Math.exp(-dt / 90); y[0] += (t[0] - y[0]) * k; y[1] += (t[1] - y[1]) * k; busy = true; S.dirty = true; } else if (y[0] !== t[0] || y[1] !== t[1]) { y[0] = t[0]; y[1] = t[1]; S.dirty = true; } }
      for (const s of series) { const tg = s.visible === false ? 0 : 1, a = S.alpha[s.id] ?? tg; if (a !== tg) { S.alpha[s.id] = RM ? tg : Math.abs(tg - a) < .04 ? tg : a + (tg - a) * (1 - Math.exp(-dt / 60)); busy = true; S.dirty = true; } }
      for (const [k, f] of S.fade) { f.a -= dt / 200; if (f.a <= 0) S.fade.delete(k); busy = true; S.dirty = true; }
      if (S.hpx != null) { hoverNow(S.hpx); }
      adapt(now, dt);
      if (S.dirty) { const t0 = performance.now(); draw(); S.dirty = false; S.odirty = true; perf.push(dt, performance.now() - t0); S.ftick = performance.now(); if (win) drawWin(); updLabels(); }
      if (S.odirty) { over(); S.odirty = false; }
      if (busy) kick(); else { clearTimeout(S.srT); S.srT = setTimeout(summary, 450); if (o.onSettle && !gesturing(now)) o.onSettle(S.tx0, S.tx1); }
      o.onView && (S.lv0 !== S.x0 || S.lv1 !== S.x1) && (S.lv0 = S.x0, S.lv1 = S.x1, o.onView(S.x0, S.x1, busy));
    }
    function updLabels() {
      if (isT) { const c = contextLabel(S.x0, S.x1); if (c !== S.lctx) { ctxEl.textContent = c; S.lctx = c; } }
      const s = series.find(s => s.visible !== false && s.kind !== 'hist'); let rl = '';
      if (s) { const r = pickRes(s); rl = r.label; if (s.res.length > 1 && r !== s.res[0] && s.res[0].x.length) rl += ' · zoom in for ' + s.res[0].label.toLowerCase(); }
      const h = series.find(s => s.kind === 'hist' && s.visible !== false); if (h && S.binStep) rl = (rl ? rl + ' · ' : '') + 'Articles per ' + { '1D': 'day', '1W': 'week', '1M': 'month', '1Q': 'quarter', '1Y': 'year' }[S.binStep];
      if (rl !== S.lres) { resEl.textContent = rl; S.lres = rl; resEl.classList.remove('in'); void resEl.offsetWidth; resEl.classList.add('in'); }
    }

    // ---------- draw ----------
    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); const PW = pw(), PH = ph();
      ctx.font = `500 ${T.fs}px ${T.font}`; ctx.textBaseline = 'middle';
      for (const b of bands) { const a = Math.max(P.l, X(b.x0)), c = Math.min(W - P.r, X(b.x1)); if (c <= a) continue; ctx.fillStyle = b.fill || 'rgba(255,122,26,.06)'; ctx.fillRect(a, P.t, c - a, PH); if (b.edge) { ctx.strokeStyle = b.edge; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(Math.round(c) + .5, P.t); ctx.lineTo(Math.round(c) + .5, H - P.b); ctx.stroke(); ctx.setLineDash([]); } if (b.label && c - a > 90) { ctx.fillStyle = b.ink || T.axis; ctx.textAlign = 'right'; ctx.font = `500 ${T.fs - .5}px ${T.font}`; ctx.fillText(b.label, c - 8, P.t + 17); ctx.font = `500 ${T.fs}px ${T.font}`; } } /* labelled bands: e.g. 'before spin-off' scope */
      // y grid + right axis
      const R = S.ys.R || S.ys.hist; const axR = S.ys.R ? 'R' : 'hist';
      if (R && o.axis !== false) { const st = axR === 'hist' && S.hlog ? (R[1] - R[0] > 2.5 ? 1 : .5) : niceStep(R[1] - R[0], Math.max(2, Math.floor(PH / (T.gridGap || 52)))); ctx.textAlign = 'left';
        const fm = axisFmt('R');
        for (let v = Math.ceil(R[0] / st) * st, g = 0; v <= R[1] && g < 50; v += st, g++) { const y = Math.round(Y(v, axR)) + .5; const isZero = Math.abs(v) < st / 1e6;
          ctx.strokeStyle = isZero && (effMode() !== 'abs' || R[0] < 0) ? T.zero : T.grid; ctx.lineWidth = 1; if (T.gridDash && !isZero) ctx.setLineDash(T.gridDash); ctx.beginPath(); ctx.moveTo(P.l, y); ctx.lineTo(W - P.r, y); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = T.axis; const side = T.axisSide || 'right';
          if (side === 'right') ctx.fillText(fm(v, st), W - P.r + 7, y); else if (side === 'left') { ctx.textAlign = 'right'; ctx.fillText(fm(v, st), P.l - 7, y); ctx.textAlign = 'left'; } else if (y - 8 > P.t && y < H - P.b - 6) ctx.fillText(fm(v, st), P.l + 2, y - 7); }
        if (effMode() === 'rebased') { const y = Y(100, 'R'); if (y > P.t && y < P.t + PH) { ctx.strokeStyle = T.zero; ctx.beginPath(); ctx.moveTo(P.l, Math.round(y) + .5); ctx.lineTo(W - P.r, Math.round(y) + .5); ctx.stroke(); } }
      }
      if (S.ys.L) { const L = S.ys.L, st = niceStep(L[1] - L[0], Math.max(2, Math.floor(PH / 52))), fm = axisFmt('L'); ctx.textAlign = 'right';
        for (let v = Math.ceil(L[0] / st) * st, g = 0; v <= L[1] && g < 50; v += st, g++) { ctx.fillStyle = T.axis; ctx.fillText(fm(v, st), P.l - 7, Y(v, 'L')); } }
      // x ticks
      if (o.xAxis !== false) { ctx.textAlign = 'center';
        const tk = isT ? timeTicks(S.x0, S.x1, PW).ticks : (() => { const s = niceStep(S.x1 - S.x0, Math.floor(PW / 70)) || 1, a = []; for (let v = Math.ceil(S.x0 / s) * s, g = 0; v <= S.x1 && g < 60; v += s, g++) a.push([v, (o.xFormat || String)(v), v === 0]); return a; })();
        if (T.baseline) { ctx.strokeStyle = T.baseline; ctx.beginPath(); ctx.moveTo(P.l, H - P.b + .5); ctx.lineTo(W - P.r, H - P.b + .5); ctx.stroke(); }
        for (const [x, l, strong] of tk) { const px = X(x); if (px < P.l + 10 || px > W - P.r - 10) continue; ctx.fillStyle = strong ? T.axisStrong : T.axis; ctx.fillText(l, px, H - P.b + 12); ctx.strokeStyle = strong ? T.grid : T.gridX;
          ctx.beginPath(); if (T.xTicks === 'tick') { ctx.moveTo(Math.round(px) + .5, H - P.b); ctx.lineTo(Math.round(px) + .5, H - P.b + 4); ctx.strokeStyle = T.baseline || T.axis; } else if (T.xTicks !== 'none') { ctx.moveTo(Math.round(px) + .5, P.t); ctx.lineTo(Math.round(px) + .5, H - P.b); } ctx.stroke(); } }
      // series
      ctx.save(); ctx.beginPath(); ctx.rect(P.l, P.t - 2, PW, PH + 4); ctx.clip();
      for (const s of series) { const a = S.alpha[s.id]; if (!(a > 0)) continue;
        if (s.kind === 'hist') { drawHist(s, a); continue; }
        if (s.kind === 'heat') { drawHeat(s, a); continue; }
        const r = pickRes(s), prev = S.cur[s.id];
        if (prev && prev !== r) { S.fade.set(s.id, { r: prev, a: 1 }); } S.cur[s.id] = r;
        const f = S.fade.get(s.id); if (f && f.r !== r) { const k = Math.max(0, f.a); drawSeries(s, f.r, a * k); drawSeries(s, r, a * (1 - k)); } else drawSeries(s, r, a);
      }
      // items strip (individual articles)
      if (items.length) drawItems();
      ctx.restore();
      if (events.length) drawEvents();
      if (o.endLabels !== false) endLabels();
    }
    function axisFmt(ax) { const m = effMode(); if (m === 'pct') return (v, st) => (v > 0 ? '+' : '') + fmtNum(v, st) + '%'; if (m === 'rebased') return (v, st) => fmtNum(v, st);
      if (ax === 'hist' || (ax === 'R' && !S.ys.R)) return v => S.hlog ? (v < .05 ? '0' : fmtBig(Math.round(Math.pow(10, v) - 1))) : fmtBig(v);
      const u = S.units[ax === 'L' ? 1 : 0]; const U = o.units && o.units[u]; return U && U.axis ? U.axis : (v, st) => fmtNum(v, st); }
    function drawSeries(s, r, a) {
      const xs = r.x, ys = r.y, n = xs.length; if (!n) return; const ax = s.ax; const bv = baseVal(s, r);
      let i0 = Math.max(0, lb(xs, S.x0) - 1), i1 = Math.min(n - 1, lb(xs, S.x1)); ctx.globalAlpha = a;
      if (s.kind === 'bar') { // grouped bars: offset within slot
        const slot = r.slot || (n > 1 ? (xs[n - 1] - xs[0]) / (n - 1) : YEAR); const wpx = slot / (S.x1 - S.x0) * pw(); const g = s.group || [0, 1]; const bw = Math.max(1, wpx * .72 / g[1]); const y0 = Y(0, ax);
        for (let i = i0; i <= i1; i++) { const v = ys[i]; if (isNaN(v)) continue; const cx = X(xs[i]) - wpx * .86 + bw * g[0]; const y = Y(tv(s, r, v, bv), ax); // a bar fills its period: [end − slot, end]
          const hi = S.sel && s.hl && s.hl(i, r); ctx.fillStyle = v < 0 && s.neg ? s.neg : hi ? T.accent : (typeof s.color === 'function' ? s.color(i, r) : s.color); const top = Math.min(y, y0), h = Math.max(1, Math.abs(y - y0));
          if (bw > 6 && ctx.roundRect) { ctx.beginPath(); ctx.roundRect(cx, top, bw - (bw > 8 ? 1.5 : .5), h, v >= 0 ? [2, 2, 0, 0] : [0, 0, 2, 2]); ctx.fill(); } else ctx.fillRect(cx, top, bw - .5, h); }
        ctx.globalAlpha = 1; return; }
      if (r.kind === 'candle') { // range candles: body open→close, wick low→high; rising = hollow, falling = filled (no green/red)
        const slot = r.slot || 30 * DAY, wpx = slot / (S.x1 - S.x0) * pw(), bw = Math.max(1, Math.min(18, wpx * .62));
        ctx.lineWidth = 1; for (let i = i0; i <= i1; i++) { if (isNaN(ys[i])) continue; const x = Math.round(X(xs[i])) + .5, yo = Y(tv(s, r, r.o[i], bv), ax), yc = Y(tv(s, r, ys[i], bv), ax), yh = Y(tv(s, r, r.h[i], bv), ax), yl = Y(tv(s, r, r.l[i], bv), ax), up = ys[i] >= r.o[i];
          ctx.strokeStyle = up ? (s.upColor || s.color) : (s.dnColor || T.accent); ctx.beginPath(); ctx.moveTo(x, yh); ctx.lineTo(x, Math.min(yo, yc)); ctx.moveTo(x, Math.max(yo, yc)); ctx.lineTo(x, yl); ctx.stroke();
          const top = Math.min(yo, yc), h = Math.max(1, Math.abs(yc - yo)); if (up) { ctx.strokeRect(Math.round(x - bw / 2) + .5, Math.round(top) + .5, Math.max(1, Math.round(bw) - 1), Math.max(1, Math.round(h))); } else { ctx.fillStyle = s.dnColor || T.accent; ctx.fillRect(Math.round(x - bw / 2), Math.round(top), Math.max(1, Math.round(bw)), Math.max(1, Math.round(h))); } }
        if (o.endLabels !== false) { let j = Math.min(i1, n - 1); while (j > 0 && (xs[j] > S.x1 || isNaN(ys[j]))) j--; const v = tv(s, r, ys[j], bv); s._end = xs[j] >= S.x0 ? [Y(v, ax), v, ax] : null; }
        ctx.globalAlpha = 1; return; }
      const dec = (i1 - i0) > pw() * 1.5; const step = s.step === true;
      ctx.beginPath(); let started = false, col = -1e9, lo = 0, hi = 0, lastY = 0, fx = 0, lx = 0;
      let gapped = false;
      for (let i = i0; i <= i1; i++) { const v = ys[i]; if (isNaN(v)) { if (started && dec) { ctx.lineTo(col, lo); ctx.lineTo(col, hi); } if (started) gapped = true; started = false; col = -1e9; continue; }
        const x = X(xs[i]), y = Y(tv(s, r, v, bv), ax);
        if (!started) { ctx.moveTo(x, y); started = true; fx = x; col = Math.round(x); lo = hi = y; lastY = y; lx = x; continue; }
        if (dec) { const c = Math.round(x); if (c !== col) { ctx.lineTo(col, lo); ctx.lineTo(col, hi); if (step) ctx.lineTo(c, lastY); col = c; lo = hi = y; ctx.lineTo(x, y); } else { if (y < lo) lo = y; if (y > hi) hi = y; } }
        else { if (step) ctx.lineTo(x, lastY); ctx.lineTo(x, y); }
        lastY = y; lx = x; }
      if (dec && started) { ctx.lineTo(col, lo); ctx.lineTo(col, hi); }
      if (step && started && s.extendLast) ctx.lineTo(Math.min(X(S.x1), X(xs[n - 1] + (s.extendLast === true ? 0 : s.extendLast))), lastY);
      if ((s.area ?? T.area) && started && i1 > i0 && !gapped) { /* no fill across a break: pieces must never be joined */ ctx.save(); const g = ctx.createLinearGradient(0, P.t, 0, H - P.b); g.addColorStop(0, s.areaColor || hexA(s.color, T.areaA || .18)); g.addColorStop(1, hexA(s.color, 0)); ctx.lineTo(lx, H - P.b); ctx.lineTo(fx, H - P.b); ctx.closePath(); ctx.fillStyle = g; ctx.fill(); ctx.restore();
        // re-stroke path (area closed it)
        ctx.globalAlpha = a; drawLineOnly(s, r, i0, i1, bv, ax, dec, step); }
      else { ctx.strokeStyle = s.color; ctx.lineWidth = s.width || T.lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.setLineDash(s.dash || []); ctx.stroke(); ctx.setLineDash([]); }
      // point markers when sparse
      if (i1 > i0 && pw() / (i1 - i0 + 1) > 22 && s.dots !== false) { ctx.fillStyle = s.color; for (let i = i0; i <= i1; i++) { if (isNaN(ys[i])) continue; ctx.beginPath(); ctx.arc(X(xs[i]), Y(tv(s, r, ys[i], bv), ax), 2.2, 0, 7); ctx.fill(); } }
      if (o.endLabels !== false) { let j = Math.min(i1, n - 1); while (j > 0 && (xs[j] > S.x1 || isNaN(ys[j]))) j--; if (xs[j] >= S.x0 && !isNaN(ys[j])) { const v = tv(s, r, ys[j], bv); s._end = [Y(v, ax), v, ax]; } else s._end = null; }
      ctx.globalAlpha = 1;
    }
    function drawLineOnly(s, r, i0, i1, bv, ax, dec, step) { ctx.beginPath(); let st = false, lastY = 0;
      for (let i = i0; i <= i1; i++) { const v = r.y[i]; if (isNaN(v)) { st = false; continue; } const x = X(r.x[i]), y = Y(tv(s, r, v, bv), ax); if (!st) { ctx.moveTo(x, y); st = true; } else { if (step) ctx.lineTo(x, lastY); ctx.lineTo(x, y); } lastY = y; }
      ctx.strokeStyle = s.color; ctx.lineWidth = s.width || T.lw; ctx.lineJoin = 'round'; ctx.stroke(); }
    function hexA(c, a) { if (c[0] !== '#') return c; const n = parseInt(c.slice(1, 7), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
    function drawHist(s, a) { const r = s.res[0]; const B = binsFor(r.x, r.cum, S.x0, S.x1, pw()); S.binStep = B.step; S.bins = B; s._bins = B;
      ctx.globalAlpha = a; const y0 = Y(0, 'hist'); const bwpx = B.bins.length ? X(B.bins[0][1]) - X(B.bins[0][0]) : 0, gap = bwpx > 4 ? Math.min(3, bwpx * .18) : 0;
      if (T.histLine) { ctx.beginPath(); let st = false; const yb = Y(0, 'hist'); for (const [b0, b1, n] of B.bins) { const y = Y(hv(n), 'hist'); if (!st) { ctx.moveTo(X(b0), yb); st = true; } ctx.lineTo(X(b0), y); ctx.lineTo(X(b1), y); } if (st) { ctx.lineTo(X(B.bins[B.bins.length - 1][1]), yb); ctx.closePath(); ctx.fillStyle = s.fill || hexA(s.color[0] === '#' ? s.color : '#888888', .12); ctx.fill(); ctx.strokeStyle = s.color; ctx.lineWidth = T.lw; ctx.stroke(); } ctx.globalAlpha = 1; return; }
      if (T.histGrad) { const g = ctx.createLinearGradient(0, P.t, 0, H - P.b); g.addColorStop(0, s.color); g.addColorStop(1, s.colorLow || 'rgba(255,255,255,.04)'); ctx.fillStyle = g; } else ctx.fillStyle = s.color;
      const round = T.histRound && bwpx > 5 && ctx.roundRect;
      ctx.beginPath(); for (const [b0, b1, n] of B.bins) { if (!n) continue; const x0 = X(b0), x1 = X(b1), y = Y(hv(n), 'hist'); if (round) ctx.roundRect(x0 + gap * .5, y, Math.max(.6, x1 - x0 - gap), y0 - y, [Math.min(4, bwpx / 3), Math.min(4, bwpx / 3), 0, 0]); else ctx.rect(x0 + gap * .5, y, Math.max(.6, x1 - x0 - gap), y0 - y); } ctx.fill(); ctx.globalAlpha = 1; }
    function hv(n) { return S.hlog ? Math.log10(1 + n) : n; }
    // heat rows: one row per category, cells = exact counts per bin, intensity per row (or across rows) on an orange ramp
    function drawHeat(s, a) { const R0 = s.rows; if (!R0.length) return; const B = binsFor(s.x, R0[0].cum, S.x0, S.x1, pw()); S.binStep = B.step; s._bins = B;
      const PH = ph(), rh = PH / R0.length, gap = rh > 8 ? 1.5 : .5, lo = T.heatLo || [26, 26, 30], hiC = T.heatHi || [255, 122, 26]; let gmax = 1; const I0 = B.bins.map(q => lb(s.x, q[0])), I1 = B.bins.map(q => lb(s.x, q[1])); const cnt = R0.map(r => { const c = r.cum, out = new Array(I0.length); for (let j = 0; j < I0.length; j++) out[j] = c[I1[j]] - c[I0[j]]; return out; }); /* bin edges looked up once per frame, not once per row */
      if (s.norm !== 'row') for (const row of cnt) for (const n of row) if (n > gmax) gmax = n; s._cnt = cnt; ctx.globalAlpha = a;
      // 24 intensity levels, one path per level: a few fills per frame instead of one style change per cell
      const LV = 24, paths = Array.from({ length: LV }, () => new Path2D()), xs0 = B.bins.map(q => X(q[0])), xs1 = B.bins.map(q => X(q[1]));
      cnt.forEach((row, k) => { let m = gmax; if (s.norm === 'row') { m = 1; for (const n of row) if (n > m) m = n; } const y = P.t + k * rh;
        for (let j = 0; j < row.length; j++) { const n = row[j]; if (!n) continue; const lv = Math.min(LV - 1, Math.floor(Math.sqrt(n / m) * LV)); const x0 = xs0[j], w = xs1[j] - x0; paths[lv].rect(x0, y + gap / 2, Math.max(.6, w - (w > 4 ? 1 : 0)), rh - gap); } });
      for (let lv = 0; lv < LV; lv++) { const t = (lv + .5) / LV; ctx.fillStyle = `rgb(${lo.map((c, i) => Math.round(c + (hiC[i] - c) * t)).join(',')})`; ctx.fill(paths[lv]); }
      ctx.restore(); ctx.save(); ctx.font = `500 ${T.fs}px ${T.font}`; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; const sel = S.heatRow;
      R0.forEach((r, k) => { if (rh < 9 && k % 2) return; ctx.fillStyle = k === sel ? (T.labelHi || '#f4f4f2') : T.axis; ctx.fillText(fitW(r.name, P.l - 12), P.l - 8, P.t + (k + .5) * rh); });
      ctx.restore(); ctx.save(); ctx.beginPath(); ctx.rect(P.l, P.t - 2, pw(), PH + 4); ctx.clip(); ctx.globalAlpha = 1; }
    function fitW(t, w) { if (ctx.measureText(t).width <= w) return t; while (t.length > 2 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }
    function drawItems() { const a = lb(items.x, S.x0), b = lb(items.x, S.x1); const n = b - a; S.itemsShown = n > 0 && n <= (o.maxItems || 900);
      if (!S.itemsShown) return; const yb = H - P.b - 4; const rows = T.itemRows || 3;
      for (let i = a; i < b; i++) { const it = items.list[i]; const x = X(it.x), y = yb - (it.row % rows) * 6 - 2; ctx.fillStyle = it.id === S.sel ? T.accent : (it.color || 'rgba(255,255,255,.55)'); ctx.beginPath(); ctx.arc(x, y, it.id === S.sel ? 3.2 : 1.9, 0, 7); ctx.fill(); } }
    // event lane: clusters + labels packed by priority; labels change with zoom because collisions change
    function drawEvents() {
      const vis = events.filter(e => (!S.efilter || S.efilter(e))); const pts = []; for (const e of vis) { const px = X(e.x); if (px >= P.l - 2 && px <= W - P.r + 2) pts.push({ e, px }); }
      pts.sort((a, b) => a.px - b.px); const G = []; const cpx = o.clusterPx || (T.marker === 'footnote' ? 20 : T.marker === 'flag' ? 10 : 14);
      for (const q of pts) { const g = G[G.length - 1]; if (g && q.px - g.px1 < cpx && q.px - g.px0 < cpx * 3) { g.items.push(q); g.px1 = q.px; } else G.push({ items: [q], px0: q.px, px1: q.px }); } /* capped span: dense markers never chain into one giant cluster */
      for (const g of G) { g.rep = g.items.reduce((a, b) => ((b.e.p || 0) > (a.e.p || 0) ? b : a)).e; g.cx = (g.px0 + g.px1) / 2; g.sel = g.items.some(q => q.e.id === S.sel); g.hot = S.hoverEv && S.hoverEv.rep === g.rep; }
      const M = T.marker || 'dot'; S.G = G;
      if (M === 'footnote') { // numbered markers on the top rule; the page lists the numbers under the chart
        const y = P.t - 11; ctx.font = `700 ${T.fs - 1.5}px ${T.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        G.forEach((g, k) => { g.n = k + 1; const r = 7.5; g.pt = [g.cx, y, 10]; const on = g.sel || g.hot;
          if (on || g.rep.p >= .7) { ctx.strokeStyle = on ? hexA(T.accent, .7) : T.guide; ctx.setLineDash([1, 3]); ctx.beginPath(); ctx.moveTo(Math.round(g.cx) + .5, y + r); ctx.lineTo(Math.round(g.cx) + .5, H - P.b); ctx.stroke(); ctx.setLineDash([]); }
          ctx.beginPath(); ctx.arc(g.cx, y, r, 0, 7); ctx.fillStyle = on ? T.accent : g.rep.p >= .7 ? (T.noteHi || T.labelHi || '#111') : T.bg; ctx.fill(); ctx.strokeStyle = on ? T.accent : (T.noteRing || T.axis); ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = on || g.rep.p >= .7 ? (T.noteInk || T.bg) : T.axisStrong; ctx.fillText(T.noteText ? T.noteText(g.rep, g) : String(g.n), g.cx, y + .5); });
        const key = G.map(g => g.rep.id + ':' + g.items.length).join('|'); if (key !== S.notesKey) { S.notesKey = key; o.onPlaced && setTimeout(() => o.onPlaced(G.map(g => ({ n: g.n, e: g.rep, more: g.items.length - 1, items: g.items.map(q => q.e) }))), 0); }
      } else if (M === 'flag') { // full-height rules with the label written up the rule; labels skip when rules are too close
        let lastLab = -1e9; ctx.font = `600 ${T.fs - .5}px ${T.font}`; ctx.textBaseline = 'middle';
        [...G].sort((a, b) => a.cx - b.cx).forEach(g => { const on = g.sel || g.hot, hi = g.rep.p >= .7;
          if (!on && T.flagMinP && g.rep.p < T.flagMinP) { ctx.strokeStyle = T.guide; ctx.beginPath(); ctx.moveTo(Math.round(g.cx) + .5, P.t); ctx.lineTo(Math.round(g.cx) + .5, P.t + 9); ctx.stroke(); g.pt = [g.cx, P.t + 5, 6, 12]; return; } /* routine events: short tick only */ ctx.strokeStyle = on ? T.accent : hi ? hexA(T.accent, .55) : T.guide; ctx.lineWidth = on ? 1.5 : 1; if (!hi && !on) ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.moveTo(Math.round(g.cx) + .5, P.t); ctx.lineTo(Math.round(g.cx) + .5, H - P.b); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
          const t = (g.rep.short || g.rep.label) + (g.items.length > 1 ? '  +' + (g.items.length - 1) : ''); const w = Math.min(ph() * .55, ctx.measureText(t).width + 4); g.pt = [g.cx, P.t + w / 2, 8, w];
          if ((g.cx - lastLab > 15 || on) && (hi || on || g.rep.p >= .4)) { lastLab = g.cx; ctx.save(); ctx.translate(g.cx + 4, P.t + 4); ctx.rotate(Math.PI / 2); ctx.fillStyle = on ? T.accent : hi ? (T.labelHi || '#f4f4f2') : T.axis; ctx.textAlign = 'left'; ctx.fillText(fit(t, w), 0, -2 - 4); ctx.restore(); } });
      } else if (M === 'pin') { // markers sit on the data: the pin is drawn at the series value on that date
        const ps = series.find(s => s.id === o.pinSeries) || series.find(s => s.visible !== false && s.kind !== 'hist' && s.kind !== 'heat'); const lanes = [[], []]; ctx.font = `600 ${T.fs - .5}px ${T.font}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        [...G].sort((a, b) => (b.sel - a.sel) || ((b.rep.p || 0) - (a.rep.p || 0))).forEach(g => { let py = P.t + 14;
          if (ps && ps.kind === 'hist' && ps._bins) { const q = ps._bins.bins.find(b => b[0] <= g.rep.x && g.rep.x < b[1]); if (q) py = Y(hv(q[2]), 'hist'); }
          else if (ps) { const at = onLine(ps, g.rep.x); if (at) { py = at[1]; g.cx = at[0]; } }
          py = Math.max(P.t + 4, Math.min(H - P.b - 4, py)); g.pt = [g.cx, py, 10]; const on = g.sel || g.hot;
          const t = (g.rep.short || g.rep.label) + (g.items.length > 1 ? ' +' + (g.items.length - 1) : ''), w = Math.min(170, ctx.measureText(t).width + 14); let placed = false;
          for (let L = 0; L < 2 && !placed; L++) { const ly = Math.max(P.t + 2, py - 26 - L * 20), lx = Math.max(P.l, Math.min(W - P.r - w, g.cx - w / 2)); if (lanes.flat().every(([a, b, y0]) => lx + w + 6 < a || lx > b + 6 || Math.abs(y0 - ly) > 20)) { lanes[L].push([lx, lx + w, ly]); g.lab = [lx, ly, w, t]; placed = true; } }
          if (!placed && !on) g.lab = null; });
        for (const g of G) { const on = g.sel || g.hot, [x, y] = g.pt; if (g.lab) { const [lx, ly, w, t] = g.lab; ctx.strokeStyle = on ? T.accent : T.guide; ctx.beginPath(); ctx.moveTo(Math.round(x) + .5, y - 5); ctx.lineTo(Math.round(x) + .5, ly + 8); ctx.stroke();
            ctx.fillStyle = on ? T.accent : (T.pillBg || 'rgba(255,255,255,.1)'); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(lx, ly - 9, w, 18, 9) : ctx.rect(lx, ly - 9, w, 18); ctx.fill(); ctx.fillStyle = on ? (T.noteInk || '#0a0a0b') : (g.rep.p >= .7 ? (T.labelHi || '#f4f4f2') : T.axisStrong); ctx.fillText(fit(t, w - 12), lx + 7, ly + .5); g.labRect = [lx, ly - 9, w, 18]; } else g.labRect = null;
          ctx.beginPath(); ctx.arc(x, y, on ? 5 : 3.6, 0, 7); ctx.fillStyle = on || g.rep.p >= .7 ? T.accent : (T.labelHi || '#f4f4f2'); ctx.fill(); ctx.strokeStyle = T.bg; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1; }
      } else {
      const lanes = Array.from({ length: S.laneN }, () => []); ctx.font = `600 ${T.fs - .5}px ${T.font}`;
      [...G].sort((a, b) => (b.sel - a.sel) || ((b.rep.p || 0) - (a.rep.p || 0))).forEach(g => { g.lane = -1; const t = g.rep.short || g.rep.label; const w = Math.min(170, ctx.measureText(t).width + 4);
        const x0 = Math.max(P.l, Math.min(W - P.r - w, g.cx - w / 2)); for (let L = 0; L < lanes.length; L++) { if (lanes[L].every(([a, b]) => x0 + w + (T.pill ? 22 : 10) < a || x0 > b + (T.pill ? 22 : 10))) { lanes[L].push([x0, x0 + w]); g.lane = L; g.lx = x0; g.lt = t; g.lw = w; break; } } });
      const mY = P.t - 9; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      for (const g of G) { const multi = g.items.length > 1, c = g.sel ? T.accent : (g.rep.color || (g.rep.p >= .7 ? T.accentSoft || T.accent : T.axisStrong));
        if (g.sel || g.rep.p >= .7 || (S.hoverEv && S.hoverEv === g)) { ctx.strokeStyle = g.sel ? hexA(T.accent, .6) : T.guide; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(Math.round(g.cx) + .5, mY + 4); ctx.lineTo(Math.round(g.cx) + .5, H - P.b); ctx.stroke(); ctx.setLineDash([]); }
        ctx.fillStyle = c; if (multi) { ctx.beginPath(); ctx.arc(g.cx, mY, T.markerR + 2.5, 0, 7); ctx.fill(); ctx.fillStyle = T.bg; ctx.font = `700 9px ${T.font}`; ctx.textAlign = 'center'; ctx.fillText(String(g.items.length), g.cx, mY + .5); ctx.textAlign = 'left'; ctx.font = `600 ${T.fs - .5}px ${T.font}`; }
        else { ctx.beginPath(); if (T.marker === 'diamond') { const r = T.markerR + .5; ctx.moveTo(g.cx, mY - r); ctx.lineTo(g.cx + r, mY); ctx.lineTo(g.cx, mY + r); ctx.lineTo(g.cx - r, mY); ctx.closePath(); } else ctx.arc(g.cx, mY, T.markerR, 0, 7); ctx.fill(); }
        if (g.lane >= 0) { const ly = mY - 12 - g.lane * T.laneH;
          if (T.pill) { ctx.fillStyle = g.sel ? hexA(T.accent, .18) : T.pillBg || 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(g.lx - 6, ly - 8, g.lw + 12, 16, 8) : ctx.rect(g.lx - 6, ly - 8, g.lw + 12, 16); ctx.fill(); }
          ctx.fillStyle = g.sel ? T.accent : g.rep.p >= .7 ? T.labelHi || '#ececf0' : T.axis; ctx.fillText(fit(g.lt, g.lw), g.lx, ly);
          if (g.lane > 0 || Math.abs(g.lx + g.lw / 2 - g.cx) > 4) { ctx.strokeStyle = T.gridX; ctx.beginPath(); ctx.moveTo(g.cx + .5, ly + 6); ctx.lineTo(g.cx + .5, mY - T.markerR - 1); ctx.stroke(); } } }
      S.G = G; ctx.font = `500 ${T.fs}px ${T.font}`;
      }
    }
    // the exact point on the drawn mark at time x: interpolated along a line, the held value on a step line, the top of the bar that covers x;
    // inside a gap (a break) it snaps to the nearest end of the line, so a pin never floats off the drawing
    function onLine(sr, x) { const r = S.cur[sr.id] || pickRes(sr), xs = r.x, ys = r.y, n = xs.length; if (!n) return null; const bv = baseVal(sr, r), YY = v => Y(tv(sr, r, v, bv), sr.ax);
      if (sr.kind === 'bar') { const slot = r.slot || YEAR; let k = lb(xs, x); if (k >= n) k = n - 1; if (xs[k] - slot > x && k > 0) k--; let j = k; while (j >= 0 && isNaN(ys[j])) j--; if (j < 0) return null; const wpx = slot / (S.x1 - S.x0) * pw(), g = sr.group || [0, 1], bw = Math.max(1, wpx * .72 / g[1]); return [X(xs[j]) - wpx * .86 + bw * g[0] + bw / 2, YY(ys[j])]; }
      let k = lb(xs, x); if (k <= 0) { let j = 0; while (j < n && isNaN(ys[j])) j++; return j < n ? [X(xs[j]), YY(ys[j])] : null; }
      if (k >= n) { let j = n - 1; while (j >= 0 && isNaN(ys[j])) j--; return j >= 0 ? [X(xs[j]), YY(ys[j])] : null; }
      const a = k - 1, b = k;
      if (sr.step === true) { let j = xs[b] <= x ? b : a; while (j >= 0 && isNaN(ys[j])) j--; return j >= 0 ? [X(x), YY(ys[j])] : null; }
      if (!isNaN(ys[a]) && !isNaN(ys[b])) { const t = (x - xs[a]) / (xs[b] - xs[a] || 1); return [X(x), YY(ys[a] + (ys[b] - ys[a]) * t)]; }
      let L = a; while (L >= 0 && isNaN(ys[L])) L--; let Rr = b; while (Rr < n && isNaN(ys[Rr])) Rr++; const dl = L >= 0 ? x - xs[L] : Infinity, dr = Rr < n ? xs[Rr] - x : Infinity;
      if (!isFinite(dl) && !isFinite(dr)) return null; const j = dl <= dr ? L : Rr; return [X(xs[j]), YY(ys[j])]; }
    function fit(t, w) { if (ctx.measureText(t).width <= w) return t; while (t.length > 3 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }
    function endLabels() { const L = series.filter(s => s.visible !== false && s._end && s.kind !== 'hist' && s.kind !== 'bar' && s.ax === 'R').map(s => ({ s, y: s._end[0], v: s._end[1] })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < L.length; i++) if (L[i].y - L[i - 1].y < 17) L[i].y = L[i - 1].y + 17; const fm = axisFmt('R'); ctx.font = `600 ${T.fs - .5}px ${T.font}`;
      const rs = (T.axisSide || 'right') === 'right';
      for (const l of L) { const t = fm(l.v), w = ctx.measureText(t).width + 10, x0 = rs ? W - P.r + 3 : W - P.r - w - 2; if (rs) { ctx.fillStyle = T.bg; ctx.fillRect(W - P.r + 1, l.y - 9, P.r - 1, 18); } ctx.globalAlpha = S.alpha[l.s.id]; ctx.fillStyle = l.s.color; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, l.y - 8, rs ? Math.min(w, P.r - 4) : w, 16, 4) : ctx.rect(x0, l.y - 8, w, 16); ctx.fill(); ctx.fillStyle = l.s.ink || T.endInk || '#0a0a0b'; ctx.textAlign = 'left'; ctx.fillText(t, x0 + 4, l.y + .5); ctx.globalAlpha = 1; }
      ctx.font = `500 ${T.fs}px ${T.font}`; }

    // ---------- overlay (crosshair) ----------
    function over() { const h = S.hover; if (!h) { xw.hidden = true; return; } const x = Math.round(X(h.x)); if (x < P.l || x > W - P.r) { xw.hidden = true; return; } xw.hidden = false;
      xl.style.transform = `translate(${x}px,${P.t - 2}px)`; xl.style.height = (H - P.b - P.t + 2) + 'px';
      if (h.py != null && T.crossH !== false) { yl.hidden = false; yl.style.transform = `translate(${P.l}px,${Math.round(h.py)}px)`; yl.style.width = (W - P.r - P.l) + 'px'; } else yl.hidden = true;
      const ds = h.rows.filter(r => r.py != null); while (dotsEl.children.length < ds.length) dotsEl.append(document.createElement('i'));
      for (let k = 0; k < dotsEl.children.length; k++) { const d = dotsEl.children[k], r = ds[k]; if (!r) { d.hidden = true; continue; } d.hidden = false; if (d._c !== r.c) { d.style.background = r.c; d._c = r.c; } d.style.transform = `translate(${X(r.x).toFixed(1)}px,${r.py.toFixed(1)}px)`; }
      if (T.yChip && h.py != null && S.ys.R) { const v = S.ys.R[1] - (h.py - P.t) / ph() * (S.ys.R[1] - S.ys.R[0]); const t = axisFmt('R')(v, (S.ys.R[1] - S.ys.R[0]) / 100); if (t !== S.yct) { yc.textContent = t; S.yct = t; } yc.hidden = false; yc.style.transform = `translate(${W - P.r + 2}px,${Math.round(h.py - 9)}px)`; } else yc.hidden = true; /* value chip on the price axis */
      if (isT && o.xAxis !== false) { const t = fmtDate(h.x, h.step === '1M' || h.step === '1Y' ? h.step : '1D'); if (t !== S.xct) { xc.textContent = t; S.xct = t; S.xcw = xc.offsetWidth; } const lx = Math.max(P.l, Math.min(W - P.r - S.xcw, x - S.xcw / 2)); xc.hidden = false; xc.style.transform = `translate(${lx | 0}px,${H - P.b + 3}px)`; } else xc.hidden = true;
    }
    function hoverNow(px, fromSync, xSync) { S.hpx = null; const x = xSync != null ? xSync : XI(px); const rows = []; let hx = null, step = '';
      for (const s of series) { if (s.visible === false || s.tip === false) continue; const ax = s.ax;
        if (s.kind === 'heat') { const B = s._bins; if (!B || !s._cnt) continue; const j = B.bins.findIndex(b => b[0] <= x && x < b[1]); if (j < 0) continue; const rh = ph() / s.rows.length; let k = Math.floor(((S.hy ?? P.t) - P.t) / rh); k = Math.max(0, Math.min(s.rows.length - 1, k)); if (fromSync) k = S.heatRow ?? k; if (S.heatRow !== k) { S.heatRow = k; S.dirty = true; } const q = B.bins[j];
          if (hx == null) { hx = (q[0] + q[1]) / 2; step = B.step; } rows.push({ id: s.id, n: s.rows[k].name, c: T.accent, x: hx, v: s._cnt[k][j], txt: s._cnt[k][j].toLocaleString('en-US') + ' articles', bin: q, py: null }); continue; }
        if (s.kind === 'hist') { const B = s._bins; if (!B) continue; const q = B.bins.find(b => b[0] <= x && x < b[1]); if (!q) continue; if (hx == null) { hx = (q[0] + q[1]) / 2; step = B.step; } rows.push({ id: s.id, n: s.name, c: s.color, x: (q[0] + q[1]) / 2, v: q[2], txt: q[2].toLocaleString('en-US') + ' articles', bin: q, py: null }); continue; }
        const r = S.cur[s.id] || pickRes(s), xs = r.x; if (!xs.length) continue; let i = lb(xs, x); if (i >= xs.length) i = xs.length - 1;
        if (s.kind === 'bar') { const slot = r.slot || YEAR; if (xs[i] - slot > x) continue; }
        else if (i > 0 && (Math.abs(xs[i - 1] - x) < Math.abs(xs[i] - x) || s.step === true && xs[i] > x)) i--;
        if (s.step === true && xs[i] > x) continue; const v0 = r.y[i]; if (isNaN(v0) || (s.step !== true && xs[i] < S.x0 - (S.x1 - S.x0) * .02) || xs[i] > S.x1) continue;
        const bv = baseVal(s, r), v = tv(s, r, v0, bv); const px2 = s.step === true ? x : s.kind === 'bar' ? xs[i] - (r.slot || YEAR) / 2 : xs[i]; if (hx == null) { hx = px2; step = r.step; }
        const ohlc = r.kind === 'candle' ? { o: r.o[i], h: r.h[i], l: r.l[i] } : null; rows.push({ id: s.id, n: s.name, c: s.color, x: px2, v, raw: v0, py: s.kind === 'bar' && s.group ? null : Y(v, ax), r, i, s, ohlc }); }
      if (hx == null) { clearHover(true); return; }
      if (xSync != null && !rows.length) { clearHover(true); return; }
      S.hover = { x: hx, rows, step, py: fromSync ? null : rows.length === 1 ? rows[0].py : null }; S.odirty = true; kick();
      if (!fromSync) { syncHover(hx); o.onHover && o.onHover(hx, rows); }
      const evNear = (S.G || []).filter(g => Math.abs(g.cx - X(hx)) < 8).flatMap(g => g.items.map(q => q.e)).slice(0, W < 520 ? 1 : 3);
      const it = items.list && S.itemsShown ? nearItem(X(hx), S.hy) : null;
      if (o.tooltip === false || fromSync && o.syncTip !== true || performance.now() - (S.wheelT || 0) < 160) { tip.hidden = true; return; } // no tooltip churn while zooming
      const head = isT ? (rows[0] && rows[0].bin ? binLabel(rows[0].bin, step) : fmtDate(rows[0] && rows[0].s && rows[0].s.kind === 'bar' ? rows[0].r.x[rows[0].i] : hx, rows[0] && rows[0].r && rows[0].r.dateStep || step)) : (o.xFormat || String)(hx);
      const m = effMode();
      const html = `<div class="ivc-th">${head}</div>` + rows.map(r => `<div class="ivc-tr"><i style="background:${r.c}"></i><span>${esc(r.n)}</span><b>${r.txt || valTxt(r.s, r.v, r.raw, m)}</b></div>${r.ohlc ? `<div class="ivc-ohlc">O ${fmtNum(r.ohlc.o, .0001)} · H ${fmtNum(r.ohlc.h, .0001)} · L ${fmtNum(r.ohlc.l, .0001)} · C ${fmtNum(r.raw, .0001)}</div>` : ''}`).join('')
        + (it ? `<div class="ivc-ti">${esc(it.label)}</div>` : '') + evNear.map(e => `<div class="ivc-te">${esc(e.label)}</div>`).join('');
      tip.hidden = false; if (html !== S.tipHtml) { tip.innerHTML = html; S.tipHtml = html; S.tw = tip.offsetWidth; S.th = tip.offsetHeight; } const tw = S.tw, th = S.th, X0 = X(hx); let left = X0 + 14; if (left + tw > W - 4) left = X0 - 14 - tw; if (left < 4) left = 4;
      const ys = rows.filter(r => r.py != null).map(r => r.py); const top = Math.max(4, Math.min(H - P.b - th, (ys.length ? Math.min(...ys) : P.t + 20) - th / 2)); tip.style.transform = `translate(${left | 0}px,${top | 0}px)`;
    }
    function binLabel(q, step) { const a = new Date(q[0]); if (step === '1D') return fmtDate(q[0]); if (step === '1W') return 'Week of ' + fmtDate(q[0]); if (step === '1M') return MON[a.getUTCMonth()] + ' ' + a.getUTCFullYear(); if (step === '1Q') return 'Q' + (Math.floor(a.getUTCMonth() / 3) + 1) + ' ' + a.getUTCFullYear(); return String(a.getUTCFullYear()); }
    function valTxt(s, v, raw, m) { const f = s.fmt || (o.units && o.units[s.unit] && o.units[s.unit].fmt) || (x => fmtNum(x)); if (m === 'abs' || s.kind === 'hist') return f(v); const t = m === 'pct' ? (v > 0 ? '+' : '') + fmtNum(v) + '%' : fmtNum(v); return `${t} <small>${f(raw)}</small>`; }
    const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    function clearHover(local) { const had = !!S.hover; S.hover = null; S.hpx = null; tip.hidden = true; S.tipHtml = null; S.odirty = true; kick(); if (!local) syncHover(null); if (had && o.onHover) o.onHover(null, []); }
    function nearItem(px, py) { if (!items.list) return null; const a = lb(items.x, XI(px - 6)), b = lb(items.x, XI(px + 6)); let best = null, bd = 1e9; for (let i = a; i < b; i++) { const d = Math.abs(X(items.list[i].x) - px); if (d < bd) { bd = d; best = items.list[i]; } } return py != null && py < H - P.b - 22 ? null : best; }

    // ---------- sync ----------
    const gname = o.group; if (gname) { if (!groups.has(gname)) groups.set(gname, new Set()); }
    const api = {};
    function syncHover(x) { if (!gname) return; for (const c of groups.get(gname)) if (c !== api) c._hoverX(x); }
    function syncView(a, b) { if (!gname || o.syncView === false) return; for (const c of groups.get(gname)) if (c !== api && c._syncView) c._view(a, b); }

    // ---------- gestures ----------
    const ptr = new Map(); let drag = null, pinch = null, lastTap = 0;
    plot.addEventListener('pointerdown', e => { plot.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); const r = plot.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; S.vel = 0;
      if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x0: S.tx0, x1: S.tx1, c: XI((a.x + b.x) / 2 - r.left), cpx: (a.x + b.x) / 2 - r.left }; drag = null; clearHover(); return; }
      drag = { px, py, x0: S.tx0, x1: S.tx1, moved: false, touch: e.pointerType !== 'mouse', hist: [[performance.now(), px]] }; });
    plot.addEventListener('pointermove', e => { const r = plot.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; if (ptr.has(e.pointerId)) ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, k = pinch.d / d, span = (pinch.x1 - pinch.x0) * k, cpx = (a.x + b.x) / 2 - r.left, f = (pinch.c - pinch.x0) / (pinch.x1 - pinch.x0); const shift = (cpx - pinch.cpx) / pw() * span; setView(pinch.c - span * f - shift, pinch.c + span * (1 - f) - shift, true); return; }
      if (drag) { const dx = px - drag.px; if (Math.abs(dx) > 3 || Math.abs(py - drag.py) > 3) drag.moved = true;
        if (drag.moved && (!drag.touch || Math.abs(dx) > Math.abs(py - drag.py) * .6 || drag.h)) { drag.h = true; const k = (drag.x1 - drag.x0) / pw(); setView(drag.x0 - dx * k, drag.x1 - dx * k, true); drag.hist.push([performance.now(), px]); if (drag.hist.length > 6) drag.hist.shift(); if (drag.touch) { clearHover(); return; } } }
      if (e.pointerType === 'mouse' || !drag) { S.hpx = px; S.hy = py; kick(); hoverLane(px, py); } });
    const end = e => { ptr.delete(e.pointerId); if (ptr.size < 2) pinch = null; if (!drag) return; const r = plot.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (drag.moved && drag.h) { const h = drag.hist, a = h[0], b = h[h.length - 1], dt = b[0] - a[0]; if (dt > 0 && performance.now() - b[0] < 80) { const vpx = (b[1] - a[1]) / dt; S.vel = -vpx * (S.tx1 - S.tx0) / pw(); kick(); } }
      else if (!drag.moved) { const now = performance.now(); if (now - lastTap < 300 && drag.touch) { reset(); lastTap = 0; } else { lastTap = now; if (!click(px, py)) { S.hpx = px; S.hy = py; kick(); } } }
      drag = null; };
    plot.addEventListener('pointerup', end); plot.addEventListener('pointercancel', end);
    plot.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !drag) { clearHover(); S.hoverEv = null; plot.style.cursor = ''; } });
    plot.addEventListener('wheel', e => { e.preventDefault(); S.vel = 0; S.wheelT = performance.now(); const r = plot.getBoundingClientRect(), mul = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, dx = e.deltaX * mul, dy = e.deltaY * mul;
      if (Math.abs(dx) > Math.abs(dy) || e.shiftKey) { const k = (S.tx1 - S.tx0) / pw(), d = (e.shiftKey && !dx ? dy : dx) * k; setView(S.tx0 + d, S.tx1 + d, true); return; }
      const c = XI(e.clientX - r.left), f = Math.exp(dy * (e.ctrlKey ? .012 : .0022)), a = c - (c - S.tx0) * f, b = c + (S.tx1 - c) * f; setView(a, b, false); S.hpx = e.clientX - r.left; }, { passive: false });
    plot.addEventListener('dblclick', () => reset());
    plot.addEventListener('keydown', e => { const sp = S.tx1 - S.tx0; const k = { ArrowLeft: () => setView(S.tx0 - sp * .15, S.tx1 - sp * .15), ArrowRight: () => setView(S.tx0 + sp * .15, S.tx1 + sp * .15), '+': () => zoom(.7), '=': () => zoom(.7), '-': () => zoom(1 / .7), '0': () => reset(), Escape: () => clearHover(), ']': () => stepEvent(1), '[': () => stepEvent(-1) }[e.key]; if (k) { e.preventDefault(); k(); } });
    function laneHit(px, py) { if (!S.G) return null; const M = T.marker || 'dot';
      if (M === 'footnote' || M === 'flag' || M === 'pin') { let best = null, bd = 1e9; for (const g of S.G) { if (!g.pt) continue; const [x, y, r, len] = g.pt; let d;
          if (M === 'flag') d = Math.abs(px - x) <= 6 && py >= P.t && py <= P.t + (len || 80) ? Math.abs(px - x) : 1e9; else d = Math.hypot(px - x, py - y) <= r + 2 ? Math.hypot(px - x, py - y) : 1e9;
          if (g.labRect) { const [lx, ly, w, h] = g.labRect; if (px >= lx && px <= lx + w && py >= ly && py <= ly + h) d = 0; } if (d < bd) { bd = d; best = g; } } return best; }
      if (py > P.t) return null; let best = null, bd = 12; for (const g of S.G) { let d = Math.abs(g.cx - px); if (g.lane >= 0) { const ly = P.t - 9 - 12 - g.lane * T.laneH; if (py > ly - 8 && py < ly + 8 && px >= g.lx - 2 && px <= g.lx + g.lw + 2) d = 0; } if (d < bd) { bd = d; best = g; } } return best; }
    function hoverLane(px, py) { const g = laneHit(px, py); if (g !== S.hoverEv) { S.hoverEv = g; S.dirty = true; kick(); plot.style.cursor = g ? 'pointer' : ''; } }
    function click(px, py) { const g = laneHit(px, py); if (g) { if (g.items.length > 1) { const a = g.items[0].e.x, c = g.items[g.items.length - 1].e.x, pad = Math.max((c - a) * .8, (S.tx1 - S.tx0) * .03); setView(a - pad, c + pad); } else select(g.items[0].e.id, 'event'); return true; }
      if (S.itemsShown && py > H - P.b - 24) { const it = nearItem(px, py); if (it) { select(it.id, 'item'); return true; } }
      const bar = series.find(s => s.kind === 'bar' && s.visible !== false && s.onBar); if (bar && S.hover) { const r0 = S.hover.rows.find(r => r.id === bar.id); if (r0) { bar.onBar(r0.i, r0.r); return true; } } return false; }
    function select(id, kind) { S.sel = id; S.dirty = true; kick(); if (kind === 'item') { const it = items.list.find(i => i.id === id); o.onItem && o.onItem(it); } else { const e = events.find(e => e.id === id); o.onEvent && o.onEvent(e); } }
    function stepEvent(d) { const vis = events.filter(e => !S.efilter || S.efilter(e)).sort((a, b) => a.x - b.x); if (!vis.length) return; let i = vis.findIndex(e => e.id === S.sel); i = i < 0 ? (d > 0 ? 0 : vis.length - 1) : Math.max(0, Math.min(vis.length - 1, i + d)); const e = vis[i]; const sp = S.tx1 - S.tx0; if (e.x < S.tx0 || e.x > S.tx1) setView(e.x - sp / 2, e.x + sp / 2); select(e.id, 'event'); sr.textContent = e.label; }

    // ---------- navigator ----------
    function drawNav() { if (!navc) return; const q = navc.getBoundingClientRect(); navc.width = q.width * dpr; navc.height = q.height * dpr; const c = navc.getContext('2d'), w = q.width, h = q.height; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      const s = series.find(s => s.visible !== false) || series[0]; if (!s) return; const ox = x => (x - E[0]) / (E[1] - E[0]) * w;
      if (s.kind === 'hist') { const r = s.res[0]; const B = binsFor(r.x, r.cum, E[0], E[1], w); let m = 1; for (const b of B.bins) m = Math.max(m, b[2]); c.fillStyle = T.navFill || 'rgba(255,255,255,.22)'; for (const [a, b, n] of B.bins) { const hh = n / m * (h - 6); c.fillRect(ox(a), h - hh, Math.max(.5, ox(b) - ox(a) - .5), hh); } }
      else { const r = s.res[s.res.length - 1]; let lo = Infinity, hi = -Infinity; for (const v of r.y) if (!isNaN(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } c.beginPath(); let st = false; for (let i = 0; i < r.x.length; i++) { if (isNaN(r.y[i])) continue; const x = ox(r.x[i]), y = 3 + (hi - r.y[i]) / ((hi - lo) || 1) * (h - 6); st ? c.lineTo(x, y) : c.moveTo(x, y); st = true; } c.strokeStyle = T.navFill || 'rgba(255,255,255,.35)'; c.stroke(); }
      for (const e of events) { c.fillStyle = (e.p || 0) >= .7 ? T.accent : 'rgba(255,255,255,.3)'; c.fillRect(ox(e.x) - .5, 0, 1.5, 4); }
      if (isT) { c.fillStyle = T.axis; c.font = `500 10px ${T.font}`; c.textBaseline = 'top'; const tk = timeTicks(E[0], E[1], w).ticks; for (const [x, l] of tk) { const px = ox(x); if (px > 12 && px < w - 20) c.fillText(l, px + 3, 4); } } }
    function drawWin() { const w = nav.clientWidth, a = (S.x0 - E[0]) / (E[1] - E[0]) * w, b = (S.x1 - E[0]) / (E[1] - E[0]) * w; win.style.transform = `translateX(${a}px)`; win.style.width = Math.max(8, b - a) + 'px'; }
    if (nav) { let od = null; nav.addEventListener('pointerdown', e => { nav.setPointerCapture(e.pointerId); const r = nav.getBoundingClientRect(), x = E[0] + (e.clientX - r.left) / r.width * (E[1] - E[0]), hd = e.target.closest('.ivc-win i');
        if (hd) od = { k: [...win.children].indexOf(hd) ? 'r' : 'l' }; else if (e.target.closest('.ivc-win')) od = { k: 'm', x, x0: S.tx0, x1: S.tx1 }; else { const sp = S.tx1 - S.tx0; setView(x - sp / 2, x + sp / 2); od = { k: 'm', x, x0: x - sp / 2, x1: x + sp / 2 }; } });
      nav.addEventListener('pointermove', e => { if (!od) return; const r = nav.getBoundingClientRect(), x = E[0] + (e.clientX - r.left) / r.width * (E[1] - E[0]); if (od.k === 'm') setView(od.x0 + x - od.x, od.x1 + x - od.x, true); else if (od.k === 'l') setView(Math.min(x, S.tx1 - minSpan), S.tx1, true); else setView(S.tx0, Math.max(x, S.tx0 + minSpan), true); });
      const up = () => od = null; nav.addEventListener('pointerup', up); nav.addEventListener('pointercancel', up); }

    // ---------- meta (source, date, unit, currency) ----------
    function meta() { if (o.meta === false) { metaEl.hidden = true; return; } const seen = new Map(); for (const s of series) { if (s.visible === false || !s.source) continue; const k = s.source + '|' + (s.unitLabel || '') + '|' + (s.retrieved || ''); if (!seen.has(k)) seen.set(k, s); }
      metaEl.innerHTML = [...seen.values()].map(s => `<span><b>${esc(s.source)}</b>${s.unitLabel ? ' · ' + esc(s.unitLabel) : ''}${s.currency ? ' · ' + esc(s.currency) : ''}${s.retrieved ? ' · retrieved ' + esc(s.retrieved) : ''}${s.license ? ' · ' + esc(s.license) : ''}</span>`).join('') + (o.metaExtra ? `<span>${o.metaExtra}</span>` : ''); }
    function summary() { const f = x => isT ? fmtDate(x) : (o.xFormat || String)(x); sr.textContent = `Showing ${f(S.tx0)} to ${f(S.tx1)}. ` + series.filter(s => s.visible !== false && s.kind !== 'hist').map(s => { const r = pickRes(s); const i = lb(r.x, S.tx0), j = lb(r.x, S.tx1); return `${s.name}: ${j - i} ${r.label.toLowerCase()} values`; }).join('. '); }

    // ---------- size ----------
    // adaptive resolution: if frames miss their budget during a gesture, draw at 1x until the gesture ends, then return to full sharpness
    function applyDpr(d) { dpr = d; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); S.dirty = true; kick(); }
    function gesturing(now) { return ptr.size > 0 || now - (S.wheelT || 0) < 200 || now - (S.syncT || 0) < 200 || !!S.vel || S.x0 !== S.tx0 || S.x1 !== S.tx1; }
    function adapt(now, dt) { const g = gesturing(now); if (g) { S.ema = (S.ema || 16.7) * .75 + dt * .25; clearTimeout(S.lowT); S.lowT = 0; if (!S.low && S.full > 1 && S.ema > 21 && o.adaptive !== false) { S.low = true; S.lowN = (S.lowN || 0) + 1; applyDpr(1); } }
      else if (S.low && !S.lowT) S.lowT = setTimeout(() => { S.lowT = 0; if (!gesturing(performance.now())) { S.low = false; S.ema = 16.7; applyDpr(S.full); } }, 180); }
    function resize() { if (dead) return; const r = plot.getBoundingClientRect(); S.full = Math.min(o.maxDpr || 2, devicePixelRatio || 1); dpr = S.low ? 1 : S.full; W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); layoutAxes(); targetY(true); S.dirty = true; kick(); drawNav(); }
    const ro = new ResizeObserver(resize); ro.observe(plot);

    function zoom(f) { const c = (S.tx0 + S.tx1) / 2, s = (S.tx1 - S.tx0) * f; setView(c - s / 2, c + s / 2); }
    function reset() { const h = o.home || E; setView(h[0], h[1]); }
    Object.defineProperties(api, Object.getOwnPropertyDescriptors({ // keeps view/extent/series/mode as live getters
      setView: (a, b, imm) => setView(a, b, imm), zoom, reset, get view() { return [S.tx0, S.tx1]; }, timeAt(clientX) { return XI(clientX - plot.getBoundingClientRect().left); }, get lowResCount() { return S.lowN || 0; }, get extent() { return E.slice(); },
      setSeries: (l, keep) => setSeries(l, keep), get series() { return series; },
      setVisible(id, v) { const s = series.find(s => s.id === id); if (!s) return; s.visible = v; layoutAxes(); targetY(); S.dirty = true; meta(); kick(); },
      setMode(m) { S.mode = m; layoutAxes(); targetY(); S.dirty = true; kick(); }, get mode() { return effMode(); },
      setRes(id, step) { for (const s of series) if (!id || s.id === id) s.force = step || null; targetY(); S.dirty = true; kick(); },
      setEvents(ev) { events = ev || []; layoutAxes(); S.dirty = true; kick(); }, setEventFilter(f) { S.efilter = f; S.dirty = true; kick(); },
      setItems(list) { list = (list || []).slice().sort((a, b) => a.x - b.x); items = { list, x: Float64Array.from(list.map(i => i.x)), length: list.length }; S.dirty = true; kick(); },
      setHistLog(b) { S.hlog = !!b; targetY(true); S.dirty = true; kick(); }, setBands(b) { bands = b || []; S.dirty = true; kick(); }, select: (id, k) => select(id, k || 'event'), clearSelection() { S.sel = null; S.dirty = true; kick(); },
      setState(kind, msg) { if (!kind) { stEl.hidden = true; return; } stEl.hidden = false; stEl.className = 'ivc-state ' + kind; stEl.innerHTML = msg; },
      hoverAt(px) { S.hpx = px; kick(); }, get gesturing() { return gesturing(performance.now()); }, clearHover: () => clearHover(), stepEvent, redraw() { S.dirty = true; kick(); }, resize,
      _hoverX(x) { if (x == null) { clearHover(true); return; } hoverNow(null, true, x); }, _syncView: o.syncView !== false, _view(a, b) { S.syncT = performance.now(); setView(a, b, true, true); },
      destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); if (gname) groups.get(gname).delete(api); root.innerHTML = ''; }
    }));
    if (items && Array.isArray(items)) api.setItems(items);
    if (gname) groups.get(gname).add(api);
    setSeries(o.series || []);
    resize();
    return api;
  }

  window.InvChart = { create, perf, fmtNum, fmtBig, fmtDate, DAY, YEAR, lb, groups, binsFor, timeTicks };
})();
