/* Investedia loading screen (owner 2 Dec 2026): clean, logo only. Inlined into <head> by build.py so it is on the very
   first frame. First page of a browser session only.
   Sequence: the chart line (the header's "dash" mark) draws, its orange dot appears at the end of the line, then the
   line gives way to the wordmark and the dot glides onto the i and stays there. Dot: 0.17em (Inter's own dot size at this scale), place follows the owner's
   header rule (28 Nov 2026): 0.2em, centred on the stem's ink, a 0.05em gap above the x-height so the dot's top is level with the tall letters.
   Leaves as soon as the page is ready and the animation has finished; never stays longer than 3 s. */
(function () {
  try {
    // Owner 3 Dec 2026: the logo plays on the first visit only. A visit ends after 30 minutes without any page view,
    // so new tabs and quick returns never replay it. (sessionStorage alone replayed it in every new tab.)
    if (window.top !== window) return;
    var now = Date.now(), last = +localStorage.getItem('inv-ld-last') || 0;
    localStorage.setItem('inv-ld-last', String(now));
    if (sessionStorage.getItem('inv-ld-seen') || now - last < 30 * 60 * 1000) return;
    sessionStorage.setItem('inv-ld-seen', '1');
  } catch (e) { return; }
  var D = document, root = D.documentElement, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var t0 = performance.now(), ANIM = reduced ? 0 : 1500, CAP = 3000;
  var el = D.createElement('div'); el.id = 'ldSplash'; el.setAttribute('role', 'progressbar'); el.setAttribute('aria-label', 'Loading Investedia');
  el.innerHTML = '<div class="lds-in"><svg class="lds-mk" viewBox="100 280 860 460" aria-hidden="true"><polyline points="138,688 343,540 505,644 735,414" pathLength="1"/></svg>'
    + '<div class="lds-wm" aria-hidden="true"><span>I</span><span>n</span><span>v</span><span>e</span><span>s</span><span>t</span><span>e</span><span>d</span><span class="lds-i">ı</span><span>a</span></div><i class="lds-dot"></i></div>';
  root.appendChild(el);
  // Stay above dialogs: the sign-in window opens in the browser's top layer, which ignores z-index. Join that layer
  // and move back to its top whenever another dialog or popover opens while the logo plays.
  var top = function () { try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); } catch (e) {} };
  if (el.showPopover) { el.setAttribute('popover', 'manual'); top();
    var mo = new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) { var t = ms[i].target; if (t !== el && (t.open || (t.matches && t.matches(':popover-open')))) { top(); break; } } });
    mo.observe(D, { subtree: true, attributes: true, attributeFilter: ['open', 'popover'] });
    D.addEventListener('toggle', function (e) { if (e.target !== el && e.newState === 'open') top(); }, true);
  }

  function layout() {
    var wm = el.querySelector('.lds-wm'), wi = el.querySelector('.lds-i'), dot = el.querySelector('.lds-dot'), mk = el.querySelector('.lds-mk'), box = el.querySelector('.lds-in');
    var cs = getComputedStyle(wi), fs = parseFloat(cs.fontSize), d = Math.max(5, fs * .17); /* close to Inter's own dot at this size */
    var cx = D.createElement('canvas').getContext('2d'); cx.font = cs.fontWeight + ' ' + fs + 'px ' + cs.fontFamily;
    var m = cx.measureText('ı'), xh = m.actualBoundingBoxAscent || fs * .55, ink = (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) || fs * .1;
    wi.style.transform = 'none'; var B = box.getBoundingClientRect(), W = wi.getBoundingClientRect(); wi.style.transform = '';  // the i at rest (letters start 0.12em lower)
    // baseline from the font's own metrics (line-height 1: half-leading split evenly), matches the rendered pixels
    var fa = m.fontBoundingBoxAscent || fs * .96875, fd = m.fontBoundingBoxDescent || fs * .2421875;
    var base = (W.top - B.top) + (fs - (fa + fd)) / 2 + fa;
    var ix = W.left - B.left + (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, iy = base - xh - fs * .05 - d / 2;  /* 0.05em gap: dot top level with the tall letters, as in Inter's own i */  // final dot centre
    // the mark, centred on the wordmark, about two cap heights tall
    var mh = fs * 1.3, mw = mh * 860 / 460, mx = (B.width - mw) / 2, my = (base - fs * .36) - mh / 2;
    mk.style.cssText = 'left:' + mx + 'px;top:' + my + 'px;width:' + mw + 'px;height:' + mh + 'px';
    var sx = mx + mw * 750 / 860, sy = my + mh * 40 / 460, sd = mw * 166 / 860;  // dot of the mark
    dot.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (ix - d / 2) + 'px;top:' + (iy - d / 2) + 'px;'
      + '--fx:' + (sx - ix) + 'px;--fy:' + (sy - iy) + 'px;--fs:' + (sd / d);
    el.classList.add(reduced ? 'lds-end' : 'lds-go');
  }
  // Measure only with Inter itself (a fallback font has a different x-height and stem). If Inter is late (>450 ms),
  // start anyway and measure again the moment it arrives, so the dot always ends centred on the i.
  var started = false, fontOK = false;
  function start() { if (started) return; started = true; try { layout(); } catch (e) { el.classList.add('lds-end'); } }
  function fontReady() { fontOK = true; if (started) { try { layout(); } catch (e) {} } else start(); }
  if (D.fonts && D.fonts.load) { D.fonts.load('600 48px Inter').then(function () { return D.fonts.ready; }).then(fontReady, start); setTimeout(start, 450); } else setTimeout(start, 0);

  var gone = false;
  function leave() {
    if (gone) return; gone = true;
    var wait = Math.max(0, ANIM - (performance.now() - t0));
    setTimeout(function () { el.classList.add('lds-out'); setTimeout(function () { if (typeof mo !== "undefined") mo.disconnect(); el.remove(); }, 380); }, wait);
  }
  if (D.readyState === 'complete' || D.readyState === 'interactive') leave(); else D.addEventListener('DOMContentLoaded', leave);
  setTimeout(function () { gone = false; leave(); }, CAP);
})();
