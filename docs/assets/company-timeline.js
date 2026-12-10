// Company page · "Corporate history" (internal preview). Reads assets/research/private/corp/<slug>.json, which only exists in local
// builds (git-ignored, never deployed): unpublished historical drafts for this company — annual results, acquisitions, IPO,
// bankruptcy/restructuring and international expansion — each linked to its Historical Explorer draft. Nothing renders without the file.
(function init() {
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init, { once: true }); return; }
  const host = document.getElementById('co'); if (!host) return;
  const slug = (location.pathname.match(/companies\/([a-z0-9-]+)/) || [])[1] || new URLSearchParams(location.search).get('c') || new URLSearchParams(location.search).get('slug');
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fd = d => new Date(Date.parse(d + 'T00:00:00Z')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const FAM = { earnings: 'Results', acquisition: 'Acquisition', ipo: 'IPO', bankruptcy: 'Bankruptcy', restructuring: 'Restructuring', expansion: 'Expansion' };
  // Release 2 (3 Dec 2026): published timeline from the public history bundle (assets/history, ledger-published batches only).
  const PFAM = { earnings: 'earnings', annual_results: 'earnings', quarterly_results: 'earnings', acquisition: 'acquisition', ipo: 'ipo', listing: 'ipo', bankruptcy: 'bankruptcy', restructuring: 'restructuring' };
  const get = path => fetch('assets/history/' + path).then(r => r.ok ? r.json() : null).catch(() => null);
  const pub = async slug => {
    const [index, relationships] = await Promise.all([get('index.json'), get('relationships/companies.json')]);
    const companies = index?.companies;
    const pages = companies?.pages && await get(companies.pages);
    const id = pages?.[slug] || relationships?.pages?.[slug];
    if (!id) return null;
    const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(id));
    const file = companies?.buckets[(new Uint8Array(hash)[0] >> 4).toString(16)];
    const bucket = file && await get(file);
    const events = new Map((bucket?.[id]?.events || []).map(([d, id, t, type]) =>
      [id, { d, id, t, f: PFAM[type] || type, v: true }]));
    for (const event of relationships?.events?.[id] || []) {
      if (!events.has(event.id)) {
        events.set(event.id, { d: event.date, id: event.id, t: event.title, f: PFAM[event.type] || event.type, v: true });
      }
    }
    return { pub: true, events: [...events.values()] };
  };
  const big = (v, u) => { const a = Math.abs(v), s = v < 0 ? '−' : '', sym = { USD: '$', BRL: 'R$', EUR: '€', GBP: '£', JPY: '¥', CNY: 'CN¥' }[u] || (u + ' ');
    return a >= 1e12 ? `${s}${sym}${(a / 1e12).toFixed(2)}tn` : a >= 1e9 ? `${s}${sym}${(a / 1e9).toFixed(1)}bn` : `${s}${sym}${(a / 1e6).toFixed(0)}m`; };
  ((/^(localhost|127\.0\.0\.1)$/.test(location.hostname)||new URLSearchParams(location.search).has('internal'))?fetch('assets/research/private/corp/' + slug + '.json').then(r => r.ok ? r.json() : null).catch(() => null):Promise.resolve(null)).then(d => d || pub(slug)).then(d => {
    if (!d || !(d.events || []).length) return;
    if (!document.querySelector('link[href^="assets/research.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assets/research.css'; document.head.append(l); }
    const ev = d.events.slice().sort((a, b) => b.d.localeCompare(a.d));
    // results series: one bar per fiscal year, values as first reported in that year's filing
    const fy = new Map();
    if (d.series && d.series.years) d.series.years.forEach(y => fy.set(y.fy, { fy: y.fy, rev: [null, y.rev], ni: y.ni == null ? null : [null, y.ni], unit: d.series.unit }));
    else ev.filter(e => e.fig && e.fig.rev).forEach(e => { fy.set(e.fig.fy, e.fig); });
    const years = [...fy.keys()].sort(), unit = years.length ? fy.get(years[years.length - 1]).unit : null, same = years.filter(y => fy.get(y).unit === unit);
    let chart = '';
    if (same.length >= 2) {
      const W = 640, H = 150, mn = 0, pad = 26, mx = Math.max(...same.map(y => Math.max(fy.get(y).rev[1], Math.abs(fy.get(y).ni ? fy.get(y).ni[1] : 0)))), bw = Math.min(46, (W - pad * 2) / same.length * .62);
      const x = i => pad + (i + .5) * (W - pad * 2) / same.length, yv = v => H - 22 - (Math.max(0, v) / mx) * (H - 44);
      chart = `<div class="tl-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue and net profit by fiscal year">${same.map((y, i) => { const f = fy.get(y), r = f.rev[1], n = f.ni ? f.ni[1] : null;
        return `<rect x="${x(i) - bw / 2}" y="${yv(r)}" width="${bw * .62}" height="${H - 22 - yv(r)}" rx="3" fill="rgba(255,255,255,.22)"><title>${esc(y)} revenue ${esc(big(r, f.unit))}</title></rect>`
          + (n != null ? `<rect x="${x(i) - bw / 2 + bw * .66}" y="${n >= 0 ? yv(n) : H - 22}" width="${bw * .34}" height="${Math.max(2, Math.abs(H - 22 - yv(Math.abs(n))))}" rx="2" fill="${n >= 0 ? '#FF7A1A' : '#E5544B'}"><title>${esc(y)} net ${n >= 0 ? 'profit' : 'loss'} ${esc(big(n, f.unit))}</title></rect>` : '')
          + `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#71717a" font-family="Inter,system-ui">${esc(String(y).slice(-4))}</text>`; }).join('')}</svg>
        <div class="lg"><span><i style="background:rgba(255,255,255,.4)"></i>Revenue</span><span><i style="background:#FF7A1A"></i>Net profit</span><span><i style="background:#E5544B"></i>Net loss</span><span class="t-sm">${esc(d.series ? 'Fiscal years, as most recently reported in SEC filings' : 'As first reported in each annual filing')}, ${esc(unit)}</span></div></div>`;
    }
    const place = () => {
      if (document.getElementById('co-timeline')) return;
      const s = document.createElement('section'); s.id = 'co-timeline'; s.className = 'sec co2-sec rs co-tl'; s.setAttribute('aria-label', 'Corporate history');
      s.innerHTML = `<div class="sec-head"><div><h2>Corporate history</h2><p>${ev.length} dated events${d.pub ? ' from published historical articles.' : ' from company filings. <span class="warn">Internal preview · unpublished drafts</span>'}</p></div></div>${chart}
        <ol class="tl">${ev.map(e => `<li class="tl-${esc(e.f)}"><span class="tl-dot"></span><div><small>${esc(fd(e.d))} · <em>${esc(FAM[e.f] || e.f)}</em>${e.v ? '' : ' · <span class="warn">review</span>'}</small><a href="${d.pub ? 'history?id=' : 'research.html#event/'}${encodeURIComponent(e.id)}">${esc(e.t)}</a></div></li>`).join('')}</ol>
        <p class="note">${d.pub ? 'Each event links to its historical article with sources and credit line.' : 'Sources: company filings with the SEC (US) and CVM (Brazil); each event links to its Historical Explorer draft with the filing.'} Not investment advice.</p>`;
      (document.getElementById('co-hist') || document.getElementById('co-hist-ev'))?.after(s) || host.append(s);
    };
    if (host.children.length > 1) place(); else { const mo = new MutationObserver(() => { if (host.children.length > 1) { mo.disconnect(); place(); } }); mo.observe(host, { childList: true }); setTimeout(() => { mo.disconnect(); place(); }, 8000); }
  });
})();
