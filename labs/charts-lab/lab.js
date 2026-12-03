/* Charts lab shell: direction switch (A/B/C), header, data loading with cache, palettes. Prototype only. */
(function () {
  const q = new URLSearchParams(location.search);
  const dir = ['a', 'b', 'c'].includes(q.get('d')) ? q.get('d') : 'a';
  document.documentElement.dataset.dir = dir;
  const DIRS = { a: 'A · Precision', b: 'B · Density', c: 'C · Fluid' };
  const THEMES = {
    a: { bg: '#0a0a0b', grid: 'rgba(255,255,255,.05)', gridX: 'rgba(255,255,255,.03)', lw: 1.3, fs: 11, lane: 2, laneH: 16, marker: 'dot', markerR: 3, area: false, chip: '#26262b' },
    b: { bg: '#131417', grid: 'rgba(255,255,255,.075)', gridX: 'rgba(255,255,255,.04)', lw: 1.15, fs: 10.5, lane: 1, laneH: 14, marker: 'diamond', markerR: 3, area: false, gridGap: 34, chip: '#2a2b30', guide: 'rgba(255,255,255,.12)' },
    c: { bg: '#0d0d0f', grid: 'rgba(255,255,255,.045)', gridX: 'rgba(255,255,255,0)', lw: 2, fs: 12, lane: 2, laneH: 22, marker: 'dot', markerR: 4, area: true, areaA: .2, gridGap: 64, crossH: false, chip: 'rgba(255,255,255,.14)', pill: true, pillBg: 'rgba(255,255,255,.07)', histGrad: true, histRound: true }
  };
  // black, graphite and white first; orange is the selective accent. Extra hues only when several series must be told apart.
  const PAL = ['#F4F4F2', '#FF7A1A', '#8FA3BF', '#C9B38C', '#8E8E96', '#B39DDB'];
  const page = location.pathname.split('/').pop().replace('.html', '') || 'index';
  const link = (p, d) => `${p}.html?d=${d}`;
  const top = document.createElement('header'); top.className = 'lab-top';
  top.innerHTML = `<a class="wm" href="index.html?d=${dir}">Invested<i><span>i</span>ı</i>a</a><span class="proto">Prototype</span>
    <nav class="lab-nav">${[['explorer', 'Historical Explorer'], ['compare', 'Compare'], ['company', 'Company']].map(([p, l]) => `<a href="${link(p, dir)}" class="${p === page ? 'on' : ''}">${l}</a>`).join('')}</nav>
    <div class="dirsw" role="group" aria-label="Visual direction">${Object.entries(DIRS).map(([k, l]) => `<a href="${link(page, k)}${location.hash}" class="${k === dir ? 'on' : ''}">${l}</a>`).join('')}</div>`;
  document.body.prepend(top);
  // fix the wordmark: the i keeps its own glyph but the dot is the orange one
  top.querySelector('.wm').innerHTML = 'Invested<i style="font-style:normal;position:relative">ı<b style="position:absolute;left:50%;top:.13em;width:.19em;height:.19em;margin-left:-.095em;border-radius:50%;background:#FF7A1A"></b></i>a';
  const cache = new Map();
  const load = p => { if (!cache.has(p)) cache.set(p, fetch('data/' + p).then(r => { if (!r.ok) throw new Error(p + ' ' + r.status); return r.json(); })); return cache.get(p); };
  const DAY = 864e5, dms = d => d * DAY, iso = s => Date.parse(s.length === 7 ? s + '-01' : s.length === 4 ? s + '-07-01' : s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fd = x => { const d = new Date(x); return d.getUTCDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const TYPE = { 'other': 'Other', 'macro-data': 'Macro data', 'regulation': 'Regulation', 'capital': 'Capital & funding', 'earnings': 'Earnings', 'geopolitics': 'Geopolitics', 'trade': 'Trade', 'commodity-prices': 'Commodity prices', 'rates': 'Rates', 'm&a': 'M&A', 'energy-supply': 'Energy supply', 'guidance': 'Guidance', 'product-launch': 'Product launch' };
  // performance HUD (?fps=1) and a frame log the Playwright measurement reads
  const hud = document.createElement('div'); hud.className = 'perf-hud' + (q.get('fps') ? ' on' : ''); document.body.append(hud);
  if (q.get('fps')) { let last = performance.now(), n = 0, acc = 0; const tick = t => { n++; acc += t - last; last = t; if (acc > 500) { hud.textContent = (1000 / (acc / n)).toFixed(0) + ' fps · draw ' + (window.InvChart ? avg(InvChart.perf.draws.slice(-30)).toFixed(2) : '–') + ' ms'; n = 0; acc = 0; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  window.Lab = { dir, DIRS, theme: () => Object.assign({}, THEMES[dir], q.get('t') ? JSON.parse(q.get('t')) : {}), /* ?t={...} overrides theme options (benchmark experiments) */ PAL, load, DAY, dms, iso, esc, fd, TYPE, narrow: () => innerWidth < 760,
    tag: () => `<span class="dir-tag"><b>${dir.toUpperCase()}</b>${DIRS[dir].split(' · ')[1]}</span>` };
})();
