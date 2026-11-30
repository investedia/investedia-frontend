// Historical research (owner choice 30 Nov 2026: chart layout A · toolbar A · event details B).
// Views: #explore · #event/<id> · #compare. State lives in the URL so back/forward and shared links keep context.
// Prices: stored Yahoo Finance closes (internal use only until licensed data). Weekly closes are stamped at the
// week's last trading day; daily closes are used only where they exist — never derived from weekly.
(function init() {
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init, { once: true }); return; }
  const root = document.getElementById('rs'); if (!root || !window.IChart) return;
  const DAY = 864e5, $ = s => root.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fd = x => new Date(typeof x === 'number' ? x : Date.parse(x)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fm = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1, 15)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const pct = v => v == null ? 'n/a' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
  const mv = v => v == null ? '<span class="na">n/a</span>' : Math.abs(v) < .05 ? '<span class="na">↔ 0.0%</span>' : `<span class="${v >= 0 ? 'up' : 'dn'}">${v > 0 ? '↑' : '↓'} ${Math.abs(v).toFixed(1)}%</span>`;
  const I = {
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>', plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>', minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
    reset: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>', fs: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    sel: '<svg viewBox="0 0 24 24"><path d="M5 4v16M19 4v16"/><path d="M9 12h6"/></svg>', chev: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
    info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>', cmp: '<svg viewBox="0 0 24 24"><path d="M4 18 9 9l4 5 7-9"/></svg>',
    co: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9z"/></svg>', learn: '<svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M7 9v5c3 2 7 2 10 0V9"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>', search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>', arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
  };
  const TYPE = { trade: 'Trade & tariffs', rates: 'Rates & central banks', geopolitics: 'Geopolitics', 'product-launch': 'Technology', 'commodity-prices': 'Market stress', capital: 'Banking & capital' };
  const LESSON = { 'trade-tariffs': 'Trade & tariffs', 'how-news-moves-markets': 'How news moves markets', 'central-banks-rates': 'Central banks & rates', 'inflation-macro': 'Inflation & macro data', 'geopolitics-sanctions': 'Geopolitics & sanctions', 'commodity-shocks': 'Commodity shocks', 'business-models-moats': 'Business models & moats', 'great-crashes': 'Great crashes', 'yield-curve-credit': 'Yield curve & credit', 'energy-opec': 'Energy & OPEC', currencies: 'Currencies', 'volatility-options': 'Volatility & options basics', 'valuation-basics': 'Valuation basics', 'bubbles-manias': 'Bubbles & manias' };
  const MARKETS = { SPX: 'S&P 500', NDX: 'Nasdaq 100', BRENT: 'Brent crude', GLD: 'Gold (GLD)', DXY: 'US dollar index', BTC: 'Bitcoin' };
  const COMPANIES = { NVDA: 'Nvidia', AAPL: 'Apple', MSFT: 'Microsoft', JPM: 'JPMorgan', BAC: 'Bank of America', TSM: 'TSMC', XOM: 'ExxonMobil', AVGO: 'Broadcom' };
  const NAME = { ...MARKETS, ...COMPANIES };
  const PAL = [{ c: '#FF7A1A', w: 2 }, { c: '#EDEDEF', w: 1.4 }, { c: '#9A9AA2', w: 1.4 }, { c: '#9A9AA2', w: 1.4, d: [5, 4] }, { c: '#5E5E66', w: 1.4 }];
  let IDX, EV, byId = {}, chart = null;
  const TERM = new Map(), PX = new Map();

  // ---------- data ----------
  const json = u => fetch(u).then(r => { if (!r.ok) throw Error(u); return r.json(); });
  const term = f => TERM.get(f) || (TERM.set(f, json('assets/research/terms/' + f + '.json')), TERM.get(f));
  const utcDay = ts => { const d = new Date(ts * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  const friday = ms => { const d = new Date(ms), wd = (d.getUTCDay() + 6) % 7; return ms + (4 - wd) * DAY; };
  function prices(sym) {
    if (!PX.has(sym)) PX.set(sym, json('assets/hist/' + encodeURIComponent(sym) + '.json').then(d => ({
      w: (d.weekly || []).filter(x => x[4] != null).map(x => [friday(utcDay(x[0])), x[4]]),
      d: (d.daily || []).filter(x => x[4] != null).map(x => [utcDay(x[0]), x[4]]), src: d.src || 'stored prices'
    })).catch(() => null));
    return PX.get(sym);
  }
  async function series(syms) {
    const got = await Promise.all(syms.map(prices));
    return syms.map((s, i) => got[i] && {
      id: s, name: NAME[s] || s, color: PAL[i].c, width: PAL[i].w, dash: PAL[i].d || [], area: i ? null : 'rgba(255,122,26,.10)',
      res: [{ step: '1D', label: 'Daily closes', pts: got[i].d, maxSpan: 420 * DAY }, { step: '1W', label: 'Weekly closes', pts: got[i].w }]
    }).filter(Boolean);
  }

  // ---------- routing ----------
  function parse() { const h = location.hash.slice(1) || 'explore', [path, q] = h.split('?'), [view, arg] = path.split('/'); return { view, arg, q: Object.fromEntries(new URLSearchParams(q || '')) }; }
  function href(view, arg, extra) { const s = parse(), q = new URLSearchParams(); const ctx = { term: s.q.term, from: s.q.from, to: s.q.to, ev: s.view === 'event' ? s.arg : s.q.ev, ...(extra || {}) }; for (const k in ctx) if (ctx[k]) q.set(k, ctx[k]); return '#' + view + (arg ? '/' + arg : '') + (q.toString() ? '?' + q : ''); }
  function path(s) {
    const t = s.q.term || 'Tariffs', parts = [`<a href="#explore?${new URLSearchParams({ term: t, ...(s.q.from ? { from: s.q.from, to: s.q.to } : {}) })}">Research · ${esc(t)}</a>`];
    const ev = s.view === 'event' ? s.arg : s.q.ev; if (ev && byId[ev]) parts.push(s.view === 'event' ? `<b>${esc(byId[ev].title)}</b>` : `<a href="${href('event', ev)}">${esc(byId[ev].title)}</a>`);
    if (s.view === 'compare') parts.push('<b>Compare events</b>');
    return `<nav class="path" aria-label="Research path">${parts.join(I.chev)}</nav>`;
  }

  // ---------- shared UI ----------
  function seg(id, items, on) { return `<div class="seg" id="${id}" role="group"><span class="thumb"></span>${items.map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${k === on}" class="${k === on ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
  function segInit(el, cb) {
    if (!el) return; const th = el.querySelector('.thumb');
    const move = () => { const b = el.querySelector('button.on'); if (!b) { th.style.width = 0; return; } th.style.width = b.offsetWidth + 'px'; th.style.transform = `translateX(${b.offsetLeft - 2}px)`; };
    requestAnimationFrame(move); addEventListener('resize', move);
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; el.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); move(); cb && cb(b.dataset.k); };
  }
  const zoomBar = () => `<button type="button" class="icb" data-z="sel" title="Select a period (Shift + drag)" aria-label="Select a period">${I.sel}</button><button type="button" class="icb" data-z="out" title="Zoom out (−)" aria-label="Zoom out">${I.minus}</button><button type="button" class="icb" data-z="in" title="Zoom in (+)" aria-label="Zoom in">${I.plus}</button><button type="button" class="icb" data-z="reset" title="Reset (0)" aria-label="Reset zoom">${I.reset}</button><button type="button" class="icb" data-z="fs" title="Fullscreen (F)" aria-label="Fullscreen">${I.fs}</button>`;
  function wireZoom() { root.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { const z = b.dataset.z; if (!chart) return; if (z === 'in') chart.zoom(.6); if (z === 'out') chart.zoom(1 / .6); if (z === 'reset') chart.reset(); if (z === 'fs') chart.fullscreen(); if (z === 'sel') chart.setMode(chart.mode === 'select' ? 'pan' : 'select'); }); }
  const datesPill = () => `<div class="dates" aria-live="polite"><span id="d0">…</span><i>→</i><span id="d1">…</span></div>`;
  const setDates = (a, b) => { const x = $('#d0'), y = $('#d1'); if (x) { x.textContent = fd(a); y.textContent = fd(b); } };
  function menu(anchor, groups, isOn, onPick, placeholder) {
    closeMenu(); const m = document.createElement('div'); m.className = 'menu'; m.id = 'rs-menu'; m.setAttribute('role', 'listbox');
    m.innerHTML = `<input placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">` + groups.map(([g, items]) => `<div class="gh">${esc(g)}</div>` + items.map(([k, l, sub]) => `<div class="mi" role="option" tabindex="-1" data-k="${esc(k)}"><span class="ck ${isOn(k) ? 'on' : ''}"></span>${esc(l)}<small>${esc(sub || '')}</small></div>`).join('')).join('');
    root.appendChild(m); const r = anchor.getBoundingClientRect(); m.style.position = 'fixed'; m.style.left = Math.max(8, Math.min(innerWidth - 300, r.left)) + 'px'; m.style.top = Math.min(innerHeight - 340, r.bottom + 6) + 'px';
    const inp = m.querySelector('input'); inp.focus({ preventScroll: true });
    inp.oninput = () => { const v = inp.value.toLowerCase(); m.querySelectorAll('.mi').forEach(x => x.style.display = x.textContent.toLowerCase().includes(v) ? '' : 'none'); };
    inp.onkeydown = e => { const vis = [...m.querySelectorAll('.mi')].filter(x => x.style.display !== 'none'); let i = vis.findIndex(x => x.classList.contains('hl')); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); vis.forEach(x => x.classList.remove('hl')); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + vis.length) % vis.length; vis[i] && vis[i].classList.add('hl'); } if (e.key === 'Enter' && vis[Math.max(0, i)]) vis[Math.max(0, i)].click(); if (e.key === 'Escape') closeMenu(); };
    m.onclick = e => { const it = e.target.closest('.mi'); if (!it) return; onPick(it.dataset.k); it.querySelector('.ck').classList.toggle('on', isOn(it.dataset.k)); };
    setTimeout(() => document.addEventListener('pointerdown', outside), 0);
  }
  function outside(e) { if (!e.target.closest('#rs-menu,[data-menu]')) closeMenu(); }
  function closeMenu() { const m = document.getElementById('rs-menu'); if (m) m.remove(); document.removeEventListener('pointerdown', outside); }
  const skeleton = h => `<div class="ic"><div class="ic-plot" style="--ch:${h}px"><div class="ic-skel"></div></div></div>`;
  const obs = t => `<div class="obs">${I.info}<span>${t}</span></div>`;
  const dep = t => `<div class="dep"><b>Depends on Codex:</b> ${t}</div>`;
  const reac = (e, s, w) => { const r = e.reaction.find(r => r.s === s); const p = r && r.pts.find(p => p[0] === w); return p ? p[2] : null; };
  const H = () => innerWidth < 760 ? 330 : 440;
  const eventsFor = () => EV.map(e => ({ x: Date.parse(e.date), id: e.id, label: e.title }));

  // ---------- event details (option B: expandable section under the chart) ----------
  function details(e, current) {
    const s = e.reaction.find(r => r.s === 'SPX'), cmp = EV.filter(x => x.id !== e.id && (x.type === e.type || (e.family && x.family === e.family)));
    const rows = e.reaction.filter(r => ['SPX', 'NDX', 'BRENT', 'GLD'].includes(r.s) || r.company);
    return `<div class="evd"><div class="evd-a"><div class="rs-k"><span class="dot"></span>${esc(TYPE[e.type] || e.type)} · ${fd(e.date)}</div>
      <h3>${esc(e.title)}</h3><p>${esc(e.desc)}</p>
      <div class="kv"><div><small>Measured from</small>Close ${fd(s.base)}</div><div><small>Event week ends</small>${fd(s.event_week)}</div><div><small>Coverage</small>${e.n_articles} articles · ${e.per1k} per 1,000</div><div><small>Daily check</small>${s.daily ? pct(s.daily.ret) + ' on ' + fd(s.daily.day) : 'Not available'}</div></div>
      ${e.n_articles < 30 ? `<p class="warn">⚠ Small sample: ${e.n_articles} matching archive articles.</p>` : ''}
      <div class="links">${current ? '' : `<a href="${href('event', e.id)}">${I.arrow}Open this event<small>Full view</small></a>`}<a href="${href('compare', null, { ids: [e.id, ...cmp.slice(0, 2).map(c => c.id)].join(','), ev: e.id })}">${I.cmp}Compare with similar events<small>${cmp.length}</small></a>
      ${e.companies.length ? `<a href="${e.companies.includes('NVDA') ? 'company?slug=nvidia' : '#'}">${I.co}${esc(e.companies.map(c => NAME[c] || c).join(', '))}<small>Companies</small></a>` : ''}
      <a href="education">${I.learn}${e.lessons.map(l => esc(LESSON[l.split('/')[0]] || l)).join(' · ')}<small>Learn</small></a>
      <a href="globe?from=${e.window[0]}&to=${e.window[1]}">${I.globe}See the ${e.n_articles} articles on the globe<small>${e.n_countries} countries</small></a></div></div>
      <div class="evd-b"><table class="rt"><thead><tr><th scope="col">Asset</th><th scope="col">Event week</th><th scope="col">+1 wk</th><th scope="col">+4 wks</th><th scope="col">+8 wks</th><th scope="col">vs typical</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.n)}</td>${[0, 1, 4, 8].map(w => `<td>${mv((r.pts.find(p => p[0] === w) || [])[2])}</td>`).join('')}<td>${Math.abs(r.z)}×</td></tr>`).join('')}</tbody></table>
      ${obs('<b>Observed, not proven.</b> These are price changes in the weeks around the event. Other news moved markets in the same weeks, so this does not show the event caused the move. “Typical” = one standard deviation of that asset’s weekly moves since Nov 2021.')}</div></div>`;
  }
  function openDetails(e, current) {
    const box = $('#evbelow'); if (!box) return; const inner = box.firstElementChild;
    const show = () => { inner.innerHTML = details(e, current); box.classList.add('open'); box.setAttribute('aria-hidden', 'false'); };
    if (box.classList.contains('open')) { inner.style.opacity = 0; setTimeout(() => { show(); inner.style.opacity = 1; }, 120); } else show();
  }
  const below = () => `<div class="expand" id="evbelow" aria-hidden="true" aria-live="polite"><div></div></div>`;

  // ---------- EXPLORE ----------
  async function explore(s) {
    const M = IDX.months, t = IDX.terms.find(t => t.k === (s.q.term || 'Tariffs')) || IDX.terms[0], mode = s.q.m || 'share';
    const a0 = Math.max(0, M.indexOf(s.q.from || M[M.length - 60])), b0 = M.indexOf(s.q.to || M[M.length - 1]) < 0 ? M.length - 1 : M.indexOf(s.q.to || M[M.length - 1]);
    const ms = M.map(m => Date.UTC(+m.slice(0, 4), +m.slice(5) - 1, 15));
    root.innerHTML = `${path(s)}<div class="rs-k"><span class="dot"></span>Historical research</div><h1>How has the world covered “${esc(t.k)}”?</h1>
      <p class="lede">Search a topic, company or country. Pick a period, then open any marked event to see how markets moved around it.</p>
      <div class="strip"><div><b>${t.n.toLocaleString('en-US')}</b><span>headlines mention “${esc(t.k)}”</span></div><div><b>${IDX.total.toLocaleString('en-US')}</b><span>archive articles, ${fm(M[0])} – ${fm(M[M.length - 1])}</span></div><div><b>${EV.length}</b><span>verified events (sample)</span></div></div>
      <div class="bar tb"><button type="button" class="srch" data-menu id="q">${I.search}<span>${esc(t.k)}</span><small>${esc(t.kind)}</small></button><span class="sp"></span>
        ${seg('rg', [['12', '1Y'], ['36', '3Y'], ['60', '5Y'], ['all', 'All']], s.q.from ? '' : '60')}${datesPill()}${seg('md', [['share', 'Share'], ['raw', 'Count']], mode)}<span class="vsep"></span>${zoomBar()}</div>
      <div id="chart">${skeleton(H())}</div>
      <div class="lg"><span><i style="background:#2e2e34;height:8px"></i>All archive articles (left)</span><span><i style="background:#FF7A1A"></i>${mode === 'share' ? `“${esc(t.k)}” per 1,000 articles (right)` : `Headlines mentioning “${esc(t.k)}” (right)`}</span><span><i style="background:rgba(216,180,74,.5);height:8px"></i>Sparse month (&lt;300 articles)</span><span class="note">Coverage shows how much was written, not how important it was.</span></div>
      ${below()}
      <section class="sec two"><div><h2 id="mh">Headlines</h2><div id="ml"><p class="note">Tap a month on the chart.</p></div></div>
      <div><h2>Events in this period</h2><div id="evl" class="evl"></div></div></section>
      <div class="sec">${dep('the full verified event catalogue (today 12 hand-checked sample events), article-to-event links instead of keyword matching, significance scores for grouping.')}</div>`;
    const T = await term(t.f), tot = IDX.tot;
    const share = i => T.s[i] / Math.max(1, tot[i]) * 1000;
    const mk = () => [{ id: 'all', name: 'All archive articles', kind: 'bar', axis: 'left', color: '#26262b', sparse: p => p[1] < 300, res: [{ step: '1M', label: 'Monthly', pts: ms.map((x, i) => [x, tot[i]]) }] },
      { id: 't', name: mode === 'share' ? 'Per 1,000 articles' : 'Headlines', color: '#FF7A1A', width: 1.8, res: [{ step: '1M', label: mode === 'share' ? 'Monthly · share of archive' : 'Monthly · headline count', pts: ms.map((x, i) => [x, mode === 'share' ? share(i) : T.s[i]]) }] }];
    const box = $('#chart'); box.innerHTML = ''; box.style.setProperty('--ch', H() + 'px');
    chart = IChart(box, {
      label: `Coverage of ${t.k} by month`, series: mk(), events: eventsFor(), x0: ms[a0] - 15 * DAY, x1: ms[b0] + 15 * DAY, home: [ms[a0] - 15 * DAY, ms[b0] + 15 * DAY], minSpan: 120 * DAY, zeroRight: true,
      yFormat: v => mode === 'share' ? v.toFixed(v < 10 ? 1 : 0) : Math.round(v).toLocaleString('en-US'), endFormat: v => mode === 'share' ? v.toFixed(1) : Math.round(v), tipFormat: (v, r) => mode === 'share' ? v.toFixed(1) + ' per 1,000' : Math.round(v) + ' headlines',
      padR: innerWidth < 760 ? 46 : 58, onView: (a, b) => { setDates(a, b); list(a, b); }, onEvent: e => openDetails(byId[e.id], false), onRange: (a, b) => month(nearest(a + (b - a) / 2)),
      onMode: m => root.querySelector('[data-z="sel"]').classList.toggle('on', m === 'select'), selectOnce: true
    });
    const nearest = x => { let bi = 0; ms.forEach((m, i) => { if (Math.abs(m - x) < Math.abs(ms[bi] - x)) bi = i; }); return bi; };
    box.querySelector('.ic-plot').addEventListener('click', e => { if (e.target.closest('button')) return; const r = box.querySelector('.ic-plot').getBoundingClientRect(), [a, b] = chart.view; month(nearest(a + (e.clientX - r.left - 12) / (r.width - 70) * (b - a))); });
    function month(i) {
      const hs = T.h[i] || [], n = T.s[i];
      $('#mh').innerHTML = `${fm(M[i])} · “${esc(t.k)}” <span class="note">${n} of ${tot[i].toLocaleString('en-US')} articles${tot[i] < 300 ? ' · sparse month' : ''}</span>`;
      $('#ml').innerHTML = (tot[i] < 300 ? '<p class="warn">⚠ Sparse coverage this month: treat shares with caution.</p>' : '') + (hs.length ? hs.map(h => `<a class="it" href="story?id=${encodeURIComponent(h.id)}"><small><em>${esc(h.c)}</em> · ${esc(h.n || '')} · ${fd(h.d)}</small><b>${esc(h.h)}</b><small class="src">${esc(h.s)}</small></a>`).join('') : '<p class="note">No headlines for this term in this month.</p>') + (n > hs.length ? `<p class="note">Showing ${hs.length} of ${n}, oldest first.</p>` : '');
    }
    function list(a, b) {
      const evs = EV.filter(e => { const x = Date.parse(e.date); return x >= a && x <= b; }), g = {};
      evs.forEach(e => (g[e.type] = g[e.type] || []).push(e));
      $('#evl').innerHTML = evs.length ? Object.entries(g).map(([k, l]) => `<div class="grp">${esc(TYPE[k] || k)}</div>` + l.map(e => `<a href="${href('event', e.id, { term: t.k })}"><b>${esc(e.title)}</b><span>${fd(e.date)} · S&amp;P week ${mv(reac(e, 'SPX', 0))} · ${e.n_articles} articles</span></a>`).join('')).join('') : '<p class="note">No verified events in this period yet.</p>';
    }
    let pk = 0; T.s.forEach((v, i) => { if (share(i) > share(pk)) pk = i; }); month(pk);
    segInit($('#rg'), k => { const n = k === 'all' ? M.length : +k; chart.setView(ms[Math.max(0, M.length - n)] - 15 * DAY, ms[M.length - 1] + 15 * DAY); });
    segInit($('#md'), k => location.hash = href('explore', null, { term: t.k, m: k, ev: '' }));
    $('#q').onclick = () => menu($('#q'), [['Themes', IDX.terms.filter(x => x.kind === 'theme').map(x => [x.k, x.k, x.n.toLocaleString('en-US')])], ['Companies', IDX.terms.filter(x => x.kind === 'company').map(x => [x.k, x.k, x.n.toLocaleString('en-US')])], ['Countries', IDX.terms.filter(x => x.kind === 'country').map(x => [x.k, x.k, x.n.toLocaleString('en-US')])], ['Events', EV.map(e => ['ev:' + e.id, e.title, e.date.slice(0, 4)])]],
      k => k === t.k, k => { closeMenu(); location.hash = k.startsWith('ev:') ? href('event', k.slice(3), { term: t.k }) : href('explore', null, { term: k, ev: '' }); }, 'Search topics, companies, countries, events');
    wireZoom();
  }

  // ---------- EVENT ----------
  let picked = {};
  async function event(s) {
    const e = byId[s.arg] || byId['liberation-day-2025'], sp = e.reaction.find(r => r.s === 'SPX'), base = Date.parse(sp.base);
    const sel = picked[e.id] || (picked[e.id] = ['SPX', 'NDX', 'BRENT', ...e.companies.filter(c => NAME[c])].slice(0, 4));
    root.innerHTML = `${path(s)}<div class="rs-k"><span class="dot"></span>Market reaction · ${esc(TYPE[e.type] || e.type)} · ${fd(e.date)}</div><h1>${esc(e.title)}</h1><p class="lede">${esc(e.desc)}</p>
      <div class="strip"><div><b class="${reac(e, 'SPX', 0) >= 0 ? 'up' : 'dn'}">${pct(reac(e, 'SPX', 0))}</b><span>S&amp;P 500, event week</span></div><div><b>${Math.abs(sp.z)}×</b><span>a typical week’s move</span></div><div><b class="${reac(e, 'SPX', 4) >= 0 ? 'up' : 'dn'}">${pct(reac(e, 'SPX', 4))}</b><span>4 weeks later</span></div><div><b>${e.n_articles}</b><span>articles · ${e.per1k} per 1,000</span></div><div><b>${e.n_countries}</b><span>countries covering it</span></div></div>
      <div class="bar tb"><div class="toks" id="toks"></div><span class="sp"></span>${seg('rg', [['win', 'Event window'], ['6m', '6M'], ['1y', '1Y'], ['all', 'All']], 'win')}${datesPill()}<span class="vsep"></span>${zoomBar()}</div>
      <div id="chart">${skeleton(H())}</div>
      <div class="lg" id="lg"></div>
      ${below()}
      <div class="sec">${dep('verified event record and date, article-to-event links, daily prices before Oct 2025 (the chart switches to daily closes only where they exist), a volatility baseline per asset and period.')}</div>`;
    const toks = () => { $('#toks').innerHTML = sel.map((k, i) => `<span class="tok"><i style="background:${PAL[i].c}"></i>${esc(NAME[k] || k)}${i ? `<button type="button" data-rm="${k}" aria-label="Remove ${esc(NAME[k] || k)}">${I.x}</button>` : ''}</span>`).join('') + (sel.length < 5 ? `<button type="button" class="addb" data-menu id="add">${I.plus} Add</button>` : ''); $('#lg').innerHTML = sel.map((k, i) => `<span><i style="background:${PAL[i].c}"></i>${esc(NAME[k] || k)}</span>`).join('') + `<span class="note">% change vs close ${fd(base)} · weekly closes, daily where stored</span>`; const ad = $('#add'); if (ad) ad.onclick = () => menu(ad, [['Markets', Object.entries(MARKETS).map(([k, l]) => [k, l, k])], ['Companies', Object.entries(COMPANIES).map(([k, l]) => [k, l, k])]], k => sel.includes(k), toggle, 'Search markets and companies'); };
    const toggle = async k => { if (sel.includes(k)) { if (sel[0] !== k) sel.splice(sel.indexOf(k), 1); } else if (sel.length < 5) sel.push(k); toks(); chart.setLoading(true); chart.setSeries(await series(sel)); chart.setLoading(false); };
    $('#toks').onclick = ev => { const b = ev.target.closest('[data-rm]'); if (b) toggle(b.dataset.rm); };
    toks();
    const box = $('#chart'), ser = await series(sel); box.innerHTML = ''; box.style.setProperty('--ch', H() + 'px');
    const home = [base - 31 * DAY, base + 66 * DAY];
    chart = IChart(box, {
      label: `Price change around ${e.title}`, series: ser, rebase: true, rebaseAt: base, events: eventsFor(), x0: home[0], x1: home[1], home,
      bands: [{ x0: Date.parse(sp.event_week) - 4.5 * DAY, x1: Date.parse(sp.event_week) + 1.5 * DAY, label: innerWidth < 760 ? '' : 'Event week' }],
      yFormat: (v, st) => (v > 0 ? '+' : '') + v.toFixed(st < 1 ? 1 : 0) + '%', endFormat: pct, tipFormat: v => `<span class="${v >= 0 ? 'up' : 'dn'}">${pct(v)}</span>`,
      padR: innerWidth < 760 ? 54 : 64, padRm: 54, onView: setDates, onEvent: x => openDetails(byId[x.id], x.id === e.id), onMode: m => root.querySelector('[data-z="sel"]').classList.toggle('on', m === 'select'), selectOnce: true
    });
    const c = Date.parse(e.date);
    segInit($('#rg'), k => { const m = { win: home, '6m': [c - 91 * DAY, c + 91 * DAY], '1y': [c - 182 * DAY, c + 183 * DAY], '3y': [c - 548 * DAY, c + 548 * DAY], all: chart.extent }[k]; chart.setView(m[0], m[1]); });
    wireZoom(); openDetails(e, true); setTimeout(() => chart.select(e.id), 0);
  }

  // ---------- COMPARE ----------
  async function compare(s) {
    let ids = (s.q.ids || 'liberation-day-2025,china-100-tariff-2025').split(',').filter(i => byId[i]).slice(0, 4); const asset = MARKETS[s.q.a] ? s.q.a : 'SPX', es = ids.map(i => byId[i]);
    const go = o => location.hash = href('compare', null, { ids: ids.join(','), a: asset, ...o });
    root.innerHTML = `${path(s)}<div class="rs-k"><span class="dot"></span>Research tool</div><h1>Compare events</h1><p class="lede">Up to four events, measured the same way: weekly closes, change from the close before the event week, 4 weeks before to 8 weeks after.</p>
      <div class="bar tb"><div class="toks">${es.map((e, i) => `<span class="tok"><i style="background:${PAL[i].c}"></i>${esc(e.title)} <span class="note">${e.date.slice(0, 7)}</span>${es.length > 1 ? `<button type="button" data-rm="${e.id}" aria-label="Remove ${esc(e.title)}">${I.x}</button>` : ''}</span>`).join('')}${ids.length < 4 ? `<button type="button" class="addb" data-menu id="add">${I.plus} Add event</button>` : ''}</div><span class="sp"></span>${seg('as', Object.keys(MARKETS).map(k => [k, k]), asset)}<span class="vsep"></span>${zoomBar()}</div>
      <div id="chart">${skeleton(H() - 40)}</div><div class="lg">${es.map((e, i) => `<span><i style="background:${PAL[i].c}${PAL[i].d ? ';background:repeating-linear-gradient(90deg,' + PAL[i].c + ' 0 5px,transparent 5px 9px)' : ''}"></i>${esc(e.title)}</span>`).join('')}</div>
      <div class="scroll"><table class="rt cmp"><thead><tr><th scope="col">Event</th><th scope="col">Measured from</th><th scope="col">Event wk</th><th scope="col">+4 wks</th><th scope="col">+8 wks</th><th scope="col">vs typical</th><th scope="col">Articles</th><th scope="col">Per 1,000</th></tr></thead><tbody>${es.map((e, i) => { const r = e.reaction.find(r => r.s === asset); return `<tr><td><i style="background:${PAL[i].c}"></i><a href="${href('event', e.id)}">${esc(e.title)}</a></td><td>${fd(r.base)}</td><td>${mv(reac(e, asset, 0))}</td><td>${mv(reac(e, asset, 4))}</td><td>${mv(reac(e, asset, 8))}</td><td>${Math.abs(r.z)}×</td><td>${e.n_articles}${e.n_articles < 30 ? ' <span class="warn">⚠</span>' : ''}</td><td>${e.per1k}</td></tr>`; }).join('')}</tbody></table></div>
      ${obs(`<b>Describes, does not prove.</b> With ${ids.length} event${ids.length > 1 ? 's' : ''}, differences may be chance; events close together overlap. ⚠ = fewer than 30 archive articles.`)}
      <div class="sec">${dep('automatic matching of comparable events (family, size, market regime), a significance test against normal volatility, and events before Nov 2021 (needs older weekly prices).')}</div>`;
    root.querySelector('.toks').onclick = ev => { const b = ev.target.closest('[data-rm]'); if (b) { ids = ids.filter(i => i !== b.dataset.rm); go({ ids: ids.join(',') }); } };
    const ad = $('#add'); if (ad) ad.onclick = () => menu(ad, Object.entries(EV.reduce((g, e) => ((g[TYPE[e.type] || e.type] = g[TYPE[e.type] || e.type] || []).push([e.id, e.title, e.date.slice(0, 7)]), g), {})), k => ids.includes(k), k => { if (!ids.includes(k) && ids.length < 4) { closeMenu(); go({ ids: [...ids, k].join(',') }); } }, 'Search events');
    segInit($('#as'), k => go({ a: k }));
    const box = $('#chart'); box.innerHTML = ''; box.style.setProperty('--ch', (H() - 40) + 'px');
    chart = IChart(box, {
      label: 'Event comparison', xType: 'offset', minSpan: 3, overview: false, xFormat: v => v === 0 ? 'Event' : (v > 0 ? '+' : '') + v + 'w',
      series: es.map((e, i) => ({ id: e.id, name: e.title.replace(/[“”"]/g, ''), color: PAL[i].c, width: PAL[i].w + (i ? 0 : .4), dash: PAL[i].d || [], res: [{ step: '1W', label: 'Weekly closes · % vs week before the event', pts: e.reaction.find(r => r.s === asset).pts.map(p => [p[0], p[2]]) }] })),
      bands: [{ x0: -.5, x1: .5, label: 'Event week' }], yFormat: v => (v > 0 ? '+' : '') + v.toFixed(0) + '%', endFormat: pct, tipFormat: v => `<span class="${v >= 0 ? 'up' : 'dn'}">${pct(v)}</span>`, padR: 64, padRm: 56,
      onMode: m => root.querySelector('[data-z="sel"]').classList.toggle('on', m === 'select'), selectOnce: true
    });
    wireZoom();
  }

  // ---------- router ----------
  async function route() { closeMenu(); const s = parse(); try { await ({ explore, event, compare }[s.view] || explore)(s); } catch (err) { root.innerHTML = `<div class="empty"><h2>Research data is unavailable right now.</h2><p class="note">Please try again later.</p></div>`; console.error(err); } if (!route.first) scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); route.first = false; }
  root.innerHTML = `<div class="rs-k"><span class="dot"></span>Historical research</div><h1 class="sk-t">&nbsp;</h1>${skeleton(H())}`;
  Promise.all([json('assets/research/index.json'), json('assets/research/events.json')]).then(([i, e]) => { IDX = i; EV = e.events; EV.forEach(x => byId[x.id] = x); route.first = true; route(); addEventListener('hashchange', route); })
    .catch(() => { root.innerHTML = '<div class="empty"><h2>Research data is unavailable right now.</h2></div>'; });
})();
