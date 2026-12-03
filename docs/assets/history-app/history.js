/* Historical articles, News-style (owner 3 Dec 2026: "integrate naturally, match News and the article page").
   List view reuses the News article library (articles-lib.css: al-side filters, al-day headers, al-row with the night-map
   thumbnail); the article view reuses the article page layout (crumbs, tag, lede, prose, sticky aside cards).
   Data: assets/history (index.json → find/all-N.json compact rows, articles/<shard>.json full text). Not investment advice. */
(() => {
  const BASE = 'assets/history/', PER = 30, $ = id => document.getElementById(id);
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const CAT = { economy: 'Economy', markets: 'Markets', geopolitics: 'Geopolitics', companies: 'Companies' };
  const REG = { na: 'North America', la: 'Latin America', eu: 'Europe', af: 'Africa', me: 'Middle East', as: 'Asia', oc: 'Oceania' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => n.toLocaleString('en-US'), fd = d => `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`, fm = d => MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4);
  const cache = {}, get = f => cache[f] || (cache[f] = fetch(BASE + f).then(r => { if (!r.ok) throw Error(f); return r.json(); }));
  // night map of where it happened (same NASA Black Marble tile helper as the News list)
  const GIBS = /(^|\.)investedia\.com$/.test(location.hostname) ? '/gibs/' : 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/';
  const night = (la, lo, p) => { if (typeof la !== 'number' || typeof lo !== 'number') return '';
    const d = 9, c = Math.floor((lo + 180) / d), w = Math.floor((90 - la) / d), fx = (lo + 180) / d - c, fy = (90 - la) / d - w, S = 4;
    const q = f => Math.max(0, Math.min(1, (f * S - .5) / (S - 1))), px = q(fx), py = q(fy), pin = (f, k) => ((f * S - k * (S - 1)) * 100).toFixed(1);
    return `<span class="al-night"><span class="m" style="background-image:url('${GIBS}VIIRS_Black_Marble/default/2012-01-01/500m/5/${w}/${c}.png');background-position:${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%"></span><i style="left:${pin(fx, px)}%;top:${pin(fy, py)}%"></i>${p ? `<b>${esc(p)}</b>` : ''}</span>`; };
  const region = (la, lo) => la == null ? '' : lo < -30 ? (la > 15 ? 'na' : 'la') : lo < 60 ? (la < 0 && lo > -20 ? 'af' : la > 35 || lo < 25 && la > 30 ? 'eu' : lo > 34 && la > 12 ? 'me' : la < 30 ? 'af' : 'eu') : la < -10 && lo > 110 ? 'oc' : 'as';

  let EV = [], BY = {}, IDX, SLUG = {};
  const st = () => { const u = new URLSearchParams(location.search); return { id: u.get('id'), q: (u.get('q') || '').trim(), cat: u.get('cat') || '', y: u.get('y') || '', m: u.get('m') || '', reg: u.get('reg') || '', cc: u.get('cc') || '', co: u.get('co') || '', page: Math.max(1, +u.get('page') || 1), sort: u.get('sort') || 'new' }; };
  const url = ch => { const n = { ...st(), page: 1, id: null, ...ch }, u = new URLSearchParams(); for (const k of ['id', 'q', 'cat', 'y', 'm', 'reg', 'cc', 'co']) if (n[k]) u.set(k, n[k]); if (n.page > 1) u.set('page', n.page); if (n.sort !== 'new') u.set('sort', n.sort); const s = u.toString(); return 'history' + (s ? '?' + s : ''); };
  const go = (ch, push = true) => { history[push ? 'pushState' : 'replaceState'](null, '', url(ch)); render(); scrollTo(0, 0); };
  const coLink = c => SLUG[c[0]] ? `companies/${SLUG[c[0]]}` : url({ co: c[0] });

  function filtered(s, skip) {
    const terms = s.q.toLowerCase().split(/\s+/).filter(t => t.length > 1);
    return EV.filter(e => (skip === 'cat' || !s.cat || e.c === s.cat) && (skip === 'y' || !s.y || e.d.startsWith(s.y)) && (!s.m || e.d.slice(5, 7) === s.m) &&
      (skip === 'reg' || !s.reg || e.r === s.reg) && (!s.cc || e.cc === s.cc) && (!s.co || e.co.some(c => c[0] === s.co)) && (!terms.length || terms.every(t => e.k.includes(t))));
  }
  const count = (list, f) => { const m = {}; for (const e of list) { const k = f(e); if (k) m[k] = (m[k] || 0) + 1; } return m; };
  const row = e => `<a class="al-row" href="${url({ id: e.i })}" data-id="${e.i}">${night(e.la, e.lo, e.cn)}<div><div class="al-ct">${CAT[e.c] || 'Archive'} · ${fd(e.d)}</div><h3>${esc(e.h)}</h3><div class="al-sr">${esc(e.cn || '')}${e.co.length ? (e.cn ? ' · ' : '') + e.co.slice(0, 2).map(c => esc(c[1])).join(', ') : ''}</div></div></a>`;

  function sideHTML(s) {
    const opt = (k, v, l, n) => `<button type="button" data-k="${k}" data-v="${esc(v)}" aria-pressed="${s[k] === v}"><i></i>${esc(l)}${n != null ? `<small>${fmt(n)}</small>` : ''}</button>`;
    const cats = count(filtered(s, 'cat'), e => e.c), regs = count(filtered(s, 'reg'), e => e.r), ys = count(filtered(s, 'y'), e => e.d.slice(0, 4));
    const decades = {}; for (const [y, n] of Object.entries(ys)) { const d = y.slice(0, 3) + '0s'; decades[d] = (decades[d] || 0) + n; }
    return `<h1>Filters</h1><label class="al-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="hx-q" type="search" value="${esc(s.q)}" placeholder="Search events, companies, countries" autocomplete="off" aria-label="Search historical articles"></label>
      <h2>Category</h2><div class="al-opts">${opt('cat', '', 'All', Object.values(cats).reduce((a, b) => a + b, 0))}${Object.keys(CAT).map(c => opt('cat', c, CAT[c], cats[c] || 0)).join('')}</div>
      <h2>Region</h2><div class="al-opts">${opt('reg', '', 'All regions')}${Object.keys(REG).map(r => opt('reg', r, REG[r], regs[r] || 0)).join('')}</div>
      <h2>Period</h2><div class="al-opts">${opt('y', '', 'All years')}${Object.keys(decades).sort().reverse().map(d => `<small class="hx-dec">${d}</small>` + Object.keys(ys).filter(y => y.startsWith(d.slice(0, 3))).sort().reverse().map(y => opt('y', y, y, ys[y])).join('')).join('')}</div>
      <button type="button" class="al-done" id="al-done">Show results</button>`;
  }
  function timeline(s, list) {
    // year bars (all years, current filters except year) + month chips for the chosen year; prev/next steps
    const ys = count(filtered(s, 'y'), e => e.d.slice(0, 4)), max = Math.max(1, ...Object.values(ys)), years = [];
    for (let y = 2000; y <= 2026; y++) years.push(String(y));
    const bars = years.map(y => `<button type="button" class="hx-yb${s.y === y ? ' on' : ''}" data-k="y" data-v="${s.y === y ? '' : y}" title="${y}: ${fmt(ys[y] || 0)} articles" aria-label="${y}, ${fmt(ys[y] || 0)} articles"><i style="height:${Math.max(4, Math.round(100 * (ys[y] || 0) / max))}%"></i><span>${y.slice(2)}</span></button>`).join('');
    let months = '';
    if (s.y) { const ms = count(EV.filter(e => e.d.startsWith(s.y) && (!s.cat || e.c === s.cat) && (!s.reg || e.r === s.reg)), e => e.d.slice(5, 7));
      months = `<div class="hx-ms"><button type="button" class="btn btn-ghost btn-sm" data-step="-1" aria-label="Previous ${s.m ? 'month' : 'year'}">←</button>${MON.map((n, i) => { const m = String(i + 1).padStart(2, '0'); return `<button type="button" class="chip${s.m === m ? ' on' : ''}" data-k="m" data-v="${s.m === m ? '' : m}"${ms[m] ? '' : ' disabled'}>${n.slice(0, 3)}</button>`; }).join('')}<button type="button" class="btn btn-ghost btn-sm" data-step="1" aria-label="Next ${s.m ? 'month' : 'year'}">→</button><label class="hx-jump">Go to date <input type="date" id="hx-date" min="2000-01-01" max="2026-12-31"></label></div>`; }
    return `<div class="hx-tl" role="group" aria-label="Articles per year">${bars}</div>${months}`;
  }
  function onThisDay() {
    const t = new Date(), md = String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    const l = EV.filter(e => e.d.slice(5) === md).slice(-4).reverse();
    return l.length ? `<section class="hx-otd"><div class="al-day">On this day · ${t.getDate()} ${MON[t.getMonth()]}</div><div class="hx-otd-g">${l.map(e => `<a href="${url({ id: e.i })}"><small>${e.d.slice(0, 4)} · ${CAT[e.c]}</small><b>${esc(e.h)}</b></a>`).join('')}</div></section>` : '';
  }

  function list(s) {
    const L = filtered(s, null); if (s.sort !== 'old') L.reverse();
    const pages = Math.max(1, Math.ceil(L.length / PER)), p = Math.min(s.page, pages), part = L.slice((p - 1) * PER, p * PER);
    const chips = [s.cat && ['cat', CAT[s.cat]], s.y && ['y', s.y], s.m && ['m', MON[+s.m - 1]], s.reg && ['reg', REG[s.reg]], s.cc && ['cc', (EV.find(e => e.cc === s.cc) || {}).cn || s.cc], s.co && ['co', (EV.find(e => e.co.some(c => c[0] === s.co)).co.find(c => c[0] === s.co) || [])[1]], s.q && ['q', '“' + s.q + '”']].filter(Boolean);
    let html = '', d0 = ''; for (const e of part) { const d = fm(e.d); if (d !== d0) { html += `<div class="al-day">${d}</div>`; d0 = d; } html += row(e); }
    const pg = pages > 1 ? [p > 1 && `<a href="${url({ ...s, page: p - 1 })}" data-page="${p - 1}">← Newer</a>`, `<span>Page ${p} of ${fmt(pages)}</span>`, p < pages && `<a href="${url({ ...s, page: p + 1 })}" data-page="${p + 1}">Older →</a>`].filter(Boolean).join('') : '';
    $('hx').innerHTML = `<div class="al al-onnews nb3"><aside class="al-side" id="al-side" aria-label="Filters">${sideHTML(s)}</aside><main class="al-main">
      <header class="nb3-hd"><span class="nb-eb"><a href="news">News</a> · Archive 2000–2026</span><h1>From the archive</h1><p class="nb3-sub">${fmt(EV.length)} sourced articles on the decisions, deals and results that shaped markets. Every article cites its public source.</p></header>
      ${timeline(s, L)}
      <div class="al-phone"><button type="button" class="al-fbtn" id="al-fbtn" aria-controls="al-side" aria-expanded="false">Filters</button></div>
      ${!chips.length && p === 1 ? onThisDay() : ''}
      <div class="al-meta"><h2 class="al-mh">${chips.length ? 'Results' : 'All articles'} <small aria-live="polite">${fmt(L.length)}</small></h2><label class="al-sortd">Sorted by <select id="hx-sort" aria-label="Sort"><option value="new">Newest</option><option value="old"${s.sort === 'old' ? ' selected' : ''}>Oldest</option></select></label></div>
      ${chips.length ? `<div class="hx-chips">${chips.map(([k, l]) => `<button type="button" class="chip on" data-k="${k}" data-v="">${esc(l)} ×</button>`).join('')}<button type="button" class="chip" data-clear>Clear all</button></div>` : ''}
      <div id="al-list">${html || '<p class="al-empty">No articles match these filters.</p>'}</div><nav class="al-pg hx-pg" aria-label="Pages">${pg}</nav>
      <p class="mv-note">Historical articles are written from public records (central banks, development banks, company filings, trade bodies); each cites its source and licence. Some are prepared with AI assistance from cited source data and say so. Not investment advice.</p></main></div>`;
    document.title = 'Historical articles · Investedia';
  }

  function chart(ch) {
    if (!ch || !ch.points || ch.points.length < 2) return '';
    const P = ch.points.map(p => [String(p[0]), +p[1]]).filter(p => isFinite(p[1])), max = Math.max(...P.map(p => Math.abs(p[1]))) || 1, ev = String(ch.event_month || ch.event_year || '');
    const big = max >= 1e9 ? [1e9, ' bn'] : max >= 1e6 ? [1e6, ' m'] : [1, ''], v = x => (x / big[0]).toLocaleString('en-US', { maximumFractionDigits: 1 }) + big[1];
    return `<figure class="card hx-ch"><figcaption><b>${esc(ch.title)}</b><small>${esc(ch.unit || '')}</small></figcaption><div class="hx-bars">${P.map(([k, x]) => `<div class="${k === ev || k.startsWith(ev) && ev ? 'ev' : ''}" title="${esc(k)}: ${v(x)}"><i style="height:${Math.max(2, 100 * Math.abs(x) / max)}%"></i><span>${esc(k.slice(-4))}</span></div>`).join('')}</div>${ch.credit ? `<small class="hx-cr">${esc(ch.credit)}</small>` : ''}</figure>`;
  }
  async function article(s) {
    const e = BY[s.id]; if (!e) { $('hx').innerHTML = '<p class="al-empty" style="padding:60px 0">This article is not in the archive. <a href="history">Browse all historical articles</a>.</p>'; return; }
    $('hx').innerHTML = '<p class="al-empty" style="padding:60px 0">Loading…</p>';
    const a = (await get(IDX.articles[e.f].file)).rows.find(x => x.id === e.i) || {};
    const i = EV.indexOf(e), prev = EV[i - 1], next = EV[i + 1];
    const same = EV.filter(x => x !== e && x.d.slice(0, 7) === e.d.slice(0, 7) && (x.cc === e.cc || x.c === e.c)).slice(-4);
    const rel = (a.related || []).filter(r => BY[r.id]).slice(0, 5);
    const cos = (a.companies || []).map(c => [c.entity_id || c.registry_id || c.id, c.name, c.ticker]).filter(c => c[1]);
    const loc = a.location || {}, cc = (a.countries || [])[0];
    const body = (a.body || []).map(p => `<p>${esc(p)}</p>`).join('');
    $('hx').innerHTML = `<article class="hx-art">
      <div class="crumbs"><a href="./">Home</a><span>/</span><a href="news">News</a><span>/</span><a href="history">Archive</a><span>/</span><a href="${url({ cat: e.c })}">${CAT[e.c] || 'Archive'}</a></div>
      <div class="hx-head"><span class="tag acc">${CAT[e.c] || 'Archive'}</span>${a.event_type ? `<span class="tag">${esc(a.event_type.replace(/[-_]/g, ' '))}</span>` : ''}
        <h1>${esc(a.headline || e.h)}</h1>${a.summary ? `<p class="lede">${esc(a.summary)}</p>` : ''}
        <div class="hx-by"><span><b>${fd(e.d)}</b>${loc.place || e.cn ? ` · ${esc([loc.place, loc.country || e.cn].filter(Boolean).join(', '))}` : ''} · From the archive</span>
          <span class="hx-nav">${prev ? `<a href="${url({ id: prev.i })}" title="${esc(prev.h)}">← Earlier</a>` : ''}<a href="${url({ y: e.d.slice(0, 4), m: e.d.slice(5, 7) })}">${fm(e.d)}</a>${next ? `<a href="${url({ id: next.i })}" title="${esc(next.h)}">Later →</a>` : ''}</span></div>
        ${a.ai_written ? '<p class="hx-ai">Prepared with AI assistance using cited source data.</p>' : ''}</div>
      <div class="grid g-main hx-g"><div>
        ${e.la != null ? `<a class="hx-map" href="globe?lat=${e.la}&lon=${e.lo}" aria-label="Open on the Globe">${night(e.la, e.lo, loc.place || e.cn)}<span>Open on the Globe →</span></a>` : ''}
        <div class="prose">${body}</div>
        ${a.context && a.context.text ? `<div class="card card-pad hx-ctx"><b>Context</b><p>${esc(a.context.text)}</p></div>` : ''}
        ${chart(a.chart || (a.macro_charts || [])[0])}
        ${a.background && a.background.text ? `<div class="card card-pad hx-ctx"><b>Background</b><p>${esc(a.background.text)}</p></div>` : ''}
        <div class="hx-src"><b>Sources</b><ul>${(a.sources || []).map(r => `<li><a href="${esc(r.url)}" rel="noopener" target="_blank">${esc(r.name)}</a></li>`).join('')}</ul>${a.attribution ? `<small>${esc(a.attribution)}</small>` : ''}<small>Not investment advice.</small></div>
      </div><aside class="grid hx-aside">
        ${cos.length || cc ? `<div class="card"><div class="card-head"><h3>In this story</h3></div>${cos.map(c => `<a class="dd-row hx-dd" href="${coLink(c)}"><span><b>${esc(c[1])}</b><small>${c[2] ? esc(c[2]) + ' · ' : ''}${SLUG[c[0]] ? 'Company profile' : 'Company timeline'}</small></span><span>→</span></a>`).join('')}${cc ? `<a class="dd-row hx-dd" href="briefing?c=${cc.toLowerCase()}"><span><b>${esc(loc.country || e.cn || cc)}</b><small>Country briefing</small></span><span>→</span></a><a class="dd-row hx-dd" href="${url({ cc })}"><span><b>More from ${esc(loc.country || e.cn || cc)}</b><small>Archive</small></span><span>→</span></a>` : ''}</div>` : ''}
        ${rel.length ? `<div class="card"><div class="card-head"><h3>Related events</h3></div>${rel.map(r => `<a class="news-item hx-ni" href="${url({ id: r.id })}"><div class="news-meta"><span class="accent">${fd(r.date)}</span>${r.why ? `<i></i><span>${esc(r.why[0])}</span>` : ''}</div><h3>${esc(r.headline)}</h3></a>`).join('')}</div>` : ''}
        ${same.length ? `<div class="card"><div class="card-head"><h3>Same month</h3></div>${same.map(r => `<a class="news-item hx-ni" href="${url({ id: r.i })}"><div class="news-meta"><span class="accent">${fd(r.d)}</span><i></i><span>${esc(r.cn || '')}</span></div><h3>${esc(r.h)}</h3></a>`).join('')}</div>` : ''}
      </aside></div></article>`;
    document.title = (a.headline || e.h) + ' · Investedia';
  }

  function render() { const s = st(); (s.id ? article : list)(s); }
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-k],[data-clear],[data-step],[data-page],#al-fbtn,#al-done,a.al-row,.hx-otd a,.hx-nav a,.hx-ni,.crumbs a[href^="history"],a.hx-dd[href^="history"]'); if (!b || !$('hx').contains(b)) return;
    if (b.id === 'al-fbtn' || b.id === 'al-done') { const o = document.body.classList.toggle('al-open'); $('al-fbtn') && $('al-fbtn').setAttribute('aria-expanded', o); return; }
    ev.preventDefault(); const s = st();
    if (b.dataset.clear != null) return go({ cat: '', y: '', m: '', reg: '', cc: '', co: '', q: '' });
    if (b.dataset.page) return go({ ...s, page: +b.dataset.page });
    if (b.dataset.step) { const n = +b.dataset.step; if (s.m) { let y = +s.y, m = +s.m + n; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } return go({ ...s, y: String(Math.min(2026, Math.max(2000, y))), m: String(m).padStart(2, '0') }); } return go({ ...s, y: String(Math.min(2026, Math.max(2000, +s.y + n))) }); }
    if (b.dataset.k) { document.body.classList.remove('al-open'); const ch = { ...s, [b.dataset.k]: b.dataset.v }; if (b.dataset.k === 'y' && !b.dataset.v) ch.m = ''; return go(ch); }
    if (b.href) { history.pushState(null, '', b.getAttribute('href')); render(); scrollTo(0, 0); }
  });
  let qt; document.addEventListener('input', ev => { if (ev.target.id === 'hx-q') { clearTimeout(qt); qt = setTimeout(() => { const pos = ev.target.selectionStart; go({ ...st(), q: ev.target.value.trim() }, false); const q = $('hx-q'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }, 250); } });
  document.addEventListener('change', ev => { if (ev.target.id === 'hx-sort') go({ ...st(), sort: ev.target.value }); if (ev.target.id === 'hx-date' && ev.target.value) { const d = ev.target.value, e = EV.find(x => x.d >= d) || EV[EV.length - 1]; go({ id: e.i }); } });
  addEventListener('popstate', render);
  addEventListener('keydown', ev => { const s = st(); if (!s.id || /input|select|textarea/i.test(document.activeElement.tagName)) return; const i = EV.indexOf(BY[s.id]); const t = ev.key === 'ArrowLeft' ? EV[i - 1] : ev.key === 'ArrowRight' ? EV[i + 1] : null; if (t) go({ id: t.i }); });

  (async () => {
    $('hx').innerHTML = '<p class="al-empty" style="padding:60px 0">Loading historical articles…</p>';
    try {
      IDX = await get('index.json');
      const parts = await Promise.all(IDX.find.map(x => get(x.file)));
      for (const p of parts) for (const r of p.rows) { const e = { i: r[0], d: r[1], h: r[2], la: r[3], lo: r[4], c: r[5], cn: r[6] || '', cc: r[7], co: r[8] || [], f: r[9] }; e.r = region(e.la, e.lo); e.k = (e.h + ' ' + e.cn + ' ' + e.co.map(c => c[1]).join(' ')).toLowerCase(); EV.push(e); BY[e.i] = e; }
            if (IDX.companies && IDX.companies.pages) { const pg = await get(IDX.companies.pages).catch(() => ({})); for (const [slug, id] of Object.entries(pg)) SLUG[id] = slug; }
    } catch (err) { $('hx').innerHTML = '<p class="al-empty" style="padding:60px 0">Historical articles could not be loaded. Please try again later.</p>'; return; }
    EV.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0); // ascending; lists show newest first
    const legacy = new URLSearchParams(location.hash.slice(1)).get('ev'); if (legacy && BY[legacy]) history.replaceState(null, '', url({ id: legacy }));
    render();
  })();
})();
