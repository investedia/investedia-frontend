/* Companies directory: three design options for owner review (3 Dec 2026). Preview only, not linked, noindex.
   A = searchable cards, B = compact financial directory, C = sector discovery. Same data and filters in all three:
   data/companies.json (profiles), assets/globe/markets.json (prices, may be delayed), assets/history find rows (corporate timelines). */
(() => {
  const $ = id => document.getElementById(id), esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = n => n.toLocaleString('en-US'), pct = v => v == null ? '' : (v = Math.abs(v) < .005 ? 0 : v, 0) || `<span class="cp-ch ${v >= 0 ? 'up' : 'dn'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}%</span>`;
  const price = q => q ? q.p.toLocaleString('en-US', { maximumFractionDigits: q.p < 10 ? 3 : 2 }) + (q.cur ? ' <small>' + esc(q.cur) + '</small>' : '') : '';
  const spark = (sp, w = 90, h = 28) => { if (!sp || sp.length < 2) return ''; const a = Math.min(...sp), b = Math.max(...sp) || 1, r = b - a || 1;
    const pts = sp.map((v, i) => `${(i * w / (sp.length - 1)).toFixed(1)},${(h - 2 - (v - a) / r * (h - 4)).toFixed(1)}`).join(' ');
    return `<svg class="cp-sp ${sp[sp.length - 1] >= sp[0] ? 'up' : 'dn'}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${pts}"/></svg>`; };
  const logo = c => c.logo ? `<img class="cp-lg" src="${esc(c.logo)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'cp-lg cp-ini',textContent:'${esc(c.name[0])}'}))">` : `<span class="cp-lg cp-ini">${esc(c.name[0])}</span>`;
  const flag = cc => cc && cc.length === 2 ? String.fromCodePoint(...[...cc.toUpperCase()].map(x => 127397 + x.charCodeAt(0))) : '';
  const GIBS = /(^|\.)investedia\.com$/.test(location.hostname) ? '/gibs/' : 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/';
  const night = (la, lo) => { if (typeof la !== 'number') return ''; const d = 9, c = Math.floor((lo + 180) / d), w = Math.floor((90 - la) / d), fx = (lo + 180) / d - c, fy = (90 - la) / d - w, S = 4;
    const q = f => Math.max(0, Math.min(1, (f * S - .5) / (S - 1))), px = q(fx), py = q(fy), pin = (f, k) => ((f * S - k * (S - 1)) * 100).toFixed(1);
    return `<span class="al-night cp-map"><span class="m" style="background-image:url('${GIBS}VIIRS_Black_Marble/default/2012-01-01/500m/5/${w}/${c}.png');background-position:${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%"></span><i style="left:${pin(fx, px)}%;top:${pin(fy, py)}%"></i></span>`; };
  const link = c => 'companies/' + c.slug;
  let CO = [], S = { v: 'a', q: '', cc: '', sec: '', sort: 'name' };
  const read = () => { const u = new URLSearchParams(location.search); S = { v: u.get('v') || 'a', q: u.get('q') || '', cc: u.get('cc') || '', sec: u.get('sec') || '', sort: u.get('sort') || 'name' }; };
  const set = ch => { Object.assign(S, ch); const u = new URLSearchParams(); for (const k of ['v', 'q', 'cc', 'sec', 'sort']) if (S[k] && !(k === 'sort' && S[k] === 'name')) u.set(k, S[k]); history.replaceState(null, '', '?' + u); draw(); };
  const list = () => { const t = S.q.toLowerCase().split(/\s+/).filter(Boolean); let L = CO.filter(c => (!S.cc || c.cc === S.cc) && (!S.sec || c.sector === S.sec) && t.every(x => c.k.includes(x)));
    const by = { name: (a, b) => a.name.localeCompare(b.name), d: (a, b) => (b.q ? b.q.d : -1e9) - (a.q ? a.q.d : -1e9), tl: (a, b) => b.tl - a.tl, cc: (a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name) }[S.sort] || null; return by ? L.sort(by) : L; };
  const cnt = f => { const m = {}; for (const c of CO) { const k = f(c); if (k) m[k] = (m[k] || 0) + 1; } return m; };

  function filters(compact) {
    const secs = cnt(c => c.sector), ccs = cnt(c => c.cc), names = {}; for (const c of CO) names[c.cc] = c.country;
    return `<div class="cp-fb${compact ? ' cp-fb-c' : ''}"><label class="cp-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="cp-q" type="search" value="${esc(S.q)}" placeholder="Search a company, ticker or city" aria-label="Search companies"></label>
      <select id="cp-cc" aria-label="Country"><option value="">All countries</option>${Object.keys(ccs).sort((a, b) => names[a].localeCompare(names[b])).map(k => `<option value="${k}"${S.cc === k ? ' selected' : ''}>${flag(k)} ${esc(names[k])} (${ccs[k]})</option>`).join('')}</select>
      <select id="cp-sec" aria-label="Sector"><option value="">All sectors</option>${Object.keys(secs).sort().map(k => `<option${S.sec === k ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select>
      <select id="cp-sort" aria-label="Sort"><option value="name">A–Z</option><option value="d"${S.sort === 'd' ? ' selected' : ''}>Today's move</option><option value="tl"${S.sort === 'tl' ? ' selected' : ''}>Most history</option><option value="cc"${S.sort === 'cc' ? ' selected' : ''}>Country</option></select></div>`;
  }
  const tlBadge = c => c.tl ? `<span class="cp-tl" title="Dated events from company filings">${c.tl} timeline events</span>` : '';

  // A: searchable cards
  function A() { const L = list(), shown = L.slice(0, 60);
    return `<header class="cp-hd"><span class="nb-eb">Explore · Companies</span><h1>Companies</h1><p>${fmt(CO.length)} businesses behind the stocks, with their headquarters, listings, prices and corporate history.</p></header>${filters()}
      <div class="cp-secs">${['', ...Object.keys(cnt(c => c.sector)).sort()].map(s => `<button class="chip${S.sec === s ? ' on' : ''}" data-sec="${esc(s)}">${s || 'All'}</button>`).join('')}</div>
      <p class="cp-n">${fmt(L.length)} companies</p><div class="cp-cards">${shown.map(c => `<a class="cp-card" href="${link(c)}">${night(c.la, c.lo)}<div class="cp-cb"><div class="cp-id">${logo(c)}<span><b>${esc(c.name)}</b><small>${flag(c.cc)} ${esc(c.city || c.country)} · ${esc(c.sector || '')}</small></span></div>
        <div class="cp-px">${c.q ? `<span class="cp-p">${price(c.q)}</span>${pct(c.q.d)}${spark(c.q.sp, 80, 24)}` : `<span class="cp-mut">${c.public ? 'Listed · price not tracked' : 'Private company'}</span>`}</div>
        <div class="cp-ft">${c.sym ? `<span>${esc(c.sym)}${c.ex ? ' · ' + esc(c.ex) : ''}</span>` : '<span></span>'}${tlBadge(c)}</div></div></a>`).join('')}</div>${L.length > 60 ? `<p class="cp-more">Showing 60 of ${fmt(L.length)} · refine with search or filters</p>` : ''}`; }

  // B: compact financial directory
  function B() { const L = list(), shown = L.slice(0, 150);
    return `<header class="cp-hd cp-hd-b"><div><span class="nb-eb">Explore · Companies</span><h1>Company directory</h1></div><p>${fmt(L.length)} of ${fmt(CO.length)} companies · prices from public market data, may be delayed</p></header>${filters(true)}
      <div class="cp-tw"><table class="cp-t"><thead><tr><th>Company</th><th>Country</th><th>Sector</th><th>Listing</th><th class="r">Price</th><th class="r"><button data-sort="d">1D</button></th><th class="r">1W</th><th>20 days</th><th class="r"><button data-sort="tl">History</button></th></tr></thead><tbody>
      ${shown.map(c => `<tr data-href="${link(c)}"><td><a href="${link(c)}" class="cp-id">${logo(c)}<span><b>${esc(c.name)}</b><small>${esc(c.industry || c.legal || '')}</small></span></a></td><td>${flag(c.cc)} ${esc(c.country)}</td><td>${esc(c.sector || '')}</td><td class="cp-mono">${esc(c.sym || '—')}<small>${esc(c.ex || '')}</small></td>
        <td class="r cp-mono">${price(c.q) || '<span class="cp-mut">—</span>'}</td><td class="r">${c.q ? pct(c.q.d) : ''}</td><td class="r">${c.q ? pct(c.q.w) : ''}</td><td>${c.q ? spark(c.q.sp, 90, 24) : ''}</td><td class="r">${c.tl ? `<a href="${link(c)}#history" class="cp-tl">${c.tl}</a>` : '<span class="cp-mut">—</span>'}</td></tr>`).join('')}</tbody></table></div>
      ${L.length > 150 ? `<p class="cp-more">Showing 150 of ${fmt(L.length)}</p>` : ''}`; }

  // C: sector discovery
  function C() { const secs = cnt(c => c.sector), names = Object.keys(secs).sort((a, b) => secs[b] - secs[a]);
    const top = s => CO.filter(c => c.sector === s && c.q).sort((a, b) => Math.abs(b.q.d) - Math.abs(a.q.d)).slice(0, 3);
    const tile = s => { const L = CO.filter(c => c.sector === s && c.q), avg = L.length ? L.reduce((a, c) => a + c.q.d, 0) / L.length : null;
      return `<button class="cp-tile${S.sec === s ? ' on' : ''}" data-sec="${S.sec === s ? '' : esc(s)}"><span class="cp-tn">${esc(s)}</span><span class="cp-tc">${secs[s]} companies</span><span class="cp-ta">${avg != null ? 'Today ' + pct(avg) : ''}</span><span class="cp-tlg">${CO.filter(c => c.sector === s && c.logo).slice(0, 5).map(logo).join('')}</span></button>`; };
    let body;
    if (!S.sec && !S.q && !S.cc) body = `<h2 class="cp-h2">Moving today, by sector</h2><div class="cp-rails">${names.slice(0, 6).map(s => `<section><h3>${esc(s)} <button class="cp-lnk" data-sec="${esc(s)}">See all →</button></h3>${top(s).map(c => `<a class="cp-row" href="${link(c)}">${logo(c)}<span><b>${esc(c.name)}</b><small>${flag(c.cc)} ${esc(c.country)}</small></span>${pct(c.q.d)}</a>`).join('')}</section>`).join('')}</div>
      <h2 class="cp-h2">Corporate history</h2><div class="cp-hist">${HI.slice(0, 6).map(e => `<a href="history?id=${e[0]}"><small>${e[1]} · ${esc(e[3])}</small><b>${esc(e[2])}</b></a>`).join('')}</div>`;
    else { const L = list(), cs = cnt.call(null, () => null); const by = {}; for (const c of L) (by[c.country] = by[c.country] || []).push(c);
      body = `<p class="cp-n">${fmt(L.length)} companies${S.sec ? ' in ' + esc(S.sec) : ''}</p>${Object.keys(by).sort((a, b) => by[b].length - by[a].length).slice(0, 12).map(k => `<section class="cp-grp"><h3>${flag(by[k][0].cc)} ${esc(k)} <small>${by[k].length}</small></h3><div class="cp-strip">${by[k].slice(0, 12).map(c => `<a class="cp-mini" href="${link(c)}">${logo(c)}<b>${esc(c.name)}</b>${c.q ? `<span>${price(c.q)} ${pct(c.q.d)}</span>` : `<span class="cp-mut">${esc(c.industry || c.sector || '')}</span>`}${c.tl ? `<em>${c.tl} events</em>` : ''}</a>`).join('')}</div></section>`).join('')}`; }
    return `<header class="cp-hd"><span class="nb-eb">Explore · Companies</span><h1>Discover companies by sector</h1><p>Start from an industry, then narrow down by country. Every company opens with its headquarters map, listings and corporate timeline.</p></header>${filters(true)}<div class="cp-tiles">${names.map(tile).join('')}</div>${body}`; }

  let HI = [];
  function draw() { $('cp').className = 'cp cp-' + S.v; $('cp').innerHTML = `<nav class="cp-sw" aria-label="Design options">${[['a', 'A · Searchable cards'], ['b', 'B · Financial directory'], ['c', 'C · Sector discovery']].map(([k, l]) => `<button data-v="${k}" aria-pressed="${S.v === k}">${l}</button>`).join('')}<span>Design preview · not public</span></nav>` + { a: A, b: B, c: C }[S.v](); }
  document.addEventListener('click', e => { const b = e.target.closest('[data-v],[data-sec],[data-sort],tr[data-href]'); if (!b) return;
    if (b.dataset.v) return set({ v: b.dataset.v }); if (b.dataset.sec != null) return set({ sec: b.dataset.sec }); if (b.dataset.sort) return set({ sort: b.dataset.sort });
    if (b.dataset.href && !e.target.closest('a')) location.href = b.dataset.href; });
  let qt; document.addEventListener('input', e => { if (e.target.id === 'cp-q') { clearTimeout(qt); qt = setTimeout(() => { set({ q: e.target.value }); const q = $('cp-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 200); } });
  document.addEventListener('change', e => { const m = { 'cp-cc': 'cc', 'cp-sec': 'sec', 'cp-sort': 'sort' }[e.target.id]; if (m) set({ [m]: e.target.value }); });
  (async () => {
    read(); $('cp').innerHTML = '<p class="cp-n" style="padding:60px 0">Loading companies…</p>';
    const [cos, mk, hq, ix] = await Promise.all(['data/companies.json', 'assets/globe/markets.json', 'assets/globe/company-hq.json', 'assets/history/index.json'].map(u => fetch(u).then(r => r.json()).catch(() => null)));
    const Q = {}; for (const a of (mk && mk.assets) || []) Q[a.s] = a;
    const H = (hq && hq.companies) || {};
    const TL = {}; if (ix && ix.companies) { const pages = await fetch('assets/history/' + ix.companies.pages).then(r => r.json()).catch(() => ({})); const ent = {}; for (const [s, id] of Object.entries(pages)) ent[id] = s;
      const parts = await Promise.all(ix.find.map(f => fetch('assets/history/' + f.file).then(r => r.json())));
      for (const p of parts) for (const r of p.rows) if (r[5] === 'companies') for (const c of r[8] || []) { const s = ent[c[0]]; if (s) { TL[s] = (TL[s] || 0) + 1; HI.push([r[0], r[1], r[2], c[1]]); } }
      HI.sort((a, b) => a[1] < b[1] ? 1 : -1); }
    CO = Object.values(cos.companies || cos).map(c => { const L = (c.listings || []).find(l => l.tracked) || (c.listings || [])[0] || {}, h = H[L.s] || {}, q = Q[L.s];
      return { slug: c.slug, name: c.name, legal: c.legal_name, country: c.country, cc: c.cc, sector: c.sector, industry: c.industry, public: c.public, logo: c.logo, sym: L.s, ex: L.exchange, q, city: h.hq_city || (c.hq || '').split(',')[0], la: h.hq_lat ?? (q && q.la), lo: h.hq_lon ?? (q && q.lo), tl: TL[c.slug] || 0,
        k: [c.name, c.legal_name, c.country, c.sector, c.industry, L.s, c.hq].join(' ').toLowerCase() }; });
    draw();
  })();
})();
