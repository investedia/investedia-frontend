/* Investedia interactive price chart (owner 1 Dec 2026).
   Wheel or pinch zooms in and out of time around the pointer, drag pans, range buttons (1M 3M 6M 1Y All),
   line or candles (open / high / low / close), crosshair with the day's values, double-click resets. Smooth (eased) redraws.
   InvPriceChart.mount(element, asset, {root}) — asset = {s, sp}; history from <root>assets/hist/<symbol>.json, else the asset's recent closes. */
window.InvPriceChart = (() => {
  const RANGES = [['1M', 22], ['3M', 66], ['6M', 130], ['1Y', 260], ['All', 1e9]];
  const fd = (t, o) => new Date(t).toLocaleDateString('en-GB', o);
  async function load(a, root) {
    const sym = String(a.s || '').replace(/-USD$|=F$|^\^/g, ''); let h = null;
    try { const r = await fetch(root + 'assets/hist/' + encodeURIComponent(sym) + '.json'); if (r.ok) h = await r.json(); } catch (e) {}
    if (h && h.daily && h.daily.length > 5) return { rows: h.daily.map(d => ({ t: d[0] * 1000, o: d[1], h: d[2], l: d[3], c: d[4] })), src: (h.src || 'Yahoo Finance') + ', daily', ohlc: true };
    const sp = (a.sp || []).filter(Number.isFinite);
    return sp.length > 2 ? { rows: sp.map(c => ({ t: null, c, o: c, h: c, l: c })), src: 'Investedia price feed, last ' + sp.length + ' closes', ohlc: false } : null;
  }
  function mount(el, a, opt = {}) {
    if (!a) return;
    el.innerHTML = '<div class="ich-bar"><span class="ich-r"></span><span class="ich-m"><button data-m="line" aria-pressed="true">Line</button><button data-m="candle" aria-pressed="false">Candles</button></span><span class="ich-sp"></span></div><div class="ich-c"><canvas aria-label="Price chart. Scroll to zoom, drag to move."></canvas><div class="ich-tip" hidden></div></div><div class="ich-src"></div>';
    load(a, opt.root || '../../').then(D => {
      if (!D) { el.innerHTML = '<div class="empty">No price history for this asset yet.</div>'; return; }
      const cv = el.querySelector('canvas'), wrap = el.querySelector('.ich-c'), tip = el.querySelector('.ich-tip'), rr = el.querySelector('.ich-r'), N = D.rows.length, PR = 56;
      let t0 = Math.max(0, N - 66), t1 = N, v0 = t0, v1 = t1, mode = 'line', hover = -1, raf = 0;
      const lastT = D.rows[N - 1].t;
      el.querySelector('.ich-src').textContent = 'Source: ' + D.src + (lastT ? ' · up to ' + fd(lastT, { day: 'numeric', month: 'short', year: 'numeric' }) : '') + ' · Not investment advice';
      if (!D.ohlc) el.querySelector('.ich-m').remove();
      rr.innerHTML = RANGES.filter(([, n]) => n < N || n > 1e8).map(([l, n]) => `<button data-n="${n}">${l}</button>`).join('');
      const press = () => { const w = t1 - t0; rr.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(Math.abs(Math.min(+b.dataset.n, N) - w) < 1.5 && t1 > N - .5))); };
      const go = (a2, b2) => { const w = Math.max(6, Math.min(N, b2 - a2)); let e = Math.min(N, Math.max(w, b2)); t0 = e - w; t1 = e; press(); kick(); };
      rr.onclick = e => { const b = e.target.closest('button'); if (b) go(N - Math.min(+b.dataset.n, N), N); };
      el.querySelector('.ich-m')?.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) return; mode = b.dataset.m; el.querySelectorAll('[data-m]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); kick(); });
      function kick() { if (!raf) raf = requestAnimationFrame(draw); }
      function draw() {
        raf = 0; v0 += (t0 - v0) * .3; v1 += (t1 - v1) * .3; if (Math.abs(v0 - t0) < .02) v0 = t0; if (Math.abs(v1 - t1) < .02) v1 = t1;
        const dpr = devicePixelRatio || 1, W = wrap.clientWidth, H = wrap.clientHeight; if (!W || !H) return;
        if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
        const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
        const i0 = Math.max(0, Math.floor(v0)), i1 = Math.min(N, Math.ceil(v1)), vis = D.rows.slice(i0, i1); if (!vis.length) return;
        let lo = Infinity, hi = -Infinity; for (const r of vis) { lo = Math.min(lo, mode === 'candle' ? r.l : r.c); hi = Math.max(hi, mode === 'candle' ? r.h : r.c); }
        const pad = (hi - lo) * .1 || hi * .01 || 1; lo -= pad; hi += pad;
        const X = i => (i + .5 - v0) / (v1 - v0) * (W - PR), Y = c => 8 + (hi - c) / (hi - lo) * (H - 32);
        g.font = '11px Inter,sans-serif'; g.lineWidth = 1;
        for (let k = 0; k <= 4; k++) { const c = lo + (hi - lo) * k / 4, y = Y(c); g.strokeStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(0, y); g.lineTo(W - PR, y); g.stroke(); g.fillStyle = 'rgba(160,160,170,.85)'; g.fillText(c.toLocaleString('en-US', { maximumFractionDigits: c < 10 ? 2 : c < 1000 ? 1 : 0 }), W - PR + 6, y + 4); }
        if (D.rows[0].t) { const step = Math.max(1, Math.round((v1 - v0) / 5)); for (let i = Math.ceil(v0 / step) * step; i < v1; i += step) { const r = D.rows[i]; if (!r) continue; g.fillText(fd(r.t, (v1 - v0) > 150 ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }), Math.max(0, X(i) - 20), H - 8); } }
        const first = vis[0].c, last = vis[vis.length - 1].c, col = last >= first ? '#34d399' : '#f87171';
        if (mode === 'candle') { const bw = Math.max(1, (W - PR) / (v1 - v0) * .6); for (let i = i0; i < i1; i++) { const r = D.rows[i], x = X(i), u = r.c >= r.o; g.strokeStyle = g.fillStyle = u ? '#34d399' : '#f87171'; g.beginPath(); g.moveTo(x, Y(r.h)); g.lineTo(x, Y(r.l)); g.stroke(); const ya = Y(Math.max(r.o, r.c)), yb = Y(Math.min(r.o, r.c)); g.fillRect(x - bw / 2, ya, bw, Math.max(1, yb - ya)); } }
        else { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, col + '38'); gr.addColorStop(1, col + '00'); g.beginPath(); for (let i = i0; i < i1; i++) { const x = X(i), y = Y(D.rows[i].c); i === i0 ? g.moveTo(x, y) : g.lineTo(x, y); }
          g.strokeStyle = col; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(); g.lineTo(X(i1 - 1), H - 24); g.lineTo(X(i0), H - 24); g.closePath(); g.fillStyle = gr; g.fill(); }
        el.querySelector('.ich-sp').innerHTML = `<b class="${last >= first ? 'up' : 'dn'}">${last >= first ? '↑' : '↓'} ${Math.abs((last / first - 1) * 100).toFixed(2)}%</b> in this view`;
        if (hover >= i0 && hover < i1) { const r = D.rows[hover], x = X(hover), y = Y(r.c); g.strokeStyle = 'rgba(255,255,255,.35)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H - 24); g.moveTo(0, y); g.lineTo(W - PR, y); g.stroke(); g.setLineDash([]); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill();
          tip.hidden = false; tip.innerHTML = (r.t ? `<small>${fd(r.t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</small>` : '') + (D.ohlc ? `Open ${r.o.toFixed(2)} · High ${r.h.toFixed(2)} · Low ${r.l.toFixed(2)} · <b>Close ${r.c.toFixed(2)}</b>` : `<b>${r.c.toFixed(2)}</b>`);
          tip.style.left = (x > W / 2 ? 4 : Math.max(4, W - PR - tip.offsetWidth - 4)) + 'px'; } else tip.hidden = true;
        if (v0 !== t0 || v1 !== t1) kick();
      }
      const idx = e => { const r = cv.getBoundingClientRect(); return v0 + (e.clientX - r.left) / (r.width - PR) * (v1 - v0); };
      cv.addEventListener('wheel', e => { e.preventDefault(); const c = idx(e), f = Math.exp((e.deltaY || 0) * .0016), w = Math.max(6, Math.min(N, (t1 - t0) * f)), k = (c - t0) / ((t1 - t0) || 1); go(c - k * w, c - k * w + w); }, { passive: false });
      const pts = new Map(); let drag = null;
      cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, e.clientX); const v = [...pts.values()]; drag = { x: e.clientX, a: t0, b: t1, d: v.length === 2 ? Math.abs(v[0] - v[1]) : 0 }; });
      cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); hover = Math.round(idx(e) - .5); if (pts.has(e.pointerId)) pts.set(e.pointerId, e.clientX);
        if (drag && pts.size === 2 && drag.d) { const v = [...pts.values()], w = (drag.b - drag.a) * drag.d / Math.max(10, Math.abs(v[0] - v[1])), c = (drag.a + drag.b) / 2; go(c - w / 2, c + w / 2); }
        else if (drag && pts.size === 1) { const di = (e.clientX - drag.x) / (r.width - PR) * (drag.b - drag.a); go(drag.a - di, drag.b - di); }
        kick(); });
      const end = e => { pts.delete(e.pointerId); if (!pts.size) drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      cv.addEventListener('pointerleave', () => { hover = -1; kick(); });
      cv.addEventListener('dblclick', () => go(N - 66, N));
      new ResizeObserver(kick).observe(wrap); press(); kick();
    });
  }
  return { mount };
})();
