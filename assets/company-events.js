// Company page → Historical Explorer: list public historical events that name this company (no prices; public files only).
(function init() {
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init, { once: true }); return; }
  const host = document.getElementById('co'); if (!host) return;
  const slug = (location.pathname.match(/companies\/([a-z0-9-]+)/) || [])[1] || new URLSearchParams(location.search).get('c') || new URLSearchParams(location.search).get('slug');
  if (!slug) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fd = d => new Date(Date.parse(d + 'T00:00:00Z')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const json = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  Promise.all([json('assets/research/companies.json'), json('assets/research/events.json'), json('assets/research/verified-events.json')]).then(([map, E, V]) => {
    const sym = map && map[slug]; if (!sym) return;
    const ev = [...((E && E.events) || []).map(e => ({ id: e.id, t: e.title, d: e.date, cos: e.companies || [] })),
                ...((Array.isArray(V) ? V : (V && V.events) || [])).map(e => ({ id: e.event_id, t: e.title, d: e.date, cos: e.companies || [] }))]
      .filter(e => e.id && e.cos.some(c => (typeof c === 'string' ? c : c.ticker || c.symbol) === sym)).sort((a, b) => b.d.localeCompare(a.d));
    if (!ev.length) return;
    if (!document.querySelector('link[href^="assets/research.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'assets/research.css'; document.head.append(l); }
    const place = () => {
      if (document.getElementById('co-hist-ev')) return;
      const s = document.createElement('section'); s.id = 'co-hist-ev'; s.className = 'co-hist-ev'; s.setAttribute('aria-label', 'Historical events');
      s.innerHTML = '<h2>Historical events</h2>' + ev.slice(0, 8).map(e => `<a href="research.html#event/${encodeURIComponent(e.id)}"><small>${esc(fd(e.d))}</small><b>${esc(e.t)}</b></a>`).join('')
        + '<a class="more" href="research.html">Open Historical Explorer →</a>';
      host.append(s);
    };
    if (host.children.length > 1) place(); else { const mo = new MutationObserver(() => { if (host.children.length > 1) { mo.disconnect(); place(); } }); mo.observe(host, { childList: true }); setTimeout(() => { mo.disconnect(); place(); }, 8000); }
  });
})();
