/* Investedia loading system (InvLoad). Self-contained, no dependencies; reuses InvLogoAnim when present.
   Not loaded by any page yet: owner approval pending (tracker, 2 Dec 2026).

   Rules it enforces
   - Nothing appears for fast work: loaders wait SHOW_AFTER ms; work finished before that shows no loader at all.
   - Once shown, a loader stays at least MIN_VISIBLE ms so it never flashes.
   - Progress only moves when a real task finishes (weighted), never on a timer.
   - A hard cap (MAX_WAIT) hands the page over even if a slow, non-essential task is still running.
   - The splash never appears once the page has painted, and it only waits for the first view (fonts, hero text,
     globe start image), never for window load. Call splash() from an inline script at the top of <body>.
   - Reduced motion: no movement, short fades only.

   API
     InvLoad.task(promise, {weight, label})      register real work for the first-visit splash
     InvLoad.splash({concept, mount})            first visit only; concept 'A' (logo) or 'D' (wordmark)
     InvLoad.slot(el, {variant})                 el holds .ld-skel + .ld-real; returns {done()}
     InvLoad.inline(el)                          thin orange line inside el; returns {done()}
     InvLoad.nav(promise)                        top hairline for page/tab changes; resolves with promise
     InvLoad.when(promise, show, hide)           generic delayed show / min-visible hide
*/
(() => {
  const SHOW_AFTER = 150, MIN_VISIBLE = 320, MAX_WAIT = 6000;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const raf2 = f => requestAnimationFrame(() => requestAnimationFrame(f));

  function when(promise, show, hide) {
    let shownAt = 0;
    const t = setTimeout(() => { shownAt = performance.now(); show(); }, SHOW_AFTER);
    const end = () => { clearTimeout(t); if (!shownAt) return; const left = MIN_VISIBLE - (performance.now() - shownAt); setTimeout(hide, Math.max(0, left)); };
    return Promise.resolve(promise).finally(end);
  }

  // ---- first-visit splash -------------------------------------------------
  const tasks = []; let total = 0, doneW = 0, onProg = null;
  function task(p, o = {}) {
    const w = o.weight || 1; total += w;
    const rec = { label: o.label || '', w, p: Promise.resolve(p).catch(() => {}) }; tasks.push(rec);
    Promise.resolve(p).catch(() => {}).finally(() => { doneW += w; onProg?.(doneW / total, rec.label); });
    return p;
  }
  function splash(o = {}) {
    // Never cover a page that has already painted: a splash after first paint only hides content.
    const painted = () => performance.getEntriesByName('first-contentful-paint').length > 0;
    const seen = sessionStorage.getItem('inv-ld-seen');
    sessionStorage.setItem('inv-ld-seen', '1');
    if (seen && !o.force) return Promise.race([Promise.all(tasks.map(t => t.p)), new Promise(r => setTimeout(r, MAX_WAIT))]); // later pages: no splash, contextual states only
    const el = document.createElement('div'); el.className = 'ld-splash'; el.setAttribute('role', 'progressbar'); el.setAttribute('aria-label', 'Loading Investedia');
    const concept = o.concept || 'A';
    el.innerHTML = concept === 'D'
      ? '<div class="ld-stack"><div class="ld-word" aria-hidden="true">Invested<span class="ld-idot">ı</span>a</div><div class="ld-hair"><i></i></div></div>'
      : '<div class="ld-stack"><div class="ld-mark" style="--ila-size:' + (innerWidth < 700 ? 64 : 84) + 'px"></div><div class="ld-hair"><i></i></div></div>';
    const bar = el.querySelector('.ld-hair>i');
    let shown = false, shownAt = 0;
    const show = () => { shown = true; shownAt = performance.now(); (o.mount || document.body).appendChild(el); const m = el.querySelector('.ld-mark'); if (m && window.InvLogoAnim) InvLogoAnim.mount(m, { duration: 1.5 }); };
    const st = setTimeout(() => { if (!painted()) show(); }, SHOW_AFTER);
    onProg = f => { if (bar) bar.style.transform = 'scaleX(' + f.toFixed(3) + ')'; el.setAttribute('aria-valuenow', Math.round(f * 100)); };
    const all = new Promise(res => { const chk = () => (doneW >= total ? res() : setTimeout(chk, 50)); chk(); setTimeout(res, MAX_WAIT); });
    return all.then(() => {
      clearTimeout(st); if (!shown) return;
      const left = MIN_VISIBLE - (performance.now() - shownAt);
      return new Promise(r => setTimeout(() => { el.classList.add('ld-out'); setTimeout(() => { el.remove(); r(); }, reduced() ? 80 : 360); }, Math.max(0, left)));
    });
  }

  // ---- contextual -----------------------------------------------------------
  function slot(el, o = {}) {
    el.classList.add('ld-slot'); const sk = el.querySelector('.ld-skel');
    if (sk && o.variant) sk.classList.add('ld-' + o.variant);
    let t = setTimeout(() => { t = 0; el.dataset.ldShown = performance.now(); }, SHOW_AFTER);
    return { done() {
      const shownAt = +el.dataset.ldShown || 0; if (t) clearTimeout(t);
      const wait = shownAt ? Math.max(0, MIN_VISIBLE - (performance.now() - shownAt)) : 0;
      setTimeout(() => raf2(() => el.classList.add('ld-done')), wait);
    } };
  }
  function inline(el) {
    const l = document.createElement('div'); l.className = 'ld-inline'; l.innerHTML = '<i></i>';
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    el.appendChild(l); let shownAt = 0;
    const t = setTimeout(() => { shownAt = performance.now(); l.classList.add('ld-on'); }, SHOW_AFTER);
    return { done() { clearTimeout(t); const w = shownAt ? Math.max(0, MIN_VISIBLE - (performance.now() - shownAt)) : 0; setTimeout(() => { l.classList.remove('ld-on'); setTimeout(() => l.remove(), 250); }, w); } };
  }
  let top;
  function nav(promise, parts) {
    if (!top) { top = document.createElement('div'); top.className = 'ld-top'; top.innerHTML = '<i></i>'; document.body.appendChild(top); }
    const bar = top.firstChild; bar.style.transition = 'none'; bar.style.transform = 'scaleX(0)';
    // real progress: optional list of sub-promises; otherwise the bar jumps straight to done
    if (parts?.length) { let n = 0; parts.forEach(p => Promise.resolve(p).finally(() => { n++; bar.style.transition = ''; bar.style.transform = 'scaleX(' + (n / (parts.length + 1)) + ')'; })); }
    return when(promise, () => { top.classList.add('ld-on'); }, () => {
      bar.style.transition = ''; bar.style.transform = 'scaleX(1)'; setTimeout(() => top.classList.remove('ld-on'), 300);
    });
  }


  // ---- N1 navigation: top line while the next page is requested (owner pick 2 Dec 2026) -----------------------
  // A multi-page site cannot know the next page's byte progress, so the line travels (no fake percentage).
  // Owner 3 Dec 2026: the line showed on almost every click and could stay on. Now it only appears when the next page
  // is genuinely slow (NAV_SHOW_AFTER), never for a link the page handles itself (preview cards, tabs, filters),
  // and it is removed the moment the page is shown again, the tab is hidden, or after NAV_GIVE_UP.
  const NAV_SHOW_AFTER = 700, NAV_GIVE_UP = 10000;
  function navLinks() {
    let t = 0, g = 0;
    const bar = () => { if (!top) { top = document.createElement('div'); top.className = 'ld-top'; top.innerHTML = '<i></i>'; document.body.appendChild(top); } return top; };
    const reset = () => { clearTimeout(t); clearTimeout(g); t = g = 0; top?.classList.remove('ld-on', 'ld-busy'); };
    document.addEventListener('click', e => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.('a[href]'); if (!a || a.target && a.target !== '_self' || a.hasAttribute('download')) return;
      let u; try { u = new URL(a.href, location.href); } catch (_) { return; }
      if (!/^https?:$/.test(u.protocol) || u.origin !== location.origin || (u.pathname === location.pathname && u.search === location.search)) return;
      reset();
      t = setTimeout(() => {
        // checked when the delay ends, so handlers that ran after this one (bubbling) and cancelled the link count too
        if (e.defaultPrevented || document.visibilityState !== 'visible') return;
        bar().classList.add('ld-on', 'ld-busy');
        g = setTimeout(reset, NAV_GIVE_UP);
      }, NAV_SHOW_AFTER);
    }, true);
    addEventListener('pageshow', reset); addEventListener('pagehide', reset); addEventListener('popstate', reset); addEventListener('hashchange', reset);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') reset(); });
  }

  function auto() {
    navLinks();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();

  window.InvLoad = { task, splash, slot, inline, nav, when, SHOW_AFTER, MIN_VISIBLE };
})();
