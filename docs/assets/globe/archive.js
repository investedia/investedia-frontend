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
      .then(d => d.rows.map(r => ({ id: r[0], h: r[1], c: r[2], t: r[3] * 60000, la: r[4], lo: r[5], p: r[6], n: r[7], s: d.src[r[8]] || '', g: r[9] || '' })))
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
    source: { name: r.s, url: '' }, sources: [{ name: r.s, url: '' }], summary: '', why: '', entities: [], impacts: [], links: [], historical: true });
  window.InvArchive = { meta, range, story, loaded: y => years.has(y) };
})();
