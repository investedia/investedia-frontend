// Company page · "History" section (owner choice 30 Nov 2026: chart A · toolbar A · event details B).
// Adds itself after "In the news" on company pages that have stored prices. Self-contained: does not change companies.js.
// Prices are stored Yahoo Finance closes (internal use only until licensed data); daily only where stored, never derived.
(function init() {
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', init, { once: true }); return; }
  // Release gate (owner, 30 Nov 2026): hidden on public company pages until released separately.
  // Turn on for everyone with window.INV_FLAGS = { companyHistory: true } (set before this script),
  // or for one browser with ?history=1 (remembered) — ?history=0 turns it off again.
  const qp = new URLSearchParams(location.search).get('history');
  try { if (qp === '1') localStorage.setItem('inv-company-history', '1'); if (qp === '0') localStorage.removeItem('inv-company-history'); } catch (e) {}
  let on = !!(window.INV_FLAGS && window.INV_FLAGS.companyHistory); try { on = on || localStorage.getItem('inv-company-history') === '1'; } catch (e) {}
  if (!on) return;
  const host = document.getElementById('co'); if (!host || !window.IChart) return;
  const slug = (location.pathname.match(/companies\/([a-z0-9-]+)/) || [])[1] || new URLSearchParams(location.search).get('c') || new URLSearchParams(location.search).get('slug');
  if (!slug) return;
  const DAY = 864e5, esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fd = x => new Date(typeof x === 'number' ? x : Date.parse(x)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const pct = v => v == null ? 'n/a' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
  const mv = v => v == null ? '<span class="na">n/a</span>' : Math.abs(v) < .05 ? '<span class="na">↔ 0.0%</span>' : `<span class="${v >= 0 ? 'up' : 'dn'}">${v > 0 ? '↑' : '↓'} ${Math.abs(v).toFixed(1)}%</span>`;
  const utcDay = ts => { const d = new Date(ts * 1000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  const friday = ms => { const d = new Date(ms), wd = (d.getUTCDay() + 6) % 7; return ms + (4 - wd) * DAY; };
  const json = u => fetch(u).then(r => { if (!r.ok) throw Error(u); return r.json(); });
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'assets/research.css'; document.head.appendChild(css);
  json('assets/research/companies.json').then(map => {
    const sym = map[slug]; if (!sym) return;
    Promise.all([json('assets/hist/' + encodeURIComponent(sym) + '.json'), json('assets/research/events.json'), ((/^(localhost|127\.0\.0\.1)$/.test(location.hostname)||new URLSearchParams(location.search).has('internal'))?json('assets/research/private/reaction.json').catch(() => null):null), json('assets/research/private/corp/' + slug + '.json').catch(() => null)]).then(([h, E, R, CORP]) => {
      // internal preview: corporate events from unpublished drafts become plain markers that open the draft (no price reaction claimed)
      const corp = ((CORP && CORP.events) || []).filter(c => c.f !== 'earnings' || c.v);
      // event returns live only in the private (never deployed) file; without it the chart shows prices and no event moves
      E.events.forEach(e => { e.reaction = (R && R.events && R.events[e.id] && R.events[e.id].reaction) || []; });
      const w = (h.weekly || []).filter(x => x[4] != null).map(x => [friday(utcDay(x[0])), x[4]]), d = (h.daily || []).filter(x => x[4] != null).map(x => [utcDay(x[0]), x[4]]);
      if (w.length < 10) return;
      const evs = E.events.filter(e => e.companies.includes(sym) && e.reaction.some(r => r.s === sym));
      const place = () => {
        if (document.getElementById('co-hist')) return true;
        const anchor = host.querySelector('.co2-news') ? host.querySelector('.co2-news').closest('section') : host.querySelector('#co2-news');
        if (!anchor) return false;
        const sec = document.createElement('section'); sec.id = 'co-hist'; sec.className = 'sec co2-sec rs'; sec.setAttribute('aria-label', 'Price history');
        sec.innerHTML = `<div class="sec-head"><div><h2>History</h2><p>Weekly close since ${fd(w[0][0])}${d.length ? `, daily from ${fd(d[0][0])} when zoomed in` : ''}.${evs.length ? ' Dots mark verified events involving this company.' : ''}</p></div></div>
          <div class="bar tb"><div class="seg" id="ch-rg"><span class="thumb"></span>${[['1y', '1Y'], ['3y', '3Y'], ['all', 'All']].map(([k, l]) => `<button type="button" data-k="${k}" class="${k === 'all' ? 'on' : ''}">${l}</button>`).join('')}</div><div class="dates"><span id="ch-d0"></span><i>→</i><span id="ch-d1"></span></div><span class="sp"></span>
          <button type="button" class="icb" data-z="out" aria-label="Zoom out"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button><button type="button" class="icb" data-z="in" aria-label="Zoom in"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" class="icb" data-z="reset" aria-label="Reset zoom"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg></button><button type="button" class="icb" data-z="fs" aria-label="Fullscreen"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></div>
          <div id="ch-chart" style="--ch:${innerWidth < 760 ? 300 : 360}px"></div>
          <div class="expand" id="ch-det"><div></div></div>
          ${evs.length ? `<div class="scroll"><table class="rt"><thead><tr><th scope="col">Verified event</th><th scope="col">Week ending</th><th scope="col">${esc(sym)}</th><th scope="col">vs typical</th><th scope="col">S&amp;P 500</th><th scope="col"></th></tr></thead><tbody>${evs.map(e => { const r = e.reaction.find(r => r.s === sym), s = e.reaction.find(r => r.s === 'SPX'), g = x => (x.pts.find(p => p[0] === 0) || [])[2]; return `<tr><td>${esc(e.title)}</td><td>${fd(r.event_week)}</td><td>${mv(g(r))}</td><td>${Math.abs(r.z)}×</td><td>${mv(g(s))}</td><td><a href="research#event/${e.id}">Open →</a></td></tr>`; }).join('')}</tbody></table></div>
          <div class="obs"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg><span><b>Observed, not proven.</b> Moves are shown next to events in the same week; other news may explain them.</span></div>` : ''}
          <p class="note">Prices: Yahoo Finance closing prices, weekly (daily where stored). Events: Investedia sample catalogue. Not investment advice.</p>`;
        anchor.after(sec);
        const ch = IChart(sec.querySelector('#ch-chart'), {
          label: `${sym} price history`, series: [{ id: sym, name: sym, color: '#EDEDEF', width: 1.5, area: 'rgba(255,255,255,.06)', res: [{ step: '1D', label: 'Daily closes', pts: d, maxSpan: 420 * DAY }, { step: '1W', label: 'Weekly closes', pts: w }] }],
          events: [...evs.map(e => ({ x: Date.parse(e.date), id: e.id, label: e.title })), ...corp.map(c => ({ x: Date.parse(c.d), id: c.id, label: c.t }))], yFormat: v => v === 0 ? '0' : v >= 1000 ? (v / 1000).toFixed(1) + 'k' : v.toFixed(v < 10 ? 2 : 0), endFormat: v => v.toFixed(2), tipFormat: v => v.toFixed(2),
          padR: innerWidth < 760 ? 50 : 60, onView: (a, b) => { sec.querySelector('#ch-d0').textContent = fd(a); sec.querySelector('#ch-d1').textContent = fd(b); },
          onEvent: x => { if (!evs.some(e => e.id === x.id)) { const c = corp.find(c => c.id === x.id); if (c) location.href = 'research.html#event/' + encodeURIComponent(c.id); return; } const e = evs.find(e => e.id === x.id), r = e.reaction.find(r => r.s === sym), box = sec.querySelector('#ch-det'); box.firstElementChild.innerHTML = `<div class="evd"><div><div class="rs-k"><span class="dot"></span>${fd(e.date)}</div><h3>${esc(e.title)}</h3><p>${esc(e.desc)}</p></div><div><div class="kv"><div><small>${esc(sym)}, event week</small>${mv((r.pts.find(p => p[0] === 0) || [])[2])}</div><div><small>4 weeks later</small>${mv((r.pts.find(p => p[0] === 4) || [])[2])}</div><div><small>Measured from</small>Close ${fd(r.base)}</div><div><small>vs typical week</small>${Math.abs(r.z)}×</div></div><div class="links"><a href="research#event/${e.id}">Open the event in Research<small>→</small></a></div></div></div>`; box.classList.add('open'); }
        });
        const last = w[w.length - 1][0], set = k => ch.setView(k === 'all' ? w[0][0] : last - (k === '1y' ? 365 : 1095) * DAY, last);
        const rg = sec.querySelector('#ch-rg'), th = rg.querySelector('.thumb'), mvT = () => { const b = rg.querySelector('.on'); th.style.width = b.offsetWidth + 'px'; th.style.transform = `translateX(${b.offsetLeft - 2}px)`; };
        requestAnimationFrame(mvT); rg.onclick = e => { const b = e.target.closest('button'); if (!b) return; rg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); mvT(); set(b.dataset.k); };
        sec.querySelectorAll('[data-z]').forEach(b => b.onclick = () => ({ in: () => ch.zoom(.6), out: () => ch.zoom(1 / .6), reset: () => ch.reset(), fs: () => ch.fullscreen() })[b.dataset.z]());
        return true;
      };
      if (!place()) { const mo = new MutationObserver(() => { if (place()) mo.disconnect(); }); mo.observe(host, { childList: true, subtree: true }); setTimeout(() => mo.disconnect(), 20000); }
    }).catch(() => {});
  }).catch(() => {});
})();
