// Historical research — owner choice 30 Nov 2026 (round 2): layout A Editorial · toolbar A compact · event details A right panel
// (section under the chart on phone, bottom sheet for other events) · assets C tokens + search/add.
// Views: #explore · #event/<id> · #compare. State lives in the URL so back/forward and shared links keep context.
// Public build: coverage + primary-source evidence only. Market prices and returns (unlicensed Yahoo Finance closes) and the
// unpublished historical drafts load only from assets/research/private/ (git-ignored, never deployed; tools/research/prepare_private.py).
// Prices: stored Yahoo Finance closes (internal use only until licensed data). Weekly closes are stamped at the week's
// last trading day; daily closes are used only where they exist — never derived from weekly.
(function init() {
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init, { once: true }); return; }
  const root = document.getElementById('rs'); if (!root || !window.IChart) return;
  const DAY = 864e5, $ = s => root.querySelector(s), PH = () => innerWidth < 760;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fd = x => new Date(typeof x === 'number' ? x : Date.parse(x)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const fm = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1, 15)).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const iso = x => new Date(x).toISOString().slice(0, 10);
  const pct = v => v == null ? 'n/a' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
  const mv = v => v == null ? '<span class="na">n/a</span>' : Math.abs(v) < .05 ? '<span class="na">↔ 0.0%</span>' : `<span class="${v >= 0 ? 'up' : 'dn'}">${v > 0 ? '↑' : '↓'} ${Math.abs(v).toFixed(1)}%</span>`;
  const I = {
    x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>', plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    reset: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>', fs: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    chev: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>', info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
    cmp: '<svg viewBox="0 0 24 24"><path d="M4 18 9 9l4 5 7-9"/></svg>', co: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6v6H9z"/></svg>',
    learn: '<svg viewBox="0 0 24 24"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M7 9v5c3 2 7 2 10 0V9"/></svg>', globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>', arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>', filter: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>'
  };
  const TYPE = { trade: 'Trade & tariffs', rates: 'Rates & central banks', geopolitics: 'Geopolitics', 'product-launch': 'Technology', 'commodity-prices': 'Market stress', capital: 'Banking & capital', infrastructure: 'Infrastructure & project finance', companies: 'Companies & listings', markets: 'Markets & currencies', policy: 'Policy & regulation', economy: 'Economy' };
  const SHORT = { 'ukraine-invasion-2022': 'Ukraine invasion', 'fed-first-hike-2022': 'Fed first hike', 'fed-75bp-2022': 'Fed +0.75', 'chatgpt-launch-2022': 'ChatGPT', 'svb-collapse-2023': 'SVB collapse', 'oct7-attack-2023': '7 Oct attack', 'yen-carry-unwind-2024': 'Yen carry unwind', 'fed-first-cut-2024': 'Fed first cut', 'us-election-2024': 'US election', 'deepseek-2025': 'DeepSeek R1', 'liberation-day-2025': 'Liberation Day', 'china-100-tariff-2025': 'China 100% threat' };
  const LESSON = { 'trade-tariffs': 'Trade & tariffs', 'how-news-moves-markets': 'How news moves markets', 'central-banks-rates': 'Central banks & rates', 'inflation-macro': 'Inflation & macro data', 'geopolitics-sanctions': 'Geopolitics & sanctions', 'commodity-shocks': 'Commodity shocks', 'business-models-moats': 'Business models & moats', 'great-crashes': 'Great crashes', 'yield-curve-credit': 'Yield curve & credit', 'energy-opec': 'Energy & OPEC', currencies: 'Currencies', 'volatility-options': 'Volatility & options basics', 'valuation-basics': 'Valuation basics', 'bubbles-manias': 'Bubbles & manias' };
  const MARKETS = { SPX: 'S&P 500', NDX: 'Nasdaq 100', BRENT: 'Brent crude', GLD: 'Gold (GLD)', DXY: 'US dollar index', BTC: 'Bitcoin' };
  const COMPANIES = { NVDA: 'Nvidia', AAPL: 'Apple', MSFT: 'Microsoft', JPM: 'JPMorgan', BAC: 'Bank of America', TSM: 'TSMC', XOM: 'ExxonMobil', AVGO: 'Broadcom' };
  const NAME = { ...MARKETS, ...COMPANIES };
  const PAL = [{ c: '#FF7A1A', w: 2, g: 'rgba(255,122,26,.35)' }, { c: '#F2F2F3', w: 1.4 }, { c: '#A1A1A8', w: 1.4 }, { c: '#A1A1A8', w: 1.4, d: [5, 4] }, { c: '#62626A', w: 1.4, d: [2, 3] }];
  const swatch = i => PAL[i].d ? `repeating-linear-gradient(90deg,${PAL[i].c} 0 4px,transparent 4px 7px)` : PAL[i].c;
  let IDX, EV, byId = {}, chart = null, filt = null, gen = 0, INTERNAL = false, opts = { drafts: true, readyOnly: true, country: '', withCo: false, q: '', family: '', sector: '' };
  { const u = new URLSearchParams(location.search); if (u.get('family')) opts.family = u.get('family'); if (u.get('sector')) opts.sector = u.get('sector'); if (u.get('co') === '1') opts.withCo = true; if (u.get('country')) opts.country = u.get('country').toUpperCase(); }
  const FAM = { earnings: 'Annual results', acquisition: 'Acquisitions and mergers', ipo: 'IPOs and listings', bankruptcy: 'Bankruptcies', restructuring: 'Restructurings', delisting: 'Delistings', spin_off: 'Spin-offs', buyback: 'Share buybacks', dividend: 'Dividend changes', expansion: 'International expansions' };
  const DRAFT_TXT = new Map(), CN = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { return null; } })();
  const cname = c => (CN && CN.of(c)) || c;
  // every filter in one place: categories, drafts on/off, country, company link, text
  const pass = e => (!filt || filt.has(e.type)) && (opts.drafts || !e.draft) && (!opts.readyOnly || !e.draft || e.ready) && (!opts.country || (e.countries || []).includes(opts.country)) && (!opts.withCo || (e.companyLinks || []).some(c => c.slug) || (e.companies || []).length > 0) && (!opts.family || e.family === opts.family) && (!opts.sector || e.sector === opts.sector) && (!opts.q || e.title.toLowerCase().includes(opts.q));
  const shown = () => EV.filter(pass);
  const live = g => g === gen; // newer navigation wins: stale async results are dropped
  const TERM = new Map(), PX = new Map();

  // ---------- data (unchanged contract) ----------
  const json = u => fetch(u).then(r => { if (!r.ok) throw Error(u); return r.json(); });
  const term = f => TERM.get(f) || (TERM.set(f, json('assets/research/terms/' + f + '.json')), TERM.get(f));
  const utcDay = ts => { const d = new Date(ts * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  const friday = ms => { const d = new Date(ms), wd = (d.getUTCDay() + 6) % 7; return ms + (4 - wd) * DAY; };
  function prices(sym) {
    if (!PX.has(sym)) PX.set(sym, json('assets/hist/' + encodeURIComponent(sym) + '.json').then(d => ({
      w: (d.weekly || []).filter(x => x[4] != null).map(x => [friday(utcDay(x[0])), x[4]]),
      d: (d.daily || []).filter(x => x[4] != null).map(x => [utcDay(x[0]), x[4]])
    })).catch(() => null));
    return PX.get(sym);
  }
  async function series(syms) {
    const got = await Promise.all(syms.map(prices));
    return syms.map((s, i) => got[i] && { id: s, name: NAME[s] || s, color: PAL[i].c, width: PAL[i].w, dash: PAL[i].d || [], glow: PAL[i].g || null, area: i ? null : 'rgba(255,122,26,.08)', res: [{ step: '1D', label: 'Daily closes', pts: got[i].d, maxSpan: 420 * DAY }, { step: '1W', label: 'Weekly closes', pts: got[i].w }] }).filter(Boolean);
  }
  // prototype significance until Codex supplies scores
  const sig = e => { const s = e.reaction.find(r => r.s === 'SPX'); return s ? Math.min(1, Math.max(Math.abs(s.z) / 4, e.per1k / 320)) : e.per1k ? Math.min(1, e.per1k / 320) : e.draft ? .1 : .3; };
  // drafts are marked on the chart only once filters narrow them to 300 or fewer; thousands of markers hide the data
  const DRAFT_MARKS = 300, onChart = () => { const l = shown(), n = l.filter(e => e.draft).length; return n > DRAFT_MARKS ? l.filter(e => !e.draft) : l; };
  const eventsFor = () => onChart().map(e => ({ x: Date.parse(e.date), id: e.id, label: e.title, short: SHORT[e.id] || e.title, cat: e.type, p: sig(e) }));
  const reac = (e, s, w) => { const r = e.reaction.find(r => r.s === s); const p = r && r.pts.find(p => p[0] === w); return p ? p[2] : null; };

  // ---------- routing (unchanged) ----------
  function parse() { const h = location.hash.slice(1) || 'explore', [path, q] = h.split('?'), [view, arg] = path.split('/'); return { view, arg, q: Object.fromEntries(new URLSearchParams(q || '')) }; }
  function href(view, arg, extra) { const s = parse(), q = new URLSearchParams(); const ctx = { term: s.q.term, from: s.q.from, to: s.q.to, ev: s.view === 'event' ? s.arg : s.q.ev, ...(extra || {}) }; for (const k in ctx) if (ctx[k]) q.set(k, ctx[k]); return '#' + view + (arg ? '/' + arg : '') + (q.toString() ? '?' + q : ''); }
  function path(s) {
    const t = s.q.term || 'Tariffs', parts = [s.view !== 'explore' && !s.q.term ? `<a href="#explore">Research</a>` : `<a href="#explore?${new URLSearchParams({ term: t, ...(s.q.from ? { from: s.q.from, to: s.q.to } : {}) })}">Research · ${esc(t)}</a>`];
    const ev = s.view === 'event' ? s.arg : s.q.ev; if (ev && byId[ev]) parts.push(s.view === 'event' ? `<b>${esc(byId[ev].title)}</b>` : `<a href="${href('event', ev)}">${esc(byId[ev].title)}</a>`);
    if (s.view === 'compare') parts.push('<b>Compare events</b>');
    return `<nav class="path" aria-label="Research path">${parts.join(I.chev)}</nav>`;
  }

  // ---------- shared components ----------
  function seg(id, items, on) { return `<div class="seg" id="${id}" role="group"><span class="thumb"></span>${items.map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${k === on}" class="${k === on ? 'on' : ''}">${l}</button>`).join('')}</div>`; }
  function segInit(el, cb) {
    if (!el) return; const th = el.querySelector('.thumb');
    const move = () => { const b = el.querySelector('button.on'); if (!b) { th.style.width = 0; return; } th.style.width = b.offsetWidth + 'px'; th.style.transform = `translateX(${b.offsetLeft - 2}px)`; };
    requestAnimationFrame(move); addEventListener('resize', move);
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; el.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); move(); cb && cb(b.dataset.k); };
  }
  const tools = () => `<button type="button" class="rs-dd" data-rspop="dates">${I.cal}<span id="d0">…</span><i class="t-sm">→</i><span id="d1">…</span></button><span class="vsep"></span><button type="button" class="rs-dd ghost" data-rspop="filter">${I.filter}Events <span class="ct" id="fct">${shown().length.toLocaleString('en-US')}</span></button>${seg('res', [['auto', 'Auto'], ['1W', 'Weekly'], ['1D', 'Daily']], 'auto')}<button type="button" class="icb" data-z="reset" title="Reset view (0)" aria-label="Reset view">${I.reset}</button><button type="button" class="icb" data-z="fs" title="Fullscreen (F)" aria-label="Fullscreen">${I.fs}</button>`;
  function wireTools() {
    root.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { if (!chart) return; ({ reset: () => chart.reset(), fs: () => chart.fullscreen() })[b.dataset.z](); });
    segInit($('#res'), k => chart && chart.setRes(k));
    root.querySelectorAll('[data-rspop]').forEach(b => b.onclick = () => ({ dates: datePop, filter: filterPop })[b.dataset.rspop]?.(b));
  }
  const setDates = (a, b) => { const x = $('#d0'), y = $('#d1'); if (x) { x.textContent = fd(a); y.textContent = fd(b); } };
  // popovers
  function closePop() { document.querySelectorAll('.pop').forEach(x => x.remove()); document.removeEventListener('pointerdown', outside); }
  function outside(e) { if (!e.target.closest('.pop,[data-rspop],[data-menu]')) closePop(); }
  function pop(btn, html, w) {
    closePop(); const p = document.createElement('div'); p.className = 'pop'; p.innerHTML = html; if (w) p.style.width = w + 'px'; document.body.appendChild(p);
    const r = btn.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left)) + 'px'; p.style.top = Math.min(innerHeight - p.offsetHeight - 8, r.bottom + 6) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', outside), 0); return p;
  }
  function datePop(btn) {
    const [a, b] = chart.view, p = pop(btn, `<h4>Custom range</h4><div class="row"><input type="date" id="pa" value="${iso(a)}" aria-label="From"><span class="t-sm">to</span><input type="date" id="pb" value="${iso(b)}" aria-label="To"></div><div class="row" style="margin-top:10px;justify-content:flex-end"><button type="button" class="btn ghost" id="pc">Cancel</button><button type="button" class="btn pri" id="pok">Apply</button></div>`);
    p.querySelector('#pc').onclick = closePop; p.querySelector('#pok').onclick = () => { const x = Date.parse(p.querySelector('#pa').value), y = Date.parse(p.querySelector('#pb').value); if (x < y) chart.setView(x, y); closePop(); };
  }
  function refilter() { if (chart) chart.setEvents(eventsFor()); const c = $('#fct'); if (c) c.textContent = shown().length.toLocaleString('en-US'); if (window.__rsList) window.__rsList(); }
  function filterPop(btn) {
    const cats = [...new Set(EV.map(e => e.type))], on = c => !filt || filt.has(c);
    const ctry = [...new Set(EV.flatMap(e => e.countries || []))].filter(c => /^[A-Z]{2}$/.test(c)).map(c => [c, cname(c)]).sort((a, b) => a[1].localeCompare(b[1]));
    const sw = (k, label, val, n) => `<div class="fi" role="switch" tabindex="0" aria-checked="${val}" data-o="${k}"><span class="sw${val ? ' on' : ''}"></span>${esc(label)}<small>${n ?? ''}</small></div>`;
    const p = pop(btn, `<h4>Event categories</h4>` + cats.map(c => `<div class="fi" role="switch" tabindex="0" aria-checked="${on(c)}" data-c="${c}"><span class="sw${on(c) ? ' on' : ''}"></span>${esc(TYPE[c] || c)}<small>${EV.filter(e => e.type === c).length.toLocaleString('en-US')}</small></div>`).join('')
      + `<h4>Connections</h4><label class="fi" style="cursor:default">Country <select id="fco" aria-label="Country" style="margin-left:auto;max-width:150px"><option value="">All countries</option>${ctry.map(([k, l]) => `<option value="${k}"${opts.country === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`
      + (() => { const fams = [...new Set(EV.map(e => e.family).filter(f => FAM[f]))], secs = [...new Set(EV.map(e => e.sector).filter(Boolean))].sort();
          return (fams.length ? `<label class="fi" style="cursor:default">Event type <select id="ffa" aria-label="Event type" style="margin-left:auto;max-width:170px"><option value="">All types</option>${fams.map(f => `<option value="${f}"${opts.family === f ? ' selected' : ''}>${esc(FAM[f])} (${EV.filter(e => e.family === f).length.toLocaleString('en-US')})</option>`).join('')}</select></label>` : '')
            + (secs.length ? `<label class="fi" style="cursor:default">Sector <select id="fse" aria-label="Sector" style="margin-left:auto;max-width:170px"><option value="">All sectors</option>${secs.map(x => `<option value="${esc(x)}"${opts.sector === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>` : ''); })()
      + sw('withCo', 'Linked to a company', opts.withCo, EV.filter(e => (e.companyLinks || []).some(c => c.slug) || (e.companies || []).length).length)
      + (EV.some(e => e.draft) ? `<h4>Internal preview</h4>` + sw('drafts', 'Unpublished drafts', opts.drafts, EV.filter(e => e.draft).length.toLocaleString('en-US')) + sw('readyOnly', 'Ready for review only', opts.readyOnly, EV.filter(e => e.draft && e.ready).length.toLocaleString('en-US')) : '')
      + `<p class="t-sm" style="padding:8px 6px 2px;margin:0">Most significant events get labels first. Nearby events group into a count; select it to zoom in.</p>`, 300);
    p.style.maxHeight = Math.min(560, innerHeight - 80) + 'px'; p.style.overflow = 'auto';
    const flip = f => {
      if (f.dataset.o) { opts[f.dataset.o] = !opts[f.dataset.o]; f.querySelector('.sw').classList.toggle('on', opts[f.dataset.o]); f.setAttribute('aria-checked', opts[f.dataset.o]); }
      else { filt = filt || new Set(cats); filt.has(f.dataset.c) ? filt.delete(f.dataset.c) : filt.add(f.dataset.c); f.querySelector('.sw').classList.toggle('on'); f.setAttribute('aria-checked', filt.has(f.dataset.c)); }
      refilter();
    };
    p.querySelector('#fco').onchange = ev => { opts.country = ev.target.value; refilter(); };
    const ffa = p.querySelector('#ffa'), fse = p.querySelector('#fse'); if (ffa) ffa.onchange = ev => { opts.family = ev.target.value; refilter(); }; if (fse) fse.onchange = ev => { opts.sector = ev.target.value; refilter(); };
    p.onclick = e => { const f = e.target.closest('.fi[role="switch"]'); if (f) flip(f); }; p.onkeydown = e => { const f = e.target.closest('.fi[role="switch"]'); if (f && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); flip(f); } };
  }
  function menu(anchor, groups, isOn, onPick, placeholder) {
    closePop(); const p = pop(anchor, `<input class="pin" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">` + groups.map(([g, items]) => `<h4>${esc(g)}</h4>` + items.map(([k, l, sub]) => `<div class="fi" role="option" tabindex="-1" data-k="${esc(k)}"><span class="ck${isOn(k) ? ' on' : ''}"></span>${esc(l)}<small>${esc(sub || '')}</small></div>`).join('')).join(''), 300);
    p.style.maxHeight = '380px'; p.style.overflow = 'auto';
    const inp = p.querySelector('input'); inp.focus({ preventScroll: true });
    inp.oninput = () => { const v = inp.value.toLowerCase(); p.querySelectorAll('.fi').forEach(x => x.style.display = x.textContent.toLowerCase().includes(v) ? '' : 'none'); };
    inp.onkeydown = e => { const vis = [...p.querySelectorAll('.fi')].filter(x => x.style.display !== 'none'); let i = vis.findIndex(x => x.classList.contains('hl')); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); vis.forEach(x => x.classList.remove('hl')); i = (i + (e.key === 'ArrowDown' ? 1 : -1) + vis.length) % vis.length; vis[i] && vis[i].classList.add('hl'); vis[i] && vis[i].scrollIntoView({ block: 'nearest' }); } if (e.key === 'Enter' && vis[Math.max(0, i)]) vis[Math.max(0, i)].click(); if (e.key === 'Escape') closePop(); };
    p.onclick = e => { const it = e.target.closest('.fi'); if (!it) return; onPick(it.dataset.k); const c = it.querySelector('.ck'); if (c) c.classList.toggle('on', isOn(it.dataset.k)); };
  }
  // bottom sheet (phone, other events)
  function sheet(html) {
    document.querySelectorAll('.rs-sheet').forEach(x => x.remove()); const w = document.createElement('div'); w.className = 'rs-sheet';
    w.innerHTML = `<div class="scrim"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><button type="button" class="icb" aria-label="Close" style="position:absolute;right:12px;top:12px">${I.x}</button>${html}</div>`;
    document.body.appendChild(w); const close = () => w.remove(); w.querySelector('.scrim').onclick = close; w.querySelector('.grab').onclick = close; w.querySelector('.icb').onclick = close;
  }
  const skeleton = h => `<div class="ic"><div class="ic-plot" style="--ch:${h}px"><div class="ic-skel"></div></div></div>`;
  const obs = t => `<div class="obs">${I.info}<span>${t}</span></div>`;
  const dep = t => `<div class="dep"><b>Depends on Codex:</b> ${t}</div>`;
  const OBS_EVENT = '<b>Observed, not proven.</b> Price changes in the weeks around the event. Other news moved markets in the same weeks, so this does not show the event caused the move.';
  const tokens = (sel, max) => sel.map((k, i) => `<span class="tok"><i style="background:${swatch(i)}"></i>${esc(NAME[k] || k)}${i ? `<button type="button" data-rm="${k}" aria-label="Remove ${esc(NAME[k] || k)}">${I.x}</button>` : ''}</span>`).join('') + (sel.length < max ? `<button type="button" class="addb" data-menu id="add">${I.plus} Add</button>` : '');

  // ---------- event panel (option A) ----------
  const draftText = e => { const y = e.date.slice(0, 4); if (!DRAFT_TXT.has(y)) DRAFT_TXT.set(y, json('assets/research/private/drafts/' + y + '.json').catch(() => ({}))); return DRAFT_TXT.get(y).then(m => m[e.id]); };
  function neighbours(e) { const l = shown().sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.id < y.id ? -1 : 1), i = l.findIndex(x => x.id === e.id); return [l[i - 1], l[i + 1], i, l.length]; }
  function stepper(e) {
    const [prev, next, i, n] = neighbours(e); if (i < 0) return '';
    return `<nav class="rs-step" aria-label="Timeline" style="display:flex;gap:8px;align-items:center;margin:14px 0">${prev ? `<a class="btn ghost" href="${href('event', prev.id)}" data-step="prev" title="${esc(prev.title)}">← ${fd(prev.date)}</a>` : ''}<span class="t-sm">${(i + 1).toLocaleString('en-US')} of ${n.toLocaleString('en-US')} in the timeline</span>${next ? `<a class="btn ghost" href="${href('event', next.id)}" data-step="next" title="${esc(next.title)}">${fd(next.date)} →</a>` : ''}</nav>`;
  }
  const countryLinks = e => (e.countries || []).filter(c => /^[A-Z]{2}$/.test(c)).map(c => `<a href="briefing.html?c=${c.toLowerCase()}">${I.globe}${esc(cname(c))}<small>Country briefing</small></a><a href="${href('explore', null, { term: (IDX.terms.find(t => t.kind === 'country' && t.k === cname(c)) || {}).k || '' })}" data-ctry="${c}">${I.filter}More events in ${esc(cname(c))}<small>Filter</small></a>`).join('');
  function evidencePanel(e, current) {
    const sourceLinks = (e.sources || []).filter(source => /^https:\/\//.test(source.url))
      .map(source => `<a href="${esc(source.url)}">${esc(source.name)}<small>Primary source</small></a>`).join('');
    const companyLinks = (e.companyLinks || []).map(company => company.slug ?
      `<a href="companies/${encodeURIComponent(company.slug)}.html">${I.co}${esc(company.name)}<small>${esc(company.relationship)}</small></a>` : `<span class="t-sm">${I.co}${esc(company.name)} · no company page yet</span>`).join('');
    const article = e.draft
      ? `<div class="rs-draft" data-draft="${esc(e.id)}"><p class="warn">Unpublished draft · awaiting owner approval · not on the public site</p>${current ? '<p class="t-sm">Loading the draft…</p>' : `<a href="${href('event', e.id)}">${I.arrow}Read the draft</a>`}</div>`
      : `<a href="story.html?id=${encodeURIComponent(e.article)}&intelligence=1">${I.arrow}Read the related article</a>`;
    return `<div class="rs-k"><span class="dot"></span>${esc(TYPE[e.type] || e.type)} · ${fd(e.date)}</div>
      <h${current ? '1' : '3'} class="${current ? 'd1' : 'pt'}">${esc(e.title)}</h${current ? '1' : '3'}>
      ${e.desc ? `<p class="pd">${esc(e.desc)}</p>` : ''}<p class="t-sm">Date-level evidence. Verified market returns are unavailable.</p>
      ${current ? stepper(e) : ''}
      <div class="links">${article}
      ${current ? '' : `<a href="${href('event', e.id)}">Open event details</a>`}${sourceLinks}${companyLinks}${countryLinks(e)}</div>`;
  }
  // public build: archive coverage around a studied event, no prices or returns
  function coveragePanel(e, current) {
    return `<div class="rs-k"><span class="dot"></span>${esc(TYPE[e.type] || e.type)} · ${fd(e.date)}</div><h${current ? '1' : '3'} class="${current ? 'd1' : 'pt'}">${esc(e.title)}</h${current ? '1' : '3'}><p class="pd">${esc(e.desc)}</p>
      <div class="kv"><div><small>Archive articles</small>${e.n_articles} of ${e.n_window.toLocaleString('en-US')}</div><div><small>Per 1,000 articles</small>${e.per1k}${e.prior_per1k ? ` · ${(e.per1k / e.prior_per1k).toFixed(1)}× the 90 days before` : ''}</div><div><small>Countries covering it</small>${e.n_countries}</div><div><small>Window</small>${fd(e.window[0])} – ${fd(e.window[1])}</div></div>
      ${e.n_articles < 30 ? `<p class="warn">⚠ Small sample: ${e.n_articles} matching archive articles.</p>` : ''}${current ? stepper(e) : ''}
      <div class="links">${current ? '' : `<a href="${href('event', e.id)}">${I.arrow}Open this event<small>Full view</small></a>`}
      <a href="education">${I.learn}${esc((e.lessons || []).map(l => LESSON[l.split('/')[0]] || l).join(' · '))}<small>Learn</small></a>
      <a href="globe?from=${e.window[0]}&to=${e.window[1]}">${I.globe}See the ${e.n_articles} articles on the globe<small>${e.n_countries} countries</small></a></div>
      ${current ? `<section class="sec"><h2>Evidence from the archive</h2>${e.articles.slice(0, 8).map(a => `<a class="ev-art" href="story?id=${encodeURIComponent(a.id)}"><small>${esc(a.n || '')} · ${fd(a.d)} · ${esc(a.s)}</small><b>${esc(a.h)}</b></a>`).join('')}</section>` : ''}`;
  }
  // related: same country within 180 days; comparable: same kind of event in other countries within a year. Shown only on shared fields, no inferred links.
  function related(e) {
    const day = d => Date.parse(d + 'T00:00:00Z'), t0 = day(e.date), cs = new Set(e.countries || []), fam = e.family;
    const pool = EV.filter(x => x.id !== e.id && (!x.draft || x.ready !== false));
    const near = pool.filter(x => (x.countries || []).some(c => cs.has(c)) && Math.abs(day(x.date) - t0) <= 180 * 864e5).sort((a, b) => Math.abs(day(a.date) - t0) - Math.abs(day(b.date) - t0)).slice(0, 5);
    const comp = fam ? pool.filter(x => x.family === fam && !(x.countries || []).some(c => cs.has(c)) && Math.abs(day(x.date) - t0) <= 365 * 864e5 && !near.includes(x)).sort((a, b) => Math.abs(day(a.date) - t0) - Math.abs(day(b.date) - t0)).slice(0, 5) : [];
    const list = (h, l, why) => l.length ? `<h2 class="sh" style="margin-top:22px">${h}</h2>` + l.map(x => `<a class="ev-art" href="${href('event', x.id)}"><small>${fd(x.date)} · ${esc(why(x))}</small><b>${esc(x.title)}</b></a>`).join('') : '';
    return list('Related events', near, x => 'Same country') + list('Comparable events', comp, x => (x.countries || []).join(', ') || 'International');
  }
  // Annual revenue and net profit from SEC XBRL company facts (as most recently reported); the article's fiscal year is highlighted.
  // Financial chart for corporate articles: SEC XBRL series as most recently reported (later filings carry the company's restatements and
  // split adjustments). Metrics: revenue and net income, revenue growth, net margin, diluted EPS, dividends per share, buybacks; annual or quarterly.
  function finChart(S) {
    if (!S || !(S.years || []).length) return '';
    const u = S.unit || '', FS = innerWidth < 600 ? 19 : 11;
    const big = v => { const a = Math.abs(v); return (v < 0 ? '−' : '') + (a >= 1e12 ? (a / 1e12).toFixed(2) + 'T' : a >= 1e9 ? (a / 1e9).toFixed(1) + 'B' : (a / 1e6).toFixed(0) + 'M'); };
    const pct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%', ps = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
    const win = (L, hit) => { const i = L.findIndex(hit), e = i < 0 ? L.length : Math.min(L.length, Math.max(i + 3, 8)); return [Math.max(0, e - 8), e]; };
    const AA = S.years.filter(y => y.rev != null), [a0, a1] = win(AA, y => S.fy != null && String(y.fy) === String(S.fy));
    const A = AA.slice(a0, a1).map(y => ({ k: String(y.fy), on: S.fy != null && String(y.fy) === String(S.fy), ...y }));
    const QQ = (S.quarters || []).filter(q => q.rev != null), [q0, q1] = win(QQ, q => q.end === S.qend), Q = QQ.slice(q0, q1).map(q => ({ k: q.end.slice(0, 7), on: q.end === S.qend, ...q }));
    // growth: annual vs the previous fiscal year; quarterly vs the same quarter a year earlier (four reported quarters back)
    const grow = (L, lag) => L.map((p, i) => { const b = L === A ? AA[a0 + i - 1] : QQ.find(q => Math.abs((new Date(p.end) - new Date(q.end)) / 864e5 - 365) <= 20); return { ...p, v: b && b.rev > 0 && Math.abs(new Date(p.end) - new Date(b.end)) < 400 * 864e5 ? (p.rev / b.rev - 1) * 100 : null }; });
    const M = { rev: ['Revenue and net income', null], gr: ['Revenue growth', pct], mg: ['Net margin', pct], eps: ['Diluted EPS', ps], dps: ['Dividends per share', ps], bb: ['Share buybacks', big] };
    const bars = (P, fmt, title) => { const V = P.filter(p => p.v != null); if (V.length < 2) return '<p class="t-sm">Not enough reported periods for this measure.</p>';
      const W = 640, H = 200, bw = W / P.length, mx = Math.max(...V.map(p => Math.abs(p.v))) || 1, neg = V.some(p => p.v < 0), base = neg ? 100 : 160, k = (neg ? 80 : 130) / mx;
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:720px;display:block" role="img" aria-label="${esc(title)}">` + P.map((p, i) => { const x = i * bw + bw * .25, h = p.v == null ? 0 : Math.max(1, Math.abs(p.v) * k);
        return (p.v == null ? '' : `<rect x="${x}" y="${p.v >= 0 ? base - h : base}" width="${bw * .5}" height="${h}" rx="3" fill="${p.v < 0 ? '#e5484d' : p.on ? '#FF7A1A' : 'rgba(255,255,255,.3)'}"><title>${esc(p.k)} ${esc(title)} ${fmt(p.v)}</title></rect>`)
          + `<text x="${x + bw * .25}" y="${H - 22}" text-anchor="middle" font-size="${FS}" fill="${p.on ? '#fff' : '#9a9a9a'}">${esc(p.k)}</text>`
          + (p.v != null && (p.on || i === P.length - 1) ? `<text x="${x + bw * .25}" y="${p.v >= 0 ? base - h - 6 : base + h + 13}" text-anchor="middle" font-size="${FS}" fill="#fff">${fmt(p.v)}</text>` : ''); }).join('')
        + `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="rgba(255,255,255,.15)"/></svg>`; };
    const dual = P => { const mx = Math.max(...P.map(y => Math.max(y.rev || 0, Math.abs(y.ni || 0)))) || 1, W = 640, H = 200, bw = W / P.length, base = 160, sc = v => Math.max(1, Math.abs(v) / mx * 130);
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:720px;display:block" role="img" aria-label="Revenue and net income, ${esc(u)}">` + P.map((y, i) => { const x = i * bw + bw * .18, h = sc(y.rev), nh = y.ni != null ? sc(y.ni) : 0;
        return `<rect x="${x}" y="${base - h}" width="${bw * .32}" height="${h}" rx="3" fill="${y.on ? '#FF7A1A' : 'rgba(255,255,255,.28)'}"><title>${esc(y.k)} revenue ${u} ${big(y.rev)}</title></rect>`
          + (y.ni != null ? `<rect x="${x + bw * .34}" y="${y.ni >= 0 ? base - nh : base}" width="${bw * .3}" height="${nh}" rx="3" fill="${y.ni >= 0 ? (y.on ? '#ffb27a' : 'rgba(255,170,110,.55)') : '#e5484d'}"><title>${esc(y.k)} net income ${u} ${big(y.ni)}</title></rect>` : '')
          + `<text x="${x + bw * .3}" y="${base + 16}" text-anchor="middle" font-size="${FS}" fill="${y.on ? '#fff' : '#9a9a9a'}">${esc(y.k)}</text>`
          + (y.on || i === P.length - 1 ? `<text x="${x + bw * .3}" y="${base - h - 6}" text-anchor="middle" font-size="${FS}" fill="#fff">${big(y.rev)}</text>` : ''); }).join('')
        + `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="rgba(255,255,255,.15)"/></svg>`; };
    const panel = (P, m, per) => { if (P.length < 2) return '';
      const val = { gr: null, mg: p => p.ni != null && p.rev > 0 ? p.ni / p.rev * 100 : null, eps: p => p.eps, dps: p => p.dps, bb: p => p.buyback }[m];
      const body = m === 'rev' ? dual(P) : m === 'gr' ? bars(grow(P, 4), pct, 'revenue growth') : bars(P.map(p => ({ ...p, v: val(p) ?? null })), M[m][1], M[m][0]);
      return `<div class="rs-fp" data-p="${per}-${m}" hidden>${body}</div>`; };
    const ms = ['rev', 'gr', 'mg', 'eps', 'dps', 'bb'].filter(m => m === 'rev' || m === 'gr' || A.some(y => ({ mg: y.ni, eps: y.eps, dps: y.dps, bb: y.buyback })[m] != null));
    const per = S.qend && Q.length > 1 ? 'q' : 'a', tab = ms.includes(S.tab) ? S.tab : 'rev';
    const pan = ms.map(m => panel(A, m, 'a')).join('') + (Q.length > 1 ? ['rev', 'gr', 'mg', 'eps'].map(m => panel(Q, m, 'q')).join('') : '');
    const btn = (k, l, on, at) => `<button type="button" class="chip${on ? ' on' : ''}" ${at}="${k}">${l}</button>`;
    return `<h2 class="sh" style="margin-top:22px">Financial history</h2><figure class="rs-fin" style="margin:0" data-per="${per}" data-m="${tab}">`
      + `<div class="rs-fin-tabs" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">${ms.map(m => btn(m, M[m][0], m === tab, 'data-fm')).join('')}</div>`
      + (Q.length > 1 ? `<div class="rs-fin-tabs" style="display:flex;gap:6px;margin-bottom:8px">${btn('a', 'Annual', per === 'a', 'data-fper')}${btn('q', 'Quarterly', per === 'q', 'data-fper')}</div>` : '')
      + pan + `<figcaption class="t-sm">Highlighted (orange): this article's period · red: negative value · amounts in ${esc(u)}, per-share in ${esc(u)} per share. Fiscal periods as defined by the company; values as most recently reported, so later restatements and share-split adjustments are included. Quarterly bars are three-month periods from 10-Q reports (the fourth quarter is reported only in the annual report). Revenue is the line the company tags as revenue; banks and insurers define it differently. Source: SEC EDGAR XBRL company facts.</figcaption></figure>`;
  }
  function finWire(box) {
    const f = box.querySelector('.rs-fin'); if (!f) return;
    const show = () => { const per = f.dataset.per, m = f.dataset.m; let hit = false;
      f.querySelectorAll('.rs-fp').forEach(d => { const on = d.dataset.p === per + '-' + m; d.hidden = !on; hit = hit || on; });
      if (!hit) { f.dataset.m = 'rev'; f.querySelector(`.rs-fp[data-p="${per}-rev"]`).hidden = false; }
      f.querySelectorAll('[data-fm]').forEach(b => { b.classList.toggle('on', b.dataset.fm === f.dataset.m); b.disabled = !f.querySelector(`.rs-fp[data-p="${per}-${b.dataset.fm}"]`); });
      f.querySelectorAll('[data-fper]').forEach(b => b.classList.toggle('on', b.dataset.fper === per)); };
    f.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.fm) f.dataset.m = b.dataset.fm; if (b.dataset.fper) f.dataset.per = b.dataset.fper; show(); });
    show();
  }
  async function fillDraft(e) {
    const box = root.querySelector(`[data-draft="${CSS.escape(e.id)}"]`); if (!box) return; const t = await draftText(e); if (!box.isConnected) return;
    if (!t) { box.innerHTML = '<p class="warn">Unpublished draft · awaiting owner approval · not on the public site</p><p class="t-sm">The draft text is not available in this build.</p>'; return; }
    const LK = { venue: 'Event location', institution: 'Headquarters of the acting institution, not the event site', country: 'Country-level marker, not the exact event site' };
    const where = e.loc && e.loc.place ? `<p class="t-sm rs-where"><b>${esc(e.loc.place)}</b>${e.locKind && LK[e.locKind] ? ' · ' + esc(LK[e.locKind]) : ''}</p>` : '<p class="t-sm rs-where">No map location</p>';
    const DL = { announcement: 'Results announced', period_end: 'Period ended', filing: 'Filed with regulator', agreement: 'Agreement signed', completion: 'Completed', pricing: 'IPO priced', first_trading: 'First trading day', petition: 'Petition filed', confirmation: 'Plan confirmed', first_listed: 'First listed in annual report' };
    const kd = t.dates ? Object.entries(t.dates).filter(([k, v]) => v && DL[k]) : [];
    box.innerHTML = `<p class="warn">Unpublished draft · awaiting owner approval · not on the public site${e.ready ? '' : ' · flagged for editorial review'}</p>${where}`
      + (t.v ? `<p class="t-sm rs-ver"><b>${esc(t.v.label)}</b>${t.v.note ? ' · ' + esc(t.v.note) : ''}</p>` : '')
      + `<article class="rs-draft-body">${t.p.map(x => `<p>${esc(x)}</p>`).join('')}</article>`
      + finChart(t.ser)
      + (kd.length ? `<h2 class="sh" style="margin-top:22px">Key dates</h2><div class="kv">${kd.map(([k, v]) => `<div><small>${esc(DL[k])}</small>${esc(fd(v))}</div>`).join('')}</div>` : '')
      + (t.ids ? `<p class="t-sm">Company identifiers: ${Object.entries(t.ids).filter(([, v]) => v).map(([k, v]) => `${esc(k.toUpperCase())} ${esc(v)}`).join(' · ')}</p>` : '')
      + (t.oh && t.oh !== e.title ? `<p class="t-sm">Original headline: ${esc(t.oh)}</p>` : '')
      + '<div class="rs-x">' + ((t.data || []).length ? `<h2 class="sh" style="margin-top:22px">Verified data</h2>` + t.data.map(s => { s = { ...s, q: String(s.q).replace(/^usd-per-/i, 'US$ per ').replace(/-per-/g, ' per ').replace(/-/g, ' ') }; const ks = Object.keys(s.v).sort(), annual = ks.every(k => /^\d{4}(-01-01)?$/.test(k)), a = s.v[ks[0]], b = s.v[ks[ks.length - 1]], ch = a ? (b / a - 1) * 100 : NaN;
          return `<div class="tw"><table class="rt t-num"><thead><tr><th>${esc(s.m)}</th>${ks.map(k => `<th>${esc(annual ? k.slice(0, 4) + ' average' : fd(k))}</th>`).join('')}<th>Change in ${esc(s.q)}</th></tr></thead><tbody><tr><td>${esc(s.q)}</td>${ks.map(k => `<td>${Number(s.v[k]).toLocaleString('en-US', { maximumFractionDigits: 3 })}</td>`).join('')}<td>${Number.isFinite(ch) ? (ch > 0 ? '+' : '') + ch.toFixed(1) + '%' : '–'}</td></tr></tbody></table></div><p class="t-sm" style="margin:6px 0 0">Source: <a href="${esc(s.u)}" rel="noopener">${esc(s.src)}</a>${s.basis ? ' · ' + esc(s.basis) : ''}</p>`; }).join('') : '')
      + related(e) + '</div>'
      + (t.s.length ? `<div class="links">${t.s.map(x => `<a href="${esc(x.u)}" rel="noopener">${esc(x.n || new URL(x.u).hostname)}<small>${esc(x.reuse ? 'Reuse: ' + x.reuse : 'Source')}</small></a>${x.basis ? `<p class="t-sm" style="margin:0 0 6px">${esc(x.basis)}</p>` : ''}`).join('')}</div>` : '');
    finWire(box);
  }
  function panel(e, current) {
    if (e.evidenceOnly) return evidencePanel(e, current);
    if (!e.reaction.length) return coveragePanel(e, current);
    const s = e.reaction.find(r => r.s === 'SPX'), cmp = EV.filter(x => !x.evidenceOnly && x.id !== e.id && (x.type === e.type || (e.family && x.family === e.family)));
    return `<div class="rs-k"><span class="dot"></span>${esc(TYPE[e.type] || e.type)} · ${fd(e.date)}</div><h3 class="pt">${esc(e.title)}</h3><p class="pd">${esc(e.desc)}</p>
      <div class="kv"><div><small>Measured from</small>Close ${fd(s.base)}</div><div><small>Event week ends</small>${fd(s.event_week)}</div><div><small>S&amp;P 500, event week</small>${mv(reac(e, 'SPX', 0))} · ${Math.abs(s.z)}× typical</div><div><small>Daily check</small>${s.daily ? pct(s.daily.ret) : 'Not available'}</div></div>
      ${e.n_articles < 30 ? `<p class="warn">⚠ Small sample: ${e.n_articles} matching archive articles.</p>` : ''}${obs(OBS_EVENT)}
      <div class="links">${current ? '' : `<a href="${href('event', e.id)}">${I.arrow}Open this event<small>Full view</small></a>`}<a href="${href('compare', null, { ids: [e.id, ...cmp.slice(0, 2).map(c => c.id)].join(','), ev: e.id })}">${I.cmp}Compare with similar events<small>${cmp.length}</small></a>
      ${e.companies.length ? `<a href="${e.companies.includes('NVDA') ? 'companies/nvidia' : 'companies'}">${I.co}${esc(e.companies.map(c => NAME[c] || c).join(', '))}<small>Companies</small></a>` : ''}
      <a href="education">${I.learn}${esc(e.lessons.map(l => LESSON[l.split('/')[0]] || l).join(' · '))}<small>Learn</small></a>
      <a href="globe?from=${e.window[0]}&to=${e.window[1]}">${I.globe}See the ${e.n_articles} articles on the globe<small>${e.n_countries} countries</small></a></div>`;
  }
  function showEvent(e, current) {
    const p = $('#evp'); if (PH() && !current) { sheet(panel(e, false)); return; } if (!p) return;
    p.style.opacity = 0; setTimeout(() => { p.innerHTML = panel(e, current); p.style.opacity = 1; }, 110);
  }
  const layout = (chartHtml, aside) => `<div class="rs-main"><div class="rs-chart">${chartHtml}</div><aside class="rs-aside" id="evp" aria-live="polite">${aside}</aside></div>`;
  const H = () => PH() ? 330 : 460;

  // ---------- EXPLORE ----------
  async function explore(s) {
    const g = gen;
    const M = IDX.months, t = IDX.terms.find(t => t.k === (s.q.term || 'Tariffs')) || IDX.terms[0], mode = s.q.m || 'share';
    const a0 = Math.max(0, M.indexOf(s.q.from || M[M.length - 60])), b0 = M.indexOf(s.q.to || M[M.length - 1]) < 0 ? M.length - 1 : M.indexOf(s.q.to || M[M.length - 1]);
    const ms = M.map(m => Date.UTC(+m.slice(0, 4), +m.slice(5) - 1, 15));
    root.innerHTML = `${path(s)}<div class="rs-k"><span class="dot"></span>Historical research</div><h1 class="d1">How has the world covered “${esc(t.k)}”?</h1>
      <p class="lede">Search a topic, company or country. Pick a period, then open any marked event to see how markets moved around it.</p>
      <button type="button" class="srch big" data-menu id="q">${I.search}<span>${esc(t.k)}</span><small>${esc(t.kind)} · ${t.n.toLocaleString('en-US')} headlines</small><kbd>/</kbd></button>
      <div class="mx"><div><b>${t.n.toLocaleString('en-US')}</b><span>headlines mention “${esc(t.k)}”</span></div><div><b>${IDX.total.toLocaleString('en-US')}</b><span>archive articles, ${fm(M[0])} – ${fm(M[M.length - 1])}</span></div><div><b>${EV.length.toLocaleString('en-US')}</b><span>historical events${EV.some(e => e.draft) ? ` · drafts marked on the chart when ${DRAFT_MARKS} or fewer match the filters` : ''}</span></div></div>
      <div class="bar tb">${seg('rg', [['12', '1Y'], ['36', '3Y'], ['60', '5Y'], ['all', 'All']], s.q.from ? '' : '60')}${seg('md', [['share', 'Share of archive'], ['raw', 'Article count']], mode)}<span class="sp"></span>${tools()}</div>
      ${layout(`<div id="chart">${skeleton(H())}</div><div class="lg"><span><i style="background:#2e2e34;height:8px"></i>All archive articles (left)</span><span><i style="background:#FF7A1A"></i>${mode === 'share' ? `“${esc(t.k)}” per 1,000 articles (right)` : `Headlines mentioning “${esc(t.k)}” (right)`}</span><span><i style="background:rgba(216,180,74,.5);height:8px"></i>Sparse month (&lt;300 articles)</span></div>
        <p class="t-sm" style="margin:6px 0 0">Coverage shows how much was written, not how important it was. Market significance is on each event.</p>`, `<h2 class="sh">Events in this period</h2><input id="evq" class="pin" type="search" placeholder="Filter events by words" aria-label="Filter events by words" value="${esc(opts.q)}" style="width:100%;margin:0 0 8px"><div id="evl" class="evl"></div>`)}
      <section class="cols3 c2"><div><h2 id="mh">Headlines</h2><div id="ml"><p class="t-sm">Select a month on the chart.</p></div></div><div><h2>On the globe</h2><a class="ev-art" href="globe?q=${encodeURIComponent(t.k)}"><small>${t.n.toLocaleString('en-US')} headlines placed where they happened</small><b>See “${esc(t.k)}” on the globe →</b></a><h2 style="margin-top:28px">Data</h2>${dep(`the full verified event catalogue (today ${EV.filter(e => !e.draft).length} events${EV.some(e => e.draft) ? `, plus ${EV.filter(e => e.draft).length.toLocaleString('en-US')} unpublished drafts in this internal preview` : ''}), significance scores${INTERNAL ? '' : ', and licensed price data for market reactions'}.`)}</div></section>`;
    let cur = [0, 0], listTimer, datesKey, rowsKey;
    function updateView(a, b) {
      cur = [a, b];
      const key = `${new Date(a).toISOString().slice(0, 7)}|${new Date(b).toISOString().slice(0, 7)}`;
      if (key !== datesKey) {
        datesKey = key;
        setDates(a, b);
      }
      clearTimeout(listTimer);
      listTimer = setTimeout(() => { if (live(g)) list(...cur); }, 100);
    }
    const T = await term(t.f), tot = IDX.tot, share = i => T.s[i] / Math.max(1, tot[i]) * 1000;
    if (!live(g)) return;
    const box = $('#chart'); box.innerHTML = ''; box.style.setProperty('--ch', H() + 'px');
    chart = IChart(box, {
      label: `Coverage of ${t.k} by month`, events: eventsFor(), eventFilter: filt, x0: ms[a0] - 15 * DAY, x1: ms[b0] + 15 * DAY, home: [ms[a0] - 15 * DAY, ms[b0] + 15 * DAY], minSpan: 120 * DAY, zeroRight: true, padT: 62, padR: PH() ? 46 : 58,
      series: [{ id: 'all', name: 'All archive articles', kind: 'bar', axis: 'left', color: '#26262b', sparse: p => p[1] < 300, res: [{ step: '1M', label: 'Monthly', pts: ms.map((x, i) => [x, tot[i]]) }] },
        { id: 't', name: mode === 'share' ? 'Per 1,000 articles' : 'Headlines', color: '#FF7A1A', width: 1.8, glow: 'rgba(255,122,26,.35)', res: [{ step: '1M', label: mode === 'share' ? 'Monthly · share of archive' : 'Monthly · headline count', pts: ms.map((x, i) => [x, mode === 'share' ? share(i) : T.s[i]]) }] }],
      yFormat: v => mode === 'share' ? v.toFixed(v < 10 ? 1 : 0) : Math.round(v).toLocaleString('en-US'), endFormat: v => mode === 'share' ? v.toFixed(1) : Math.round(v), tipFormat: v => mode === 'share' ? v.toFixed(1) + ' per 1,000' : Math.round(v) + ' headlines',
      onView: updateView, onEvent: e => showEvent(byId[e.id], false), onRange: (a, b) => month(nearest(a + (b - a) / 2)), selectOnce: true
    });
    const nearest = x => { let bi = 0; ms.forEach((m, i) => { if (Math.abs(m - x) < Math.abs(ms[bi] - x)) bi = i; }); return bi; };
    box.querySelector('.ic-plot').addEventListener('click', e => { if (e.target.closest('button,.ic-lab')) return; const r = box.querySelector('.ic-plot').getBoundingClientRect(), [a, b] = chart.view; month(nearest(a + (e.clientX - r.left) / r.width * (b - a))); });
    function month(i) {
      const hs = T.h[i] || [], n = T.s[i];
      $('#mh').innerHTML = `Headlines · ${fm(M[i])} <span class="t-sm" style="text-transform:none;letter-spacing:0;font-weight:500">${n} of ${tot[i].toLocaleString('en-US')} articles${tot[i] < 300 ? ' · sparse month' : ''}</span>`;
      $('#ml').innerHTML = (tot[i] < 300 ? '<p class="warn">⚠ Sparse coverage this month: treat shares with caution.</p>' : '') + (hs.length ? hs.map(h => `<a class="ev-art" href="story?id=${encodeURIComponent(h.id)}"><small>${esc(h.n || '')} · ${fd(h.d)} · ${esc(h.s)}</small><b>${esc(h.h)}</b></a>`).join('') : '<p class="t-sm">No headlines for this term in this month.</p>') + (n > hs.length ? `<p class="t-sm">Showing ${hs.length} of ${n}, oldest first.</p>` : '');
    }
    function list(a, b) {
      cur = [a, b]; const all = shown().filter(e => { const x = Date.parse(e.date); return x >= a && x <= b; }).sort((x, y) => sig(y) - sig(x) || (x.date < y.date ? 1 : -1)), evs = all.slice(0, 150), el = $('#evl'); if (!el) return;
      const key = all.length + ':' + evs.map(event => event.id).join('|');
      if (key === rowsKey) return;
      rowsKey = key;
      el.innerHTML = evs.length ? evs.map(e => `<a href="${href('event', e.id, { term: t.k })}" data-ev="${e.id}"><b>${esc(e.title)}</b><span>${fd(e.date)} · ${e.draft ? 'Unpublished draft' : e.evidenceOnly ? 'Primary-source evidence' : e.reaction.length ? `S&amp;P week ${mv(reac(e, 'SPX', 0))} · ${e.n_articles} articles` : `${e.n_articles} archive articles`}</span></a>`).join('') + `<p class="t-sm" style="margin-top:10px">${all.length > evs.length ? `Showing ${evs.length} of ${all.length.toLocaleString('en-US')}. Zoom in or filter to see the rest. ` : ''}Sorted by significance (prototype score), then newest.</p>` : '<div class="state-card"><b>No events in this period</b>Widen the range or turn on more categories.</div>';
    }
    list(...cur);
    window.__rsList = () => list(...cur);
    let qT; $('#evq').oninput = ev => { clearTimeout(qT); qT = setTimeout(() => { opts.q = ev.target.value.trim().toLowerCase(); refilter(); }, 150); };
    let pk = 0; T.s.forEach((v, i) => { if (share(i) > share(pk)) pk = i; }); month(pk);
    segInit($('#rg'), k => { const n = k === 'all' ? M.length : +k; chart.setView(ms[Math.max(0, M.length - n)] - 15 * DAY, ms[M.length - 1] + 15 * DAY); });
    segInit($('#md'), k => location.hash = href('explore', null, { term: t.k, m: k, ev: '' }));
    $('#q').onclick = () => menu($('#q'), [['Themes', IDX.terms.filter(x => x.kind === 'theme').map(x => [x.k, x.k, x.n.toLocaleString('en-US')])], ['Companies', IDX.terms.filter(x => x.kind === 'company').map(x => [x.k, x.k, x.n.toLocaleString('en-US')])], ['Countries', IDX.terms.filter(x => x.kind === 'country').map(x => [x.k, x.k, x.n.toLocaleString('en-US')])], ['Events', EV.filter(e => !e.draft).map(e => ['ev:' + e.id, e.title, e.date.slice(0, 4)])]],
      k => k === t.k, k => { closePop(); location.hash = k.startsWith('ev:') ? href('event', k.slice(3), { term: t.k }) : href('explore', null, { term: k, ev: '' }); }, 'Search topics, companies, countries, events');
    wireTools();
  }

  // ---------- EVENT (market reaction) ----------
  const picked = {};
  async function event(s) {
    const g = gen;
    const e = byId[s.arg] || byId['liberation-day-2025'];
    if (e.evidenceOnly || !e.reaction.length) {
      root.innerHTML = path(s) + (e.evidenceOnly ? evidencePanel(e, true) : coveragePanel(e, true));
      if (e.draft) fillDraft(e);
      return;
    }
    const sp = e.reaction.find(r => r.s === 'SPX'), base = Date.parse(sp.base);
    const sel = picked[e.id] || (picked[e.id] = ['SPX', 'NDX', 'BRENT', ...e.companies.filter(c => NAME[c])].slice(0, 4));
    const rows = e.reaction.filter(r => MARKETS[r.s] || r.company);
    root.innerHTML = `${path(s)}<div class="rs-k"><span class="dot"></span>Market reaction · ${esc(TYPE[e.type] || e.type)} · ${fd(e.date)}</div><h1 class="d1">${esc(e.title)}</h1><p class="lede">${esc(e.desc)}</p>
      <div class="mx"><div><b class="${reac(e, 'SPX', 0) >= 0 ? 'up' : 'dn'}">${pct(reac(e, 'SPX', 0))}</b><span>S&amp;P 500, event week</span></div><div><b>${Math.abs(sp.z)}×</b><span>a typical week</span></div><div><b class="${reac(e, 'SPX', 4) >= 0 ? 'up' : 'dn'}">${pct(reac(e, 'SPX', 4))}</b><span>4 weeks later</span></div><div><b>${e.n_articles}</b><span>articles · ${e.per1k} per 1,000</span></div><div><b>${e.n_countries}</b><span>countries covering it</span></div></div>
      <div class="bar tb"><div class="toks" id="toks"></div><span class="sp"></span>${seg('rg', [['win', 'Window'], ['6m', '6M'], ['1y', '1Y'], ['all', 'All']], 'win')}${tools()}</div>
      ${layout(`<div id="chart">${skeleton(H())}</div><div class="lg" id="lg"></div>`, '')}
      <section class="cols3"><div><h2>Key market moves</h2><div class="tw"><table class="rt"><thead><tr><th scope="col">Asset</th><th scope="col">Event wk</th><th scope="col">+4 wks</th><th scope="col">+8 wks</th><th scope="col">vs typ.</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.n)}</td>${[0, 4, 8].map(w => `<td>${mv(reac(e, r.s, w))}</td>`).join('')}<td>${Math.abs(r.z)}×</td></tr>`).join('')}</tbody></table></div><p class="t-sm">“Typical” = one standard deviation of that asset’s weekly moves since Nov 2021.</p></div>
        <div><h2>Evidence from the archive</h2><p class="t-sm" style="margin:0 0 6px">${e.n_articles} of ${e.n_window.toLocaleString('en-US')} archive articles (${e.per1k} per 1,000) · ${e.prior_per1k ? (e.per1k / e.prior_per1k).toFixed(1) + '× the 90 days before' : 'no earlier baseline'} · ${fd(e.window[0])} – ${fd(e.window[1])}</p>${e.articles.length ? e.articles.slice(0, 5).map(a => `<a class="ev-art" href="story?id=${encodeURIComponent(a.id)}"><small>${esc(a.n || '')} · ${fd(a.d)} · ${esc(a.s)}</small><b>${esc(a.h)}</b></a>`).join('') : '<div class="state-card"><b>No archive coverage</b>The archive is thin for this period; this is not proof that nothing was written.</div>'}</div>
        <div><h2>Related research</h2>${relatedLinks(e)}<h2 style="margin-top:28px">Data</h2>${dep('verified event record, article-to-event links, daily prices before Oct 2025 (daily closes are used only where stored), a volatility baseline per asset and period.')}</div></section>`;
    $('#evp').innerHTML = panel(e, true);
    const toks = () => { $('#toks').innerHTML = tokens(sel, 5); $('#lg').innerHTML = sel.map((k, i) => `<span><i style="background:${swatch(i)}"></i>${esc(NAME[k] || k)}</span>`).join('') + `<span class="t-sm">% change vs close ${fd(base)} · weekly closes, daily where stored</span>`; const ad = $('#add'); if (ad) ad.onclick = () => menu(ad, [['Markets', Object.entries(MARKETS).map(([k, l]) => [k, l, k])], ['Companies', Object.entries(COMPANIES).map(([k, l]) => [k, l, k])]], k => sel.includes(k), toggle, 'Search markets and companies'); };
    const toggle = async k => { if (sel.includes(k)) { if (sel[0] !== k) sel.splice(sel.indexOf(k), 1); } else if (sel.length < 5) sel.push(k); toks(); const c0 = chart, my = ++toggle.n; c0.setLoading(true); const ns = await series(sel); if (!live(g) || chart !== c0 || my !== toggle.n) return; c0.setSeries(ns); c0.setLoading(false); }; toggle.n = 0;
    $('#toks').onclick = ev => { const b = ev.target.closest('[data-rm]'); if (b) toggle(b.dataset.rm); };
    toks();
    const ser = await series(sel); if (!live(g)) return; const box = $('#chart'); box.innerHTML = ''; box.style.setProperty('--ch', H() + 'px');
    const home = [base - 31 * DAY, base + 66 * DAY], c = Date.parse(e.date);
    chart = IChart(box, {
      label: `Price change around ${e.title}`, series: ser, rebase: true, rebaseAt: base, events: eventsFor(), eventFilter: filt, x0: home[0], x1: home[1], home, padT: 62,
      bands: [{ x0: Date.parse(sp.event_week) - 4.5 * DAY, x1: Date.parse(sp.event_week) + 1.5 * DAY }],
      yFormat: (v, st) => (v > 0 ? '+' : '') + v.toFixed(st < 1 ? 1 : 0) + '%', endFormat: pct, tipFormat: v => `<span class="${v >= 0 ? 'up' : 'dn'}">${pct(v)}</span>`,
      padR: PH() ? 54 : 66, padRm: 54, padL: PH() ? 16 : 4, onView: setDates, onEvent: x => showEvent(byId[x.id], x.id === e.id), selectOnce: true
    });
    if (!ser.length) chart.setState && chart.setState('error', 'Prices could not load. Please try again later.');
    segInit($('#rg'), k => { const m = { win: home, '6m': [c - 91 * DAY, c + 91 * DAY], '1y': [c - 182 * DAY, c + 183 * DAY], all: chart.extent }[k]; chart.setView(m[0], m[1]); });
    wireTools(); setTimeout(() => chart.select(e.id), 0);
  }
  function relatedLinks(e) {
    const cmp = EV.filter(x => !x.evidenceOnly && x.id !== e.id && (x.type === e.type || (e.family && x.family === e.family)));
    return `<div class="links" style="margin-top:0">${cmp.map(x => `<a href="${href('event', x.id)}">${I.cmp}${esc(x.title)}<small>${mv(reac(x, 'SPX', 0))}</small></a>`).join('')}<a href="${href('compare', null, { ids: [e.id, ...cmp.slice(0, 3).map(x => x.id)].join(','), ev: e.id })}">${I.cmp}Compare side by side<small>${Math.min(4, cmp.length + 1)} events</small></a><a href="education">${I.learn}${esc(e.lessons.map(l => LESSON[l.split('/')[0]] || l).join(' · '))}<small>Learn</small></a></div>`;
  }

  // ---------- COMPARE ----------
  async function compare(s) {
    const g = gen;
    if (!INTERNAL) { root.innerHTML = `${path(s)}<div class="rs-k"><span class="dot"></span>Research tool</div><h1 class="d1">Compare events</h1><div class="state-card" style="margin:24px 0"><b>Market comparisons are not available yet.</b>They need licensed price data. Event coverage and primary-source evidence are in <a href="${href('explore')}">Explore</a>.</div>`; chart = null; return; }
    let ids = (s.q.ids || 'liberation-day-2025,china-100-tariff-2025').split(',').filter(i => byId[i] && !byId[i].evidenceOnly).slice(0, 4); if (!ids.length) ids = ['liberation-day-2025']; const asset = MARKETS[s.q.a] ? s.q.a : 'SPX', es = ids.map(i => byId[i]), view = s.q.v === 'table' ? 'table' : 'chart', after = s.q.w === '4' ? 4 : 8;
    const go = o => location.hash = href('compare', null, { ids: ids.join(','), a: asset, v: view, w: String(after), ...o });
    const table = `<div class="tw"><table class="rt cmp"><thead><tr><th scope="col">Event</th><th scope="col">Measured from</th><th scope="col">Event wk</th><th scope="col">+1 wk</th><th scope="col">+4 wks</th><th scope="col">+8 wks</th><th scope="col">vs typical</th><th scope="col">Articles</th><th scope="col">Per 1,000</th></tr></thead><tbody>${es.map((e, i) => { const r = e.reaction.find(r => r.s === asset); return `<tr><td><i style="background:${swatch(i)}"></i><a href="${href('event', e.id)}">${esc(e.title)}</a></td><td>${fd(r.base)}</td>${[0, 1, 4, 8].map(w => `<td>${mv(reac(e, asset, w))}</td>`).join('')}<td>${Math.abs(r.z)}×</td><td>${e.n_articles}${e.n_articles < 30 ? ' <span class="warn">⚠</span>' : ''}</td><td>${e.per1k}</td></tr>`; }).join('')}</tbody></table></div>`;
    root.innerHTML = `${path(s)}<div class="rs-k"><span class="dot"></span>Research tool</div><h1 class="d1">Compare events</h1><p class="lede">Up to four events, measured the same way: weekly closes, change from the close before the event week, 4 weeks before to 8 weeks after.</p>
      <div class="bar tb" style="margin-top:22px"><div class="toks">${es.map((e, i) => `<span class="tok"><i style="background:${swatch(i)}"></i>${esc(SHORT[e.id] || e.title)} <span class="t-sm">${e.date.slice(0, 7)}</span>${es.length > 1 ? `<button type="button" data-rm="${e.id}" aria-label="Remove ${esc(e.title)}">${I.x}</button>` : ''}</span>`).join('')}${ids.length < 4 ? `<button type="button" class="addb" data-menu id="add">${I.plus} Add event</button>` : ''}</div><span class="sp"></span>
        ${seg('as', Object.keys(MARKETS).map(k => [k, k === 'BRENT' ? 'Brent' : k === 'GLD' ? 'Gold' : k === 'DXY' ? 'USD' : k === 'SPX' ? 'S&P' : k]), asset)}${seg('ww', [['4', '+4 wks'], ['8', '+8 wks']], String(after))}${seg('vv', [['chart', 'Chart'], ['table', 'Table']], view)}<button type="button" class="icb" data-z="fs" aria-label="Fullscreen">${I.fs}</button></div>
      <div id="cv">${view === 'chart' ? `<div id="chart">${skeleton(H() - 30)}</div><div class="lg">${es.map((e, i) => `<span><i style="background:${swatch(i)}"></i>${esc(e.title)}</span>`).join('')}</div>` : table}</div>
      ${obs(`<b>Describes, does not prove.</b> With ${ids.length} event${ids.length > 1 ? 's' : ''}, differences may be chance; events close together overlap. ⚠ = fewer than 30 archive articles.`)}
      ${view === 'chart' ? `<section class="cols3 c2"><div><h2>Numbers</h2>${table}</div><div><h2>Data</h2>${dep('automatic matching of comparable events (family, size, market regime), a significance test against normal volatility, and events before Nov 2021 (needs older weekly prices).')}</div></section>` : `<div class="sec">${dep('automatic matching of comparable events, a significance test against normal volatility, and events before Nov 2021.')}</div>`}`;
    root.querySelector('.toks').onclick = ev => { const b = ev.target.closest('[data-rm]'); if (b) { ids = ids.filter(i => i !== b.dataset.rm); go({ ids: ids.join(',') }); } };
    const ad = $('#add'); if (ad) ad.onclick = () => menu(ad, Object.entries(EV.filter(e => !e.evidenceOnly).reduce((g, e) => ((g[TYPE[e.type] || e.type] = g[TYPE[e.type] || e.type] || []).push([e.id, e.title, e.date.slice(0, 7)]), g), {})), k => ids.includes(k), k => { if (!ids.includes(k) && ids.length < 4) { closePop(); go({ ids: [...ids, k].join(',') }); } }, 'Search events');
    segInit($('#as'), k => go({ a: k })); segInit($('#vv'), k => go({ v: k })); segInit($('#ww'), k => { if (chart && view === 'chart') chart.setView(-4.3, +k + .3); else go({ w: k }); });
    root.querySelectorAll('[data-z="fs"]').forEach(b => b.onclick = () => chart && chart.fullscreen());
    if (view !== 'chart') { chart = null; return; }
    const box = $('#chart'); box.innerHTML = ''; box.style.setProperty('--ch', (H() - 30) + 'px');
    chart = IChart(box, {
      label: 'Event comparison', xType: 'offset', minSpan: 3, overview: false, xFormat: v => v === 0 ? 'Event' : (v > 0 ? '+' : '') + v + 'w', x0: -4.3, x1: after + .3,
      series: es.map((e, i) => ({ id: e.id, name: SHORT[e.id] || e.title, color: PAL[i].c, width: PAL[i].w + (i ? 0 : .4), dash: PAL[i].d || [], glow: PAL[i].g || null, res: [{ step: '1W', label: 'Weekly closes · % vs week before the event', pts: e.reaction.find(r => r.s === asset).pts.map(p => [p[0], p[2]]) }] })),
      bands: [{ x0: -.5, x1: .5, label: 'Event week' }], yFormat: v => (v > 0 ? '+' : '') + v.toFixed(0) + '%', endFormat: pct, tipFormat: v => `<span class="${v >= 0 ? 'up' : 'dn'}">${pct(v)}</span>`, padR: 64, padRm: 56, selectOnce: true
    });
  }

  // ---------- router ----------
  async function route() { gen++; if (chart && chart.destroy) chart.destroy(); chart = null; window.__rsList = null; closePop(); document.querySelectorAll('.rs-sheet').forEach(x => x.remove()); const s = parse(); try { await ({ explore, event, compare }[s.view] || explore)(s); root.insertAdjacentHTML('beforeend', INTERNAL ? `<p class="t-sm src"><b>Internal preview, not for publication.</b> Market data: Yahoo Finance closing prices, weekly (daily where stored). Coverage: Investedia article archive. <button type="button" class="lnk" data-rspop="method">How we measure</button> · Not investment advice. Past market reactions do not predict future ones.</p>` : `<p class="t-sm src">Coverage: Investedia article archive. Events: primary sources. Market prices are not shown until licensed data is available. Not investment advice.</p>`); const mb = root.querySelector('[data-rspop="method"]'); if (mb) mb.onclick = () => pop(mb, `<h4>How we measure</h4><div class="kv" style="grid-template-columns:1fr;gap:10px"><div><small>Price change</small>Weekly closes. Change from the close of the week before the event week; weekend events count from the following week.</div><div><small>Window</small>4 weeks before to 8 weeks after, the same for every event.</div><div><small>Typical move</small>One standard deviation of that asset’s weekly moves since Nov 2021.</div><div><small>Daily data</small>Used only where daily closes are stored. Never derived from weekly closes.</div><div><small>Coverage</small>Matching articles per 1,000 archive articles in the same window; months with fewer than 300 articles are marked sparse.</div><div><small>Events</small>Prototype price studies and verified source-only events are shown separately in event details.</div><div><small>Causation</small>Price moves are observed alongside events, not proven to be caused by them.</div></div>`, 360); } catch (err) { root.innerHTML = `<div class="state-card" style="margin:80px 0"><b>Research data is unavailable right now.</b>Please try again later.</div>`; console.error(err); } if (!route.first) scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); route.first = false; }
  addEventListener('keydown', e => { if (e.key === '/' && !/input|textarea/i.test(document.activeElement.tagName)) { const q = $('#q'); if (q) { e.preventDefault(); q.click(); } } });
  root.innerHTML = `<div class="rs-k"><span class="dot"></span>Historical research</div><h1 class="sk-t">&nbsp;</h1>${skeleton(H())}`;
  addEventListener('keydown', e => { if (parse().view !== 'event' || /input|textarea|select/i.test(document.activeElement.tagName) || e.altKey || e.metaKey || e.ctrlKey) return; const a = root.querySelector(`[data-step="${e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : ''}"]`); if (a) { e.preventDefault(); a.click(); } });
  root.addEventListener('click', ev => { const a = ev.target.closest('[data-ctry]'); if (!a) return; ev.preventDefault(); opts.country = a.dataset.ctry; if (parse().view === 'explore') refilter(); else location.hash = href('explore', null, { ev: '' }); });
  const optional = u => json(u).catch(() => null);
  Promise.all([json('assets/research/index.json'), json('assets/research/events.json'),
    json('assets/research/verified-events.json').catch(() => []),
    (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)||new URLSearchParams(location.search).has('internal'))?optional('assets/research/private/reaction.json'):null, (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)||new URLSearchParams(location.search).has('internal'))?optional('assets/research/private/drafts.json'):null]).then(([i, e, verified, reaction, drafts]) => {
    IDX = i;
    INTERNAL = !!(reaction && reaction.events);
    // price studies: returns are merged only from the private file; the public events.json carries none
    e.events.forEach(x => Object.assign(x, (INTERNAL && reaction.events[x.id]) || {}, { reaction: (INTERNAL && reaction.events[x.id] && reaction.events[x.id].reaction) || [] }));
    const known = new Set(e.events.map(event => event.id));
    const evidence = verified.filter(event => !known.has(event.event_id) && /^n[0-9a-f]{10}$/.test(event.article_id))
      .map(event => ({id:event.event_id, title:event.title, date:event.date, type:event.type,
        desc:event.summary, article:event.article_id, sources:event.sources, reaction:[], evidenceOnly:true, countries:event.countries || [],
        companyLinks:Array.isArray(event.company_links) ? event.company_links.filter(company =>
          /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(company?.slug ?? '')) : []}));
    // unpublished historical drafts (internal preview only; text loads per year on demand)
    const draft = ((drafts && drafts.events) || []).filter(d => !known.has(d.id) && /^\d{4}-\d{2}-\d{2}$/.test(d.d)).map(d => ({ id: d.id, title: d.t, date: d.d, type: d.ty, family: d.f, sector: d.s || null,
      desc: '', sources: [], reaction: [], evidenceOnly: true, draft: true, ready: d.r !== 0, loc: d.loc || null, locKind: d.lk || null, countries: d.c || [],
      companyLinks: (d.co || []).map(c => ({ name: c.name, slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(c.slug || '') ? c.slug : null, relationship: c.how })) }));
    EV = [...e.events, ...evidence, ...draft];
    EV.forEach(x => byId[x.id] = x);
    route.first = true; route(); addEventListener('hashchange', route);
  })
    .catch(() => { root.innerHTML = '<div class="state-card" style="margin:80px 0"><b>Research data is unavailable right now.</b>Please try again later.</div>'; });
})();
