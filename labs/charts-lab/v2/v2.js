/* Charts lab v2 shell: three new directions after the owner rejected A/B/C (3 Dec 2026).
   D Ink (light editorial) · E Heat (intensity, dense) · F Instrument (graphite, candles and pins). Prototype only. */
(function () {
  const q = new URLSearchParams(location.search), hd = (location.hash.match(/d=([def])/) || [])[1];
  const dir = ['d', 'e', 'f'].includes(q.get('d')) ? q.get('d') : hd || 'd';
  document.documentElement.dataset.dir = dir;
  const DIRS = { d: 'D · Ink', e: 'E · Heat', f: 'F · Instrument' };
  const THEMES = {
    // light editorial print: ink lines, dotted grid, left axis, short ticks, numbered footnotes
    d: { bg: '#f6f6f3', grid: 'rgba(17,17,19,.16)', gridDash: [1, 3], gridX: 'rgba(0,0,0,0)', zero: 'rgba(17,17,19,.55)', axis: '#6d6d74', axisStrong: '#111113', cross: 'rgba(17,17,19,.45)', accent: '#FF7A1A', lw: 1.25, fs: 11, axisSide: 'left', xTicks: 'tick', baseline: '#111113', marker: 'footnote', noteHi: '#111113', noteInk: '#f6f6f3', noteRing: '#111113', labelHi: '#111113', guide: 'rgba(17,17,19,.25)', chip: '#111113', chipInk: '#f6f6f3', histLine: true, endInk: '#f6f6f3', pillBg: 'rgba(17,17,19,.07)', gridGap: 46 },
    // black, dense: heat rows on an orange ramp, full-height event flags, hairline axes on the right
    e: { bg: '#050506', grid: 'rgba(255,255,255,.06)', gridX: 'rgba(255,255,255,0)', axis: '#77777f', axisStrong: '#d8d8dc', cross: 'rgba(255,255,255,.5)', accent: '#FF7A1A', lw: 1.1, fs: 10.5, marker: 'flag', labelHi: '#f4f4f2', guide: 'rgba(255,255,255,.16)', chip: '#FF7A1A', chipInk: '#050506', heatLo: [20, 20, 23], heatHi: [255, 122, 26], gridGap: 30, xTicks: 'none' },
    // graphite instrument: candles and areas, axis labels inside the plot, event pins sitting on the data
    f: { bg: '#17181b', grid: 'rgba(255,255,255,.05)', gridX: 'rgba(255,255,255,0)', axis: '#8a8a93', axisStrong: '#e4e4e8', cross: 'rgba(255,255,255,.4)', accent: '#FF7A1A', lw: 1.6, fs: 11, axisSide: 'inside', marker: 'pin', labelHi: '#f4f4f2', guide: 'rgba(255,255,255,.22)', chip: '#f4f4f2', chipInk: '#17181b', pillBg: 'rgba(255,255,255,.1)', area: true, areaA: .22, gridGap: 58, xTicks: 'none', noteInk: '#17181b' }
  };
  const PAL = { d: ['#111113', '#FF7A1A', '#6b6b72', '#a9a9ae', '#38383d', '#c98a52'], e: ['#FF7A1A', '#f4f4f2', '#8a8a93', '#ffb27a', '#55555c', '#d9d9de'], f: ['#f4f4f2', '#FF7A1A', '#9aa0a8', '#ffc08f', '#62666e', '#cfd2d6'] };
  const DASH = { d: [null, null, [5, 3], [1, 2.5], [8, 3, 1, 3], null], e: [], f: [] };
  const page = location.pathname.split('/').pop().replace('.html', '') || 'index';
  const link = (p, d) => `${p}.html?d=${d}#d=${d}`;
  const top = document.createElement('header'); top.className = 'v2-top';
  top.innerHTML = `<a class="wm" href="${link('index', dir)}">Invested<i>ı<b></b></i>a</a><span class="proto">Prototype</span>
    <nav class="v2-nav">${[['explorer', 'Historical Explorer'], ['compare', 'Compare'], ['company', 'Company']].map(([p, l]) => `<a href="${link(p, dir)}" class="${p === page ? 'on' : ''}">${l}</a>`).join('')}</nav>
    <div class="v2-dirs" role="group" aria-label="Visual direction">${Object.entries(DIRS).map(([k, l]) => `<a href="${link(page, k)}" class="${k === dir ? 'on' : ''}">${l}</a>`).join('')}</div>`;
  document.body.prepend(top);
  const cache = new Map();
  const load = p => { if (!cache.has(p)) cache.set(p, fetch('../data/' + p).then(r => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); })); return cache.get(p); };
  const DAY = 864e5, dms = d => d * DAY;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fd = x => { const d = new Date(x); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const TYPE = { 'other': 'Other', 'macro-data': 'Macro data', 'regulation': 'Regulation', 'capital': 'Capital & funding', 'earnings': 'Earnings', 'geopolitics': 'Geopolitics', 'trade': 'Trade', 'commodity-prices': 'Commodity prices', 'rates': 'Rates', 'm&a': 'M&A', 'energy-supply': 'Energy supply', 'guidance': 'Guidance', 'product-launch': 'Product launch' };
  const cname = c => c === 'United States of America' ? 'United States' : c;
  // OHLC per week / month from daily observations (open = first, high = max, low = min, close = last observation in the period)
  function ohlc(xs, ys, unit) { const out = { x: [], o: [], h: [], l: [], y: [] }; let key = null, o, h, l, c, xm;
    const k = t => { const d = new Date(t); if (unit === 'M') return d.getUTCFullYear() * 12 + d.getUTCMonth(); return Math.floor((t / DAY + 3) / 7); };
    const push = () => { if (key == null) return; out.x.push(xm); out.o.push(o); out.h.push(h); out.l.push(l); out.y.push(c); };
    for (let i = 0; i < xs.length; i++) { const v = ys[i]; if (v == null || isNaN(v)) continue; const kk = k(xs[i]); if (kk !== key) { push(); key = kk; o = h = l = c = v; const d = new Date(xs[i]); xm = unit === 'M' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 15) : (Math.floor((xs[i] / DAY + 3) / 7) * 7 - 3 + 3.5) * DAY; } else { if (v > h) h = v; if (v < l) l = v; c = v; } }
    push(); return out; }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const hud = document.createElement('div'); hud.className = 'perf-hud' + (q.get('fps') ? ' on' : ''); document.body.append(hud);
  if (q.get('fps')) { let last = performance.now(), n = 0, acc = 0; const tick = t => { n++; acc += t - last; last = t; if (acc > 500) { hud.textContent = (1000 / (acc / n)).toFixed(0) + ' fps · draw ' + (window.InvChart ? avg(InvChart.perf.draws.slice(-30)).toFixed(2) : '–') + ' ms'; n = 0; acc = 0; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  window.Lab = { dir, DIRS, theme: () => Object.assign({}, THEMES[dir], q.get('t') ? JSON.parse(q.get('t')) : {}), pal: i => PAL[dir][i % 6], dash: i => DASH[dir][i % 6] || null, load, DAY, dms, esc, fd, MON, TYPE, cname, ohlc, narrow: () => innerWidth < 760,
    tag: () => `<span class="dir-tag"><b>${dir.toUpperCase()}</b>${DIRS[dir].split(' · ')[1]}</span>` };
})();
