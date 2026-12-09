/* search.html: full results page (Intelligence V3 Search B, owner-approved 9 Dec 2026).
   Same engine and the same query understanding as the header overlay (search-client.js + search-intent.js).
   URL: search.html?q=…&type=articles&y=2016&rm=time:2016,country:Nigeria  (shareable; replaceState while typing). */
(() => {
  const $ = id => document.getElementById(id);
  const inp = $('sr-q'), und = $('sr-u'), fl = $('sr-fl'), main = $('sr-main'), meta = document.createElement('p');
  if (!inp || !window.InvSearch || !window.InvSearchIntent) return;
  const IS = window.InvSearchIntent;
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ROOT = new URL('../', document.currentScript.src).href;
  const href = u => /^https:/.test(u) ? u : ROOT + u;
  const LIMIT = 100;
  const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICON = {
    articles:ico('<path d="M5 4h11a2 2 0 0 1 2 2v13a1 1 0 0 0 1 1H6a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1Z"/><path d="M8 8h6M8 12h6M8 16h4"/>'),
    companies:ico('<path d="M4 20V8l6-4v16M10 20h10V10l-6-2"/><path d="M7 10h0M7 14h0M14 13h3M14 16h3"/>'),
    countries:ico('<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16"/>'),
    cities:ico('<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11Z"/><circle cx="12" cy="10" r="2"/>'),
    projects:ico('<path d="M4 20h16M6 20V10l6-4 6 4v10M10 20v-5h4v5"/>'),
    exchanges:ico('<path d="M4 10h16M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18M12 3l9 5H3l9-5Z"/>'),
    glossary:ico('<path d="M5 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H5zM19 5h-3"/>'),
    lessons:ico('<path d="M6 4h12v16H6z"/><path d="M9 8h6M9 12h6"/>'), courses:ico('<path d="M3 8l9-4 9 4-9 4-9-4Z"/><path d="M7 10v5c3 2 7 2 10 0v-5"/>'),
    market:ico('<path d="M4 18l5-6 4 3 7-9"/><path d="M15 6h5v5"/>'), doc:ico('<circle cx="11" cy="11" r="6"/><path d="m20 20-4-4"/>')
  };
  const MARKET = new Set(['idx','cmd','fx','crypto','funds']);
  const NAME = {all:'All', articles:'Articles', companies:'Companies', countries:'Countries', markets:'Markets', projects:'Projects', cities:'Cities', exchanges:'Exchanges', glossary:'Glossary', lessons:'Lessons', courses:'Courses', resources:'Library'};
  const ORDER = ['companies','countries','markets','articles','projects','glossary','lessons','courses','exchanges','cities','resources'];
  const KIND = {time:'Time', period:'Period', type:'Type', country:'Country'};
  const ONE = {companies:'Company', countries:'Country', markets:'Market', projects:'Project', cities:'City', exchanges:'Exchange', glossary:'Glossary', lessons:'Lesson', courses:'Course', resources:'Library'};
  const group = r => MARKET.has(r.category) ? 'markets' : r.category || 'resources';
  const day = d => d ? new Date(d.slice(0, 10) + 'T12:00:00Z').toLocaleDateString(undefined, {day:'numeric', month:'short', year:'numeric'}) : '';

  let looseNote = true, countries = [], seq = 0, timer, state = read();
  function read() {
    const p = new URLSearchParams(location.search);
    return {q:(p.get('q') || '').slice(0, 256), type:p.get('type') || 'all', y:/^\d{4}$/.test(p.get('y') || '') ? p.get('y') : '', rm:new Set((p.get('rm') || '').split(',').filter(Boolean))};
  }
  function write() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q); if (state.type !== 'all') p.set('type', state.type); if (state.y) p.set('y', state.y); if (state.rm.size) p.set('rm', [...state.rm].join(','));
    history.replaceState(null, '', 'search.html' + (p.toString() ? '?' + p : ''));
    document.title = (state.q ? state.q + ' · ' : '') + 'Search · Investedia';
  }

  const tok = t => `<button type="button" class="sr-tok" data-tok="${esc(t.id)}" aria-pressed="${t.off ? 'false' : 'true'}" aria-label="${esc((t.off ? 'Use ' : 'Remove ') + KIND[t.kind] + ' ' + t.label)}"><b>${KIND[t.kind]}</b>${esc(t.label)}${t.detail && t.kind === 'period' ? ` <small>${esc(t.detail)}</small>` : ''}<i aria-hidden="true">${t.off ? '+' : '×'}</i></button>`;
  const row = r => `<a class="sr-row" href="${esc(href(r.url))}"><span class="ic">${ICON[MARKET.has(r.category) ? 'market' : r.category] || ICON.doc}</span><span><b>${esc(r.title)}</b><small>${esc([NAME[group(r)] && group(r) !== 'articles' ? ONE[group(r)] : '', day(r.date), r.notice].filter(Boolean).join(' · '))}${r.looser && looseNote ? '<span class="lo">matches fewer of your words</span>' : ''}</small>${r.summary ? `<p>${esc(r.summary)}</p>` : ''}</span></a>`;

  function intro() {
    const examples = ['nvidia', 'oil prices during the pandemic', 'nigeria naira 2024', 'rate hikes 2022', 'lithium chile', 'inflation glossary'];
    fl.innerHTML = ''; und.innerHTML = '';
    main.innerHTML = `<div class="sr-none"><b>Search articles, companies, countries and markets</b>Type a name, a topic, a year or a period. The search shows what it understood, and you can remove any part.<div class="sr-try">${examples.map(e => `<button type="button" data-try="${esc(e)}">${esc(e)}</button>`).join('')}</div></div>`;
  }

  async function run() {
    const id = ++seq; write();
    if (!state.q.trim()) { intro(); return; }
    const u = IS.understand(state.q, {countries, removed:[...state.rm]});
    state.rm = new Set(u.removed); write(); // forget switches that no longer apply to these words
    if (state.y) { // a year picked from the chart is a removable token too
      const t = {id:'time:picked-' + state.y, kind:'time', label:state.y, off:false};
      u.tokens.unshift(t); u.options.from = state.y + '-01-01'; u.options.to = state.y + '-12-31';
    }
    und.innerHTML = u.tokens.length ? '<span>Understood as</span>' + u.tokens.map(tok).join('') : '';
    main.setAttribute('aria-busy', 'true');
    if (!main.querySelector('.sr-row')) main.innerHTML = '<div class="sr-sk" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
    const t0 = performance.now();
    try {
      // One wide request (all types) gives the counts; a type filter narrows inside it, or asks again when it needs more.
      const all = await IS.run(InvSearch, u, {limit:LIMIT});
      let list = all.results;
      if (state.type !== 'all') {
        const cat = state.type === 'markets' ? '' : state.type;
        list = list.filter(r => group(r) === state.type);
        if (cat && list.length < 20 && all.total > all.results.length) list = (await IS.run(InvSearch, {...u, options:{...u.options, category:cat}}, {limit:LIMIT})).results;
      }
      if (id !== seq) return;
      paint(u, all, list, Math.round(performance.now() - t0));
    } catch (e) {
      if (id === seq) main.innerHTML = `<div class="sr-none"><b>Search could not run</b>${esc(e.message)}</div>`;
    } finally { if (id === seq) main.setAttribute('aria-busy', 'false'); }
  }

  function paint(u, all, list, ms) {
    const counts = {}; for (const r of all.results) counts[group(r)] = (counts[group(r)] || 0) + 1;
    fl.innerHTML = ['all', ...ORDER.filter(k => counts[k] || state.type === k)].map(k => `<button type="button" class="sr-f${k === state.type ? ' on' : ''}" data-type="${k}" aria-pressed="${k === state.type}">${NAME[k]}<em>${k === 'all' ? all.results.length : counts[k] || 0}</em></button>`).join('');
    if (!list.length) {
      const on = u.tokens.filter(t => !t.off);
      main.innerHTML = `<div class="sr-none"><b>No result for “${esc(state.q)}”</b>${on.length ? 'Nothing matches all of this. Try without:<div class="sr-try">' + on.map(tok).join('') + '</div>' : 'Check the spelling, or try fewer words.'}${u.options.to && u.options.to < '2000' ? '<p>Investedia\'s article archive starts in 2000.</p>' : ''}</div>`;
      return;
    }
    let h = `<p class="sr-meta" id="sr-meta"><span>${all.total > all.results.length ? `Top ${all.results.length} of ${all.total.toLocaleString()} matches` : `${all.results.length} ${all.results.length === 1 ? 'match' : 'matches'}`}</span><span>${ms} ms · on this device</span></p>`;
    const allLoose = all.results.every(r => r.looser);
    if (allLoose && u.relaxed) h += `<p class="sr-meta">No result has all your words. Showing results that match “${esc(u.relaxed)}” in this period.</p>`;
    looseNote = !allLoose;
    const best = state.type === 'all' ? IS.bestMatch(all.results, u) : null;
    if (best) h += `<a class="sr-best" href="${esc(href(best.url))}"><span class="ic">${ICON[MARKET.has(best.category) ? 'market' : best.category] || ICON.doc}</span><span><span class="sr-lab">Best match</span><b>${esc(best.title)}</b><small>${esc([ONE[group(best)], best.summary].filter(Boolean).join(' · '))}</small></span><span class="go">Open</span></a>`;
    const per = IS.periodFor(u);
    if (per) h += `<div class="sr-per"><span class="sr-lab">Period</span><b>${esc(per.title)}<span>${per.from.slice(0, 4)}–${per.to.slice(0, 4)}</span></b>${esc(per.line)}</div>`;
    // Years of the results shown (honest label: the top results, not the whole archive).
    const years = {}; for (const r of all.results) if (r.date) years[r.date.slice(0, 4)] = (years[r.date.slice(0, 4)] || 0) + 1;
    const ys = Object.keys(years).map(Number).sort((a, b) => a - b);
    if (ys.length > 1 && ys.at(-1) - ys[0] >= 3 && !state.y) {
      const span = []; for (let y = ys[0]; y <= ys.at(-1); y++) span.push(y);
      const max = Math.max(...Object.values(years));
      h += `<div class="sr-y"><h2>When these ${all.results.length} results are from</h2><div class="sr-bars">${span.map(y => `<button type="button" data-year="${y}" style="height:${years[y] ? Math.max(6, years[y] / max * 100) : 0}%" aria-label="${y}: ${years[y] || 0} results. Show only ${y}" title="${y}: ${years[y] || 0}"></button>`).join('')}</div><div class="sr-yl"><span>${ys[0]}</span><span>${ys.at(-1)}</span></div></div>`;
    }
    const shown = best ? list.filter(r => r !== best) : list;
    if (state.type !== 'all') h += `<div class="sr-sec"><h2>${NAME[state.type]} <em>${list.length}</em></h2>${shown.map(row).join('')}</div>`;
    else {
      const by = new Map(); for (const r of shown) { const k = group(r); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
      for (const k of [...by.keys()].sort((a, b) => (shown.findIndex(r => group(r) === a)) - (shown.findIndex(r => group(r) === b)))) {
        const items = by.get(k), cap = k === 'articles' ? 8 : 4;
        h += `<div class="sr-sec"><h2>${NAME[k] || k} <em>${items.length}</em></h2>${items.slice(0, cap).map(row).join('')}${items.length > cap ? `<button type="button" class="sr-more" data-type="${k}">Show all ${items.length} ${(NAME[k] || k).toLowerCase()}</button>` : ''}</div>`;
      }
    }
    main.innerHTML = h;
  }

  const again = (delay = 0) => { clearTimeout(timer); timer = setTimeout(run, delay); };
  inp.value = state.q;
  inp.closest('form').addEventListener('submit', e => { e.preventDefault(); state.q = inp.value.trim(); again(); });
  inp.addEventListener('input', () => { const q = inp.value; if (!q.trim()) state.rm.clear(); state.q = q; state.y = ''; again(140); });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tok]'); if (t && t.closest('.sr')) { const k = t.dataset.tok; if (k.startsWith('time:picked-')) state.y = ''; else state.rm.has(k) ? state.rm.delete(k) : state.rm.add(k); again(); return; }
    const f = e.target.closest('[data-type]'); if (f && f.closest('.sr')) { state.type = f.dataset.type; again(); if (f.classList.contains('sr-more')) scrollTo({top:0, behavior:'smooth'}); return; }
    const y = e.target.closest('[data-year]'); if (y) { state.y = y.dataset.year; again(); return; }
    const x = e.target.closest('[data-try]'); if (x) { inp.value = state.q = x.dataset.try; again(); inp.focus(); }
  });
  // The site's "/" and ⌘K open the overlay; on this page they focus the big field instead.
  window.addEventListener('keydown', e => { if ((e.key === '/' && !e.target.closest('input,textarea,[contenteditable=true]')) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); e.stopImmediatePropagation(); inp.focus(); inp.select(); } }, true);
  fetch(ROOT + 'assets/globe/iso.json', {credentials:'same-origin'}).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(m => { countries = Object.keys(m || {}); run(); });
  if (!state.q) intro(); else inp.focus();
})();
