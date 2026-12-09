/* Globe page archive (preview, owner 8 Dec 2026: "include history in just the globe page").
   Every published article with a place, 2000 to now, loaded one year at a time when the timeline reaches it.
   Shared by the Globe app (assets/globe/app.html) and its embedded globes, so a year is fetched once.
   The homepage globe never loads this file. One library: articles carry no news/history label. */
(() => {
  if (window.InvArchive) return;
  const BASE = new URL('archive/', document.currentScript ? document.currentScript.src : location.href).href;
  let metaP = null; const years = new Map();
  const meta = () => metaP || (metaP = fetch(BASE + 'meta.json').then(r => { if (!r.ok) throw Error('archive'); return r.json(); }).catch(e => { metaP = null; throw e; }));
  function year(y) {
    if (!years.has(y)) years.set(y, fetch(BASE + y + '.json').then(r => r.status === 404 ? { rows: [], src: [] } : r.ok ? r.json() : Promise.reject(Error('archive')))
      .then(d => d.rows.map(r => ({ id: r[0], h: r[1], c: r[2], t: r[3] * 60000, la: r[4], lo: r[5], p: r[6], n: r[7], s: d.src[r[8]] || '', g: r[9] || '', f: r[10] || '' })))
      .catch(e => { years.delete(y); throw e; }));
    return years.get(y);
  }
  // articles published between a and b (ms), oldest first
  async function range(a, b) {
    const m = await meta(), y0 = Math.max(new Date(a).getUTCFullYear(), new Date(m.first * 60000).getUTCFullYear()), y1 = Math.min(new Date(b).getUTCFullYear(), new Date(m.last * 60000).getUTCFullYear());
    const out = []; for (const rows of await Promise.all(Array.from({ length: Math.max(0, y1 - y0 + 1) }, (_, i) => year(y0 + i)))) for (const r of rows) if (r.t >= a && r.t <= b) out.push(r);
    return out;
  }
  // the same article in the shape the globe and the feed already use for dated articles
  const story = r => ({ id: r.id, headline: r.h, published_at: new Date(r.t).toISOString(), category: r.c, importance: 1,
    location: { place: r.p, country: r.n, lat: r.la, lon: r.lo, region: r.g }, market_moving: false,
    source: { name: r.s, url: '' }, sources: [{ name: r.s, url: '' }], summary: '', why: '', entities: [], impacts: [], links: [], historical: true, full: r.f });

  /* Owner 8 Dec 2026 ("do 1": more depth for past articles): the full published version of a past article, loaded when it is opened.
     Nothing new is written: history articles come from assets/history (summary, paragraphs, context, background, chart, companies,
     assets, related articles, sources); older news from assets/globe/library-days or library (summary, why it matters, entities, source).
     Places for the article→asset lines come only from real coordinates: listed assets in markets.json (exchange city) and company
     headquarters in company-hq.json (Wikidata). Assets without a place (GDP, a commodity price) get no line. */
  const ROOT = new URL('../', BASE).href, cache = new Map();
  const get = u => { if (!cache.has(u)) cache.set(u, fetch(u).then(r => r.ok ? r.json() : null).catch(() => null)); return cache.get(u); };
  const places = () => Promise.all([get(ROOT + 'markets.json'), get(ROOT + 'company-hq.json')]).then(([m, hq]) => {
    const A = new Map(); for (const a of (Array.isArray(m) ? m : (m && m.assets) || [])) if (a && a.s && Number.isFinite(a.la) && Number.isFinite(a.lo)) A.set(String(a.s).toUpperCase(), a);
    return { A, H: (hq && hq.companies) || {} }; });
  const ok = (la, lo) => Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
  const day = (t, k) => new Date(Math.floor(t / 864e5) * 864e5 + k * 864e5).toISOString().slice(0, 10);
  async function historyArticle(id, f) {
    const idx = await get(ROOT + '../history/index.json'); if (!idx || !idx.articles) return null;
    const look = async i => { const e = idx.articles[i]; if (!e) return null; const d = await get(ROOT + '../history/' + e.file); return d && (d.rows || []).find(x => x.id === id) || null; };
    let a = /^h\d+$/.test(f) ? await look(+f.slice(1)) : null;
    if (!a) { const y = id && cacheYear.get(id); for (let i = 0; !a && i < idx.articles.length; i++) if (!y || idx.articles[i].key === y) a = await look(i); }  // shard moved after a rebuild
    return a;
  }
  const cacheYear = new Map();
  /* Policy-rate charts store only the months when the rate changed. Draw them as the month-end series they are labelled as:
     each month carries the last known rate, from 6 months before the article's month to 5 after, and never past the last stored point. */
  const mIdx = m => { const [y, n] = String(m).split('-').map(Number); return y * 12 + n - 1 }, mStr = i => Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0');
  function chartPoints(ch) {
    if (ch.kind !== 'policy-rate' || !/^\d{4}-\d{2}$/.test(ch.event_month || '')) return ch.points;
    const P = ch.points.filter(p => /^\d{4}-\d{2}/.test(p[0]) && Number.isFinite(+p[1])).map(p => [mIdx(p[0]), +p[1]]).sort((a, b) => a[0] - b[0]); if (P.length < 2) return ch.points;
    const e = mIdx(ch.event_month), out = []; let j = 0, last = null;
    for (let m = P[0][0]; m <= P[P.length - 1][0]; m++) { while (j < P.length && P[j][0] <= m) last = P[j++][1]; if (m >= e - 6 && m <= e + 5) out.push([mStr(m), last]); }
    return out.length > 1 ? out : ch.points;
  }
  /* Charts on hold: their drawn months disagree with the source they cite (assets/globe/archive/chart-holds.json). The article stays, without the chart. */
  /* Fail closed (owner, 9 Dec 2026): until the hold list has loaded and parsed, no policy-rate chart is drawn, so a network error,
     a 404 or bad JSON can never show a held chart. A failed load is retried at most once a minute. */
  let held = null, heldAt = 0, heldP = null;
  const loadHeld = () => {
    if (held || (heldP && Date.now() - heldAt < 6e4)) return heldP; heldAt = Date.now();
    // A load that takes longer than 8 s is abandoned, so a stalled request can't hold the card open (and still shows no policy chart).
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), 8000);
    return heldP = fetch(ROOT + 'archive/chart-holds.json', ctl ? { cache: 'no-cache', signal: ctl.signal } : { cache: 'no-cache' })
      .then(r => r.ok ? r.json() : null)
      .then(h => { if (h && Array.isArray(h.ids) && h.ids.every(x => typeof x === 'string')) held = new Set(h.ids); }, () => {})
      .then(() => { if (timer) clearTimeout(timer); });
  };
  const isPolicy = ch => !!ch && (ch.kind === 'policy-rate' || /WS_CBPOL/.test(ch.url || ''));
  async function detail(s) {
    await loadHeld();
    if (!s || !s.historical) return null; if (s._detail) return s._detail;
    const f = s.full || '', t = Date.parse(s.published_at); cacheYear.set(s.id, String(new Date(t).getUTCFullYear()));
    const P = places(); let out = null;
    if (f[0] === 'h' || /^h[0-9a-f]{10}$/.test(s.id)) {
      const a = await historyArticle(s.id, f); if (!a) return null;
      const { A, H } = await P, ch = a.chart || (a.macro_charts || [])[0], body = (a.body || []).filter(p => p && p !== a.summary);
      const links = [];
      for (const c of a.companies || []) { const h = c.ticker && H[c.ticker]; links.push({ name: c.name, href: c.page ? '/companies/' + encodeURIComponent(c.page) + '.html' : '', la: h && h.hq_lat, lo: h && h.hq_lon, kind: 'company' }); }
      for (const x of a.assets || []) { const id = String((x && x.id) || x || ''), m = A.get(id.split(':').pop().toUpperCase()); if (m) links.push({ name: m.n, la: m.la, lo: m.lo, kind: 'asset' }); }
      out = { kind: 'history', summary: a.summary || '', paragraphs: body.slice(0, 3), context: a.context && a.context.text || '', background: a.background && a.background.text || '',
        chart: !(held ? held.has(s.id) : isPolicy(ch)) && ch && Array.isArray(ch.points) && ch.points.length > 1 ? { title: ch.title || '', unit: ch.unit || '', points: chartPoints(ch), event: String(ch.event_month || ch.event_year || ''), credit: ch.credit || '' } : null,
        holds: held ? 'checked' : 'unconfirmed',
        related: (a.related || []).slice(0, 4).map(r => ({ id: r.id, date: r.date, headline: r.headline })),
        sources: (a.sources || []).filter(x => x && x.name).map(x => ({ name: x.name, url: /^https?:\/\//.test(x.url || '') ? x.url : '' })),
        attribution: a.attribution || '', ai: a.ai_written ? (a.disclosure || 'Prepared with AI assistance using cited source data.') : '',
        links: links.filter((l, i, L) => L.findIndex(z => z.name === l.name) === i), href: '/history?id=' + encodeURIComponent(s.id) };
    } else {
      let a = null;
      if (f === 'L') a = await get(ROOT + 'library/' + encodeURIComponent(s.id) + '.json');
      if (!a) { const k = /^d-?\d+$/.test(f) ? +f.slice(1) : 0; for (const kk of [k, 0, -1, 1]) { const b = await get(ROOT + 'library-days/' + day(t, kk) + '.json'); if (b && b[s.id]) { a = b[s.id]; break; } } }
      if (!a) a = await get(ROOT + 'library/' + encodeURIComponent(s.id) + '.json');
      if (!a) return null;
      const { A, H } = await P, links = [];
      for (const e of a.entities || []) { const x = e.asset || {}, m = x.px && A.get(String(x.px).toUpperCase()), h = e.ticker && H[e.ticker];
        const la = ok(x.la, x.lo) ? x.la : m ? m.la : h && h.hq_lat, lo = ok(x.la, x.lo) ? x.lo : m ? m.lo : h && h.hq_lon;
        links.push({ name: e.name, la, lo, kind: e.kind || 'company' }); }
      out = { kind: 'news', summary: a.summary || '', why: a.why || '', paragraphs: [], context: '', background: '', chart: null, related: [],
        sources: (a.sources && a.sources.length ? a.sources : a.source ? [a.source] : []).filter(x => x && x.name).map(x => ({ name: x.name, url: /^https?:\/\//.test(x.url || '') ? x.url : '' })),
        attribution: '', ai: '',  // live news cards carry no AI line either
        links: links.filter((l, i, L) => l.name && L.findIndex(z => z.name === l.name) === i), href: '/story?id=' + encodeURIComponent(s.id) };
    }
    out.links = out.links.slice(0, 6).map(l => ({ ...l, place: ok(l.la, l.lo) }));
    s._detail = out; return out;
  }
  window.InvArchive = { meta, range, story, detail, loaded: y => years.has(y) };
})();
