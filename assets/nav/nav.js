/* Investedia navigation layer, deferred part (Visual Direction, 8 Dec 2026). No dependencies; ~3 KB.
   1. Final URLs: links to /page.html (the host answers 308 → /page) and to any address listed in _redirects (e.g. /globe,
      /projects, /markets; the build passes the list in window.__invRedir) are pointed at the final address, so a click costs
      one request instead of two or three. Same pages, same public URLs, nothing for search
      engines changes (canonical URLs and sitemaps are untouched).
   2. Intent prefetch where speculation rules are not supported (desktop Safari, Firefox): when a mouse rests on a link for
      80 ms, the service worker fetches that page's HTML only (never images, data or the globe) and keeps it for 20 s.
      Chromium uses the speculation rules from the page head instead. Never on touch screens (no data spent on pages the
      reader does not open, and no competition with the page they are on), never on Save-Data or a slow connection, only
      after the current page has finished loading, at low priority, one page at a time.
   3. Scroll restoration when the back/forward cache could not keep the page: the position is saved per history entry
      and restored once the page has grown tall enough (pages that build their lists with JavaScript). It jumps, never
      animates (app.css sets scroll-behavior:smooth for in-page links).
   4. Tap feedback: when a link opens another page and that page has not appeared within 120 ms, a thin orange line
      runs along the top edge, so a slow connection never feels like a missed tap. Never shown when a page script handled
      the click itself; removed when the page comes back from the back/forward cache.
*/
(function () {
  if (window.__invNav) return; window.__invNav = 1;
  // pages that build their content while loading: the scripts before this one have run, show the main area (nav.css)
  document.body && document.body.removeAttribute('data-nav-hold');
  var ORIGIN = location.origin;
  // ---- 1. final URLs ----
  function finalUrl(href) {
    var u; try { u = new URL(href, document.baseURI); } catch (e) { return null; }
    if (u.origin !== ORIGIN) return null;
    var p = u.pathname, q = p, search = u.search;
    if (/\/index\.html$/.test(p)) q = p.replace(/index\.html$/, '');
    else if (/\.html$/.test(p) && p.indexOf('/assets/') !== 0) q = p.slice(0, -5);
    // the site's own redirects (_redirects, followed to the end by build.py): go straight to the final address
    var R = window.__invRedir || {}, d = R[q] || R[q.replace(/\/$/, '')];
    if (d) { var i = d.indexOf('?'); q = i < 0 ? d : d.slice(0, i); var dq = i < 0 ? '' : d.slice(i + 1); search = dq ? '?' + dq + (search ? '&' + search.slice(1) : '') : search; }
    return q === p && search === u.search ? null : q + search + u.hash;
  }
  function fix(a) { if (!a.hasAttribute('href') || a.hasAttribute('download') || a.dataset.navKeep !== undefined) return; var f = finalUrl(a.getAttribute('href')); if (f) a.setAttribute('href', f); }
  function fixAll(root) { (root.querySelectorAll ? root.querySelectorAll('a[href]') : []).forEach(fix); if (root.matches && root.matches('a[href]')) fix(root); }
  fixAll(document);
  var queued = [], sched = 0;
  new MutationObserver(function (ms) {
    for (var i = 0; i < ms.length; i++) { var m = ms[i]; if (m.type === 'attributes') queued.push(m.target); else for (var j = 0; j < m.addedNodes.length; j++) if (m.addedNodes[j].nodeType === 1) queued.push(m.addedNodes[j]); }
    if (!sched) sched = requestAnimationFrame(function () { sched = 0; var q = queued; queued = []; q.forEach(fixAll); });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  // a link clicked before the observer caught it
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href]'); if (a) fix(a); }, true);

  // ---- 2. intent prefetch (fallback for browsers without speculation rules) ----
  var spec = window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules');
  var conn = navigator.connection || {}, thrifty = conn.saveData || (conn.effectiveType && conn.effectiveType !== '4g');
  if (!spec && !thrifty && 'serviceWorker' in navigator && matchMedia('(hover:hover) and (pointer:fine)').matches) {
    var last = '', hoverT = 0;
    var want = function (a) {
      if (!a || a.target && a.target !== '_self' || a.hasAttribute('download') || a.dataset.noPrefetch !== undefined) return;
      var u; try { u = new URL(a.href); } catch (e) { return; }
      if (u.origin !== ORIGIN || u.pathname === location.pathname || /^\/(api|admin|studio|profile)\b|\.(json|js|css|png|jpe?g|webp|svg|pdf|zip)$/.test(u.pathname)) return;
      var url = u.origin + u.pathname + u.search; if (url === last) return; last = url;
      var c = navigator.serviceWorker.controller; if (c) c.postMessage({ type: 'inv-prefetch', url: url });
    };
    var ready = document.readyState === 'complete'; if (!ready) addEventListener('load', function () { ready = true; }, { once: true });
    var want0 = want; want = function (a) { if (ready) want0(a); };
    document.addEventListener('mousedown', function (e) { want(e.target.closest && e.target.closest('a[href]')); }, true);
    document.addEventListener('mouseover', function (e) { var a = e.target.closest && e.target.closest('a[href]'); clearTimeout(hoverT); if (a) hoverT = setTimeout(function () { want(a); }, 80); }, true);
  }

  // ---- 3. scroll restoration without the back/forward cache ----
  var KEY = 'inv-scroll:' + location.pathname + location.search;
  addEventListener('pagehide', function () { try { sessionStorage.setItem(KEY, String(Math.round(scrollY))); } catch (e) {} });
  var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  if (nav && nav.type === 'back_forward') {
    var y = 0; try { y = +sessionStorage.getItem(KEY) || 0; } catch (e) {}
    if (y > 80) {
      var t0 = performance.now(), user = false, stop = function () { user = true; };
      addEventListener('wheel', stop, { once: true, passive: true }); addEventListener('touchmove', stop, { once: true, passive: true }); addEventListener('keydown', stop, { once: true });
      (function tryRestore() {
        if (user || Math.abs(scrollY - y) < 4) return;                       // the browser already restored it, or the reader moved
        if (document.documentElement.scrollHeight >= y + innerHeight) { scrollTo({ top: y, behavior: 'instant' }); return; }
        if (performance.now() - t0 < 2500) setTimeout(tryRestore, 60);
      })();
    }
  }

  // ---- 4. tap feedback ----
  var bar = null, barT = 0, barKill = 0;
  function barOff() { clearTimeout(barT); clearTimeout(barKill); if (bar) { bar.remove(); bar = null; } }
  addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]'); if (!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
    var u; try { u = new URL(a.href); } catch (x) { return; }
    if (u.origin !== ORIGIN || (u.pathname === location.pathname && u.search === location.search)) return;   // other site, or a link within this page
    barOff();
    barT = setTimeout(function () {
      bar = document.createElement('div'); bar.className = 'inv-navbar'; bar.setAttribute('aria-hidden', 'true');
      document.documentElement.appendChild(bar);
      barKill = setTimeout(barOff, 10000);                                                                    // a download or an error page: give up
    }, 120);
  });
  addEventListener('pageshow', function (e) { if (e.persisted) barOff(); });
})();
