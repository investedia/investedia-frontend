// Investedia app: offline support and instant repeat visits.
// Pages and market data: network first, saved copy when offline. Code, images, fonts: saved copy first, refreshed in the background.
const VERSION = '__VERSION__', CACHE = 'inv-' + VERSION;
// Clean URLs: the host now redirects /page.html to /page (308). A redirected response must never be cached or served for a
// navigation (Safari refuses it: "Response served by service worker has redirections"), so only final URLs are listed here.
const CORE = ['/', '/dashboard', '/markets', '/watchlist', 'assets/app.css', 'assets/ui.js', 'assets/mock.js', 'assets/quotes.js', 'assets/profiles.js', 'assets/favicon.svg', 'assets/app/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('inv-') && k !== CACHE).map(k => caches.delete(k))))
  // navigation preload (8 Dec 2026): the page request starts while the worker wakes up, instead of after it
  .then(() => self.registration.navigationPreload && self.registration.navigationPreload.enable().catch(() => {}))
  .then(() => self.clients.claim())); });

// Intent prefetch for browsers without speculation rules (assets/nav/nav.js): the page's HTML only, kept 20 s, at most 4.
const PREFETCH = new Map(), PREFETCH_TTL = 20000;
self.addEventListener('message', e => {
  const d = e.data || {}; if (d.type !== 'inv-prefetch' || typeof d.url !== 'string') return;
  let u; try { u = new URL(d.url); } catch { return; } if (u.origin !== location.origin) return;
  const key = u.origin + u.pathname + u.search, hit = PREFETCH.get(key); if (hit && Date.now() - hit.t < PREFETCH_TTL) return;
  while (PREFETCH.size >= 4) PREFETCH.delete(PREFETCH.keys().next().value);
  const p = fetch(key, { credentials: 'same-origin', cache: 'no-cache', priority: 'low', headers: { 'Sec-Purpose': 'prefetch' } }).then(r => (r.ok && !r.redirected && r.type === 'basic') ? r : null).catch(() => null);
  const hit2 = { t: Date.now(), p, done: false }; p.then(() => { hit2.done = true; });
  PREFETCH.set(key, hit2); e.waitUntil && e.waitUntil(p);
});
async function takePrefetch(req) {
  const u = new URL(req.url), key = u.origin + u.pathname + u.search, hit = PREFETCH.get(key); if (!hit) return null;
  PREFETCH.delete(key); if (Date.now() - hit.t > PREFETCH_TTL) return null;
  if (!hit.done) return null;   // still on its way (low priority, may be starved by the page's own downloads): load normally instead
  return (await hit.p) || null;
}

const isData = u => /\/assets\/(quotes\.js|intraday\.json|news\.js|hist\/|news\/|globe\/(archive\/)?[^/]+\.(json|html)|calendar-live\.json)/.test(u.pathname); // news, globe page and data JSON: network first, never stale-while-revalidate
async function networkFirst(req, fallback, event) {
  const c = await caches.open(CACHE);
  try {
    let r = event && req.mode === 'navigate' ? (await takePrefetch(req)) || (await (event.preloadResponse || Promise.resolve(null)).catch(() => null)) : null;
    if (r && (r.type === 'opaqueredirect' || r.redirected)) return r;  // a redirect from the preload: let the browser follow it; never cache it
    if (!r) { try { r = await fetch(req, { cache: 'no-cache' }); } catch { await new Promise(t => setTimeout(t, 600)); r = await fetch(req, { cache: 'no-cache' }); } }  // one retry: a short mobile network drop should not show an offline copy
    if (r.redirected) return req.mode === 'navigate' ? Response.redirect(r.url, 302) : r;  // let the browser follow it; never cache it
    if (r.ok) c.put(req, r.clone()); return r;
  }
  catch {
    // Never put the homepage inside an embedded frame (owner 22 Nov 2026: the homepage globe showed a second copy of the homepage)
    const hit = (await c.match(req, { ignoreSearch: true })) || (fallback && req.destination !== 'iframe' && req.destination !== 'frame' && await c.match(fallback));
    return hit && !hit.redirected ? hit : Response.error();
  }
}
// news.js and quotes.js are loaded by every page. A copy saved in the last 5 minutes is used at once and refreshed in the
// background, so moving between pages does not wait for them; older copies still go network first.
const isShared = u => /^\/assets\/(news|quotes)\.js$/.test(u.pathname), FRESH_MS = 5 * 60 * 1000;
async function freshOrNetwork(req, event) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  const at = hit && +hit.headers.get('x-inv-saved');
  const refresh = () => fetch(req, { cache: 'no-cache' }).then(async r => {
    if (r.ok && !r.redirected) { const b = await r.clone().blob(), h = new Headers(r.headers); h.set('x-inv-saved', String(Date.now())); await c.put(req, new Response(b, { status: r.status, statusText: r.statusText, headers: h })); }
    return r; });
  if (hit && at && Date.now() - at < FRESH_MS) { event.waitUntil(refresh().catch(() => {})); return hit; }
  try { return await refresh(); } catch { return hit || Response.error(); }
}
async function staleWhileRevalidate(req) {
  const c = await caches.open(CACHE), hit = await c.match(req);
  const net = fetch(req).then(r => { if ((r.ok || r.type === 'opaque') && !r.redirected) c.put(req, r.clone()); return r; }).catch(() => hit);
  return hit || net;
}
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === location.origin) {
    // Licence withdrawals must take effect even when an older archive response was cached.
    if (/^\/(history(?:\.html)?(?:\/|$)|assets\/(history|seo-history)\/)/.test(u.pathname)) {
      return e.respondWith(fetch(req, { cache: 'no-cache' }));
    }
    // Search uses content-hashed files and the HTTP cache; keep its large shards out of offline precaching.
    if (/\/assets\/search\//.test(u.pathname)) return;
    if (req.mode === 'navigate') return e.respondWith(networkFirst(req, '/', e));
    if (isShared(u)) return e.respondWith(freshOrNetwork(req, e));
    if (isData(u)) return e.respondWith(networkFirst(req));
    return e.respondWith(staleWhileRevalidate(req));
  }
  // Optional third-party responses are never persisted in the offline cache.
});
// Push alerts (12 Nov 2026): show the notification the news service sent; tapping it opens the article.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch {}
  const title = d.title || 'Investedia', opts = { body: d.body || '', tag: d.tag || 'inv-alert', icon: '/assets/app/icon-192.png', badge: '/assets/app/icon-192.png', data: { url: d.url || '/' } };
  e.waitUntil(self.registration.showNotification(title, opts));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => { for (const c of cs) if (c.url === url && 'focus' in c) return c.focus(); return self.clients.openWindow(url); }));
});

