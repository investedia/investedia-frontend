/* /history · H1 "Period strip under the globe" (owner pick, 4 Dec 2026), Style 1. Loaded after history.js; uses its globals
   (EV, S, render, range) and wraps render() the same way history.js does — history.js itself is unchanged.
   Bars = published historical articles per month (real counts from the loaded bundle; months with none stay empty).
   Tabs filter by category (same filter as the globe). Click a month: the globe moves to that month. Not investment advice. */
(function () {
  const host = document.getElementById('hxStrip'); if (!host || !window.InvChart || typeof render !== 'function') return;
  const DAY = InvChart.DAY, YEAR = InvChart.YEAR, MONTH = 30.44 * DAY;
  const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const NAME = { economy: 'Economy & projects', companies: 'Companies', commodities: 'Commodities', markets: 'Markets', technology: 'Technology', geopolitics: 'Geopolitics & trade' };
  const css = n => getComputedStyle(host).getPropertyValue(n).trim();
  let ch = null, built = false, cat = undefined, X = [], months = [], tot = [], byCat = {}, tabsCats = [];
  function data() {
    const m = new Map(); byCat = {};
    for (const e of EV) { const k = e.d.slice(0, 7); let r = m.get(k); if (!r) { r = { t: 0 }; m.set(k, r); } r.t++; r[e.c] = (r[e.c] || 0) + 1; byCat[e.c] = (byCat[e.c] || 0) + 1; }
    if (!m.size) return false;
    // every month from the first to the last, so a month without articles is a visible gap (zero), not skipped
    const first = [...m.keys()].sort()[0], last = [...m.keys()].sort().at(-1); months = [];
    for (let y = +first.slice(0, 4), mo = +first.slice(5, 7); ; mo++) { if (mo > 12) { mo = 1; y++; } const k = y + '-' + String(mo).padStart(2, '0'); months.push(k); if (k === last) break; }
    X = months.map(k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, 15)); tot = months.map(k => (m.get(k) || { t: 0 }).t);
    tabsCats = Object.keys(byCat).sort((a, b) => byCat[b] - byCat[a]).slice(0, 4);
    host._m = m; return true;
  }
  function series() {
    const S1 = [{ id: 'all', name: 'All articles', unit: 'n', color: css('--t3') || '#6E6E78', kind: 'bar', fmt: v => Math.round(v) + ' articles', res: [{ step: '1M', label: 'Monthly', dateStep: '1M', slot: MONTH, x: X, y: tot }] }];
    if (S.cat) S1.push({ id: 'cat', name: NAME[S.cat] || S.cat, unit: 'n', color: css('--or') || '#FF7A1A', kind: 'bar', fmt: v => Math.round(v) + ' articles', res: [{ step: '1M', label: 'Monthly', dateStep: '1M', slot: MONTH, x: X, y: months.map(k => (host._m.get(k) || {})[S.cat] || 0) }] });
    return S1;
  }
  function shell() {
    host.innerHTML = `<div class="ps-card"><div class="ps-tabs" role="tablist">${[[null, 'All articles', EV.length]].concat(tabsCats.map(c => [c, NAME[c] || c, byCat[c]])).map(([c, l, n]) => `<button role="tab" data-c="${c || ''}"><small>${l}</small><b>${n.toLocaleString('en-GB')}</b><span>2000–2026 · published</span></button>`).join('')}</div>
      <div class="ps-body"><div class="ps-bar"><div class="ps-leg"><span><i style="background:var(--t3)"></i>All articles</span><span class="ps-lc"></span></div><div class="ps-now"></div><div class="seg ps-per"><button data-y="5">5Y</button><button data-y="10">10Y</button><button data-y="0" class="on">All</button></div></div>
      <div class="ps-plot"></div><p class="ps-note">Published historical articles per month. Click a month to move the globe there; scroll or pinch to zoom, drag to pan. Not investment advice.</p></div></div>`;
    ch = InvChart.create(host.querySelector('.ps-plot'), { series: series(), units: { n: { name: 'articles', axis: v => String(Math.round(v)), fmt: v => Math.round(v) + ' articles' } }, events: [], zero: true, padX: .01, meta: false, note: false, endLabels: false, minSpan: 12 * MONTH,
      theme: { bg: css('--s1'), grid: css('--hair'), gridDash: [3, 4], gridX: 'rgba(0,0,0,0)', zero: css('--hair'), axis: css('--t3'), axisStrong: css('--t2'), cross: css('--t3'), accent: css('--or'), labelHi: css('--t1'), guide: css('--hair'), chip: css('--s3'), chipInk: css('--t1'), pillBg: css('--s3'), endInk: css('--bg'), font: 'Inter, system-ui, sans-serif', fs: 11, lw: 1.5, area: false, axisSide: 'left', xTicks: 'none', crossH: false },
      onHover: () => {} });
    // a click or a tap (not a drag) picks the nearest month; works without hover on touch screens
    let down = null; const plot = host.querySelector('.ps-plot');
    plot.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    plot.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) { down = null; return; } down = null; const t = ch.timeAt(e.clientX); if (t == null || !isFinite(t)) return;
      let b = 0; for (let i = 0; i < X.length; i++) if (Math.abs(X[i] - t) < Math.abs(X[b] - t)) b = i;
      S.g = 'month'; S.d = months[b] + '-15'; S.sel = null; document.querySelectorAll('#gran button').forEach(n => n.classList.toggle('on', n.dataset.g === 'month')); render(); });
    host.addEventListener('click', e => { const t = e.target.closest('[data-c],[data-y]'); if (!t) return;
      if (t.dataset.y != null && t.closest('.ps-per')) { host.querySelectorAll('.ps-per button').forEach(n => n.classList.toggle('on', n === t)); const y = +t.dataset.y; y ? ch.setView(X.at(-1) - y * YEAR, X.at(-1) + MONTH) : ch.reset(); return; }
      if (t.dataset.c != null) { S.cat = t.dataset.c || null; S.sel = null; render(); } });
    host.__chart = ch; /* read-only handle for tests */
    built = true;
  }
  function update() {
    if (!EV.length) return;
    if (!built) { if (!data()) return; shell(); }
    if (cat !== S.cat) { cat = S.cat; const v = ch.view; ch.setSeries(series()); ch.setView(v[0], v[1], true); host.querySelector('.ps-lc').innerHTML = S.cat ? `<i style="background:var(--or)"></i>${NAME[S.cat] || S.cat}` : ''; }
    host.querySelectorAll('.ps-tabs button').forEach(b => { const on = (b.dataset.c || null) === (S.cat || null); b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const [a, b] = range(), x0 = Date.parse(a + 'T00:00:00Z'), x1 = Date.parse(b + 'T00:00:00Z') + DAY;
    ch.setBands([{ x0, x1: Math.max(x1, x0 + 6 * DAY), fill: 'rgba(255,122,26,.18)', edge: 'rgba(255,122,26,.6)' }]);
    const k = a.slice(0, 7), r = host._m.get(k);
    host.querySelector('.ps-now').innerHTML = S.g === 'month' ? `<b>${MONL[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}</b><span>${(r ? r.t : 0).toLocaleString('en-GB')} articles${S.cat ? ' · ' + ((r && r[S.cat]) || 0) + ' ' + (NAME[S.cat] || S.cat) : ''}</span>` : '';
    const v = ch.view; if (x0 < v[0] || x1 > v[1]) { const w = v[1] - v[0]; ch.setView(Math.max(X[0] - MONTH, x0 - w / 2), x0 + w / 2); }
  }
  // phone: the strip sits directly under the globe (before the article list); desktop: under the globe + list row
  const mq = matchMedia('(max-width: 860px)'), wrap = document.querySelector('#hx .wrap'), gl = document.querySelector('#hx .gl');
  const place = () => { if (!wrap || !gl) return; if (mq.matches) { if (host.previousElementSibling !== gl) gl.after(host); } else if (host.previousElementSibling !== wrap) wrap.after(host); };
  place(); mq.addEventListener ? mq.addEventListener('change', place) : mq.addListener(place);
  const _r = render; render = function () { _r(); try { update(); } catch (e) { /* the strip must never break the page */ } };
  update();
})();
