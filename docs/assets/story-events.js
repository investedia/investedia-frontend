// Article page → Historical Explorer: if this article belongs to a public historical event, link to that event.
// Uses only the public file assets/research/events.json (no prices, no unpublished drafts).
(() => {
  const id = new URLSearchParams(location.search).get('id'), sp = document.getElementById('sp');
  if (!id || !sp) return;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fd = d => { const t = Date.parse(d + 'T00:00:00Z'); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''; };
  fetch('assets/research/events.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(d => {
    const hits = (d?.events || []).filter(e => (e.articles || []).some(a => a.id === id));
    if (!hits.length || document.getElementById('sp-hist')) return;
    const box = document.createElement('section');
    box.id = 'sp-hist'; box.className = 'sp-hist'; box.setAttribute('aria-label', 'Historical event');
    box.innerHTML = `<h2>Part of a historical event</h2>` + hits.map(e =>
      `<a href="research.html#event/${encodeURIComponent(e.id)}"><small>${esc(fd(e.date))} · ${esc(e.type || '')}</small><b>${esc(e.title)}</b><span>Open in Historical Explorer →</span></a>`).join('');
    sp.after(box);
  }).catch(() => {});
})();
