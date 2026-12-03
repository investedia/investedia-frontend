// Companies page design prototypes (owner, 3 Dec 2026). Shared data loader: real company directory (data/companies.json),
// sourced head offices, per-company news (assets/globe/asset-news.json). Built for 25,000 companies: one pass to build a
// search index, facet counts from that index, and only the rows on screen are rendered (windowed list).
window.CoLab = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  let P = null;
  const load = () => P || (P = Promise.all([get('../data/companies.json'), get('../assets/globe/company-hq.json'), get('../assets/globe/asset-news.json')]).then(([d, hq, news]) => {
    const H = (hq && hq.companies) || {}, N = (news && news.by) || {};
    // 'recent' = the 30 days up to the newest article in the index (the index is refreshed by the news robot)
    let now = 0; for (const k in N) for (const a of N[k]) now = Math.max(now, Date.parse(a.at) || 0); now = now || Date.now();
    const list = (d ? d.companies : []).map(c => {
      const sym = (c.listings[0] || {}).s || '', h = c.listings.map(l => H[l.s]).find(Boolean);
      const arts = c.listings.flatMap(l => N[l.s] || []).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      return { slug: c.slug, name: c.name, legal: c.legal_name || c.name, country: c.country || '', cc: c.cc || '', region: c.region || 'Other', sector: c.sector || 'Other',
        industry: c.industry || '', city: (h && h.hq_city) || (c.hq || '').split(',')[0] || '', ticker: sym, exch: (c.listings[0] || {}).exchange || '', logo: c.logo ? '../' + c.logo : '',
        founded: c.founded || '', arts, week: arts.filter(a => now - Date.parse(a.at) < 30 * 864e5).length, key: norm([c.name, c.legal_name, sym, c.country, c.sector, c.industry].join(' ')) };
    });
    return { list, about: d && d.about };
  }));
  const count = (L, f) => { const m = new Map(); for (const c of L) m.set(f(c), (m.get(f(c)) || 0) + 1); return [...m].sort((a, b) => (a[0] === 'Other') - (b[0] === 'Other') || b[1] - a[1]); };  // 'Other' always last
  const match = (c, q) => !q || q.split(/\s+/).every(t => c.key.includes(t));
  const logo = (c, size = 36) => c.logo ? `<span class="lg" style="width:${size}px;height:${size}px"><img src="${esc(c.logo)}" alt="" loading="lazy" decoding="async"></span>`
    : `<span class="lg mono" style="width:${size}px;height:${size}px;font-size:${Math.round(size * .42)}px">${esc((c.name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 1) || '?')}</span>`;
  const flag = cc => cc ? `<img class="fl" src="../assets/globe/flags/${esc(cc)}.svg" alt="" loading="lazy">` : '';
  const href = c => '../companies/' + encodeURIComponent(c.slug);
  const ago = t => { const m = (Date.now() - Date.parse(t)) / 6e4; return m < 60 ? Math.round(m) + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd'; };
  // windowed list: renders only visible rows of a fixed height (scales to tens of thousands)
  const windowed = (box, rowH, render) => { let items = []; const pad = document.createElement('div'), win = document.createElement('div'); box.innerHTML = ''; box.append(pad); pad.append(win); pad.style.position = 'relative';
    const paint = () => { const top = Math.max(0, box.scrollTop - 200), h = box.clientHeight + 400, i0 = Math.floor(top / rowH), i1 = Math.min(items.length, Math.ceil((top + h) / rowH));
      win.style.transform = `translateY(${i0 * rowH}px)`; win.innerHTML = items.slice(i0, i1).map(render).join(''); };
    box.addEventListener('scroll', () => requestAnimationFrame(paint), { passive: true }); new ResizeObserver(paint).observe(box);
    return { set(L) { items = L; pad.style.height = L.length * rowH + 'px'; box.scrollTop = 0; paint(); } }; };
  return { load, count, match, norm, logo, flag, href, esc, ago, windowed };
})();
