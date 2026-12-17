// two lines exactly: shrink the title until the longer line fits next to the globe (PC) or the screen (phone)
function fitTitle() { const h = hnTitle, lim = innerWidth > 900 ? 540 : Math.min(document.documentElement.clientWidth, innerWidth) - 48;
  for (let f = 60; f >= 22; f--) { h.style.fontSize = f + 'px'; if (Math.max(...[...h.children].map(c => c.offsetWidth)) <= lim) break; } }
/* owner 24 Nov 2026: a real phone always counts as a phone, even while an in-app browser briefly reports a desktop width */
const isPhone = () => innerWidth <= 900 || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 600);
document.querySelector('.hn-hero').classList.add('hv-a');
// phone: the globe is centred exactly in the free space between the search bar and the news ticker (side to side and top to bottom), a little smaller than the screen width
function globeParams() {
  if (!isPhone()) return 'cx=.70&cy=.5&r=.44';  // owner 29 Nov 2026: the whole globe is visible (was r=.56, option F of 28 Nov, cut off at the bottom); zoom with +/− or the wheel
  return 'cx=.5&cy=.5&r=.47';  // owner 27 Nov 2026: phone globe has a fixed square frame and a fixed place, so it never jumps while the page loads  // owner 27 Nov 2026 (V2): text on the left, globe on the right
  const hr = document.querySelector('.hn-hero').getBoundingClientRect(), s = document.querySelector('.hn-search').getBoundingClientRect(), t = (document.querySelector('.hn-explore') || document.querySelector('.hn-tick')).getBoundingClientRect();
  const pop = document.querySelector('.hn-pop'), sb = pop ? Math.max(s.bottom, pop.getBoundingClientRect().bottom) : s.bottom;
  const top = sb - hr.top, bot = t.top - hr.top, mid = (top + bot) / 2, free = bot - top, W = hr.width, base = Math.min(W, hr.height);
  const radius = Math.min(W * .42, free / 2 * 1.02);
  return 'cx=.5&cy=' + (mid / hr.height).toFixed(4) + '&r=' + (radius / base).toFixed(4);
}
// Popular searches under the search bar: well-known assets people look up most; each chip opens that asset (pop-up sheet when available).
const POPULAR = [{ s: 'NVDA', n: 'Nvidia', t: 'stocks' }, { s: 'AAPL', n: 'Apple', t: 'stocks' }, { s: 'MSFT', n: 'Microsoft', t: 'stocks' },
  { s: 'TSLA', n: 'Tesla', t: 'stocks' }, { s: 'BTC-USD', n: 'Bitcoin', t: 'crypto' }];
const POP_IC = {  // small chip icons for commodities and currencies (the asset tiles are drawn for larger cards)
  oil: '<span class="pi"><svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.6 6 8 6 11a6 6 0 0 1-12 0c0-3 2.5-6.4 6-11Z" fill="#FF8A1F"/></svg></span>',
  gold: '<span class="pi"><svg viewBox="0 0 24 24"><path d="M3 18 6 11h12l3 7H3Z" fill="#E8A92C"/><path d="M8 11 9.5 6h5L16 11" fill="#F4C451"/></svg></span>',
  eur: '<span class="pi eur">€</span>' };
function drawPopular() {
  const el = document.getElementById('hnPop'); if (!el) return;
  el.querySelectorAll('a,.hn-pop-row').forEach(a => a.remove());
  el.insertAdjacentHTML('beforeend', '<div class="hn-pop-row">' + POPULAR.map(a => `<a href="asset.html?s=${encodeURIComponent(a.s)}" data-pop="${a.s}">${a.ic ? POP_IC[a.ic] : window.AssetIcons ? AssetIcons.icon(a) : ''}<span>${a.n}</span></a>`).join('') + '</div>');  // row wrapper: swipe row on phones, no effect on PC
}
document.getElementById('hnPop')?.addEventListener('click', e => { const a = e.target.closest('[data-pop]'); if (a && window.InvPeek) { e.preventDefault(); InvPeek.open(a.dataset.pop); } });
drawPopular();
if (window.AssetIcons) (AssetIcons.ready || Promise.resolve()).then(drawPopular); else addEventListener('load', () => window.AssetIcons && (AssetIcons.ready || Promise.resolve()).then(drawPopular));
let homeGlobeMode='news';  // owner 27 Nov 2026: one globe on the homepage, no mode switch
// Markets mode: one static market headline (P13 §2, option A). Price-free; no rotation.
const MK_CHIP = e => /regulation|rates|policy/.test(e || '') ? 'Policy' : /earnings|m&a|capital|guidance/.test(e || '') ? 'Corporate' : /macro|labor/.test(e || '') ? 'Economic activity' : /energy|commodity/.test(e || '') ? 'Energy & commodities' : /trade|geopolit/.test(e || '') ? 'International' : 'Markets';
function showMarketHeadline() { const el = document.getElementById('hnTick'), S = window.hnStories || []; if (!el || !S.length) return;
  const pol = x => /regulation|rates|policy/.test(x.event_type || '') ? .5 : 0, cut = Date.now() - 48 * 3600e3;
  const s = [...S].filter(x => Date.parse(x.published_at) >= cut).sort((a, b) => (b.importance || 1) + pol(b) - (a.importance || 1) - pol(a) || Date.parse(b.published_at) - Date.parse(a.published_at))[0] || S[0];
  const c = String(s.location && s.location.country || '').replace('United States of America', 'United States'), m = Math.max(0, Math.round((Date.now() - Date.parse(s.published_at)) / 6e4)), age = m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago';
  const href = '/globe?mode=markets&country=' + encodeURIComponent(s.location && s.location.country || '');
  el.innerHTML = '<a class="hn-pill hn-mk" href="' + href + '"><span class="hn-mkc">' + MK_CHIP(s.event_type) + '</span><span class="hn-ph"><b>' + esc(c) + '</b> · ' + esc(s.headline) + '</span><span class="hn-mka">' + age + '</span><span class="hn-pa" aria-hidden="true">→</span></a>'; }
function syncHomeMode(){const on=homeGlobeMode==='markets',pj=homeGlobeMode==='projects',u=new URL(location.href);document.querySelector('.hn-hero').classList.toggle('hn-projects',pj);document.querySelector('.hn-hero').classList.toggle('hn-markets',on);window.InvGlobeNav=on?marketsHomeNav:previousHomeNav;on||pj?u.searchParams.set('mode',homeGlobeMode):u.searchParams.delete('mode');history.replaceState(null,'',u);document.querySelectorAll('[data-globe-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.globeMode===homeGlobeMode)));const cta=document.querySelector('.hn-open');cta.href=on?'/globe?mode=markets':pj?'/globe?mode=projects':'/globe';cta.querySelector('.t').textContent=on?'Explore markets':'Open globe';cta.setAttribute('aria-label',on?'Explore markets':'Open the globe');const search=document.querySelector('.hn-search');search.lastChild.textContent=on?'Search countries, exchanges, indices & companies':'Search assets, countries & articles';search.href=cta.href;const hero=document.querySelector('.hn-hero');hero.style.setProperty('--cta-width',cta.getBoundingClientRect().width+'px');const pop=document.querySelector('.hn-pop');if(isPhone()&&pop)hero.style.setProperty('--mode-top',(pop.getBoundingClientRect().bottom-hero.getBoundingClientRect().top+14)+'px');}
addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==hnGlobe.contentWindow||e.data?.type!=='investedia-market-panel')return;const hero=document.querySelector('.hn-hero'),r=e.data.rect;hero.classList.toggle('market-panel-open',!!e.data.open);if(r)for(const k of ['left','top','right','bottom'])if(Number.isFinite(r[k]))hero.style.setProperty('--mp-'+k,r[k]+'px');});
function sendGlobeMode(){const r=hnGlobe.getBoundingClientRect(),occlusions=[...document.querySelectorAll('.hn-title b,.hn-title span,.hn-lead,.hn-kicker,.hn-facts,.hn-search,.hn-pop,.hn-ctl')].map(el=>{const b=el.getBoundingClientRect();return{x:b.x-r.x,y:b.y-r.y,w:b.width,h:b.height};});hnGlobe.contentWindow?.postMessage({type:'investedia-mode',mode:homeGlobeMode,occlusions},location.origin);}
// One reveal for the globe and the numbers under the name: the globe fades in on its first drawn frame (or its load event), and the counters start with it.
let globeShown;const globeShownP=new Promise(r=>globeShown=r);
/* owner 3 Dec 2026: no loading picture; the globe fades in by itself on its first real satellite frame. */
function revealGlobe(){if(hnGlobe.classList.contains('ready'))return;try{sendGlobeMode();}catch(e){}hnGlobe.classList.add('ready');document.querySelector('.hn-hero').classList.add('hn-revealed');globeShown();}
setTimeout(()=>{document.querySelector('.hn-hero').classList.add('hn-revealed');globeShown();},6000); // numbers never wait more than 6 s
hnGlobe.addEventListener('load',()=>{sendGlobeMode();});  // 2 Dec 2026: the loading picture stays until the globe reports a drawn frame ('globe-drawn' below), not on iframe load
// Show the globe as soon as it has drawn its first frame (the frame's load event also waits for photos and data).
addEventListener('message',e=>{if(e.origin===location.origin&&e.source===hnGlobe.contentWindow&&e.data?.inv==='globe-drawn')revealGlobe();});
const previousHomeNav=window.InvGlobeNav,marketsHomeNav={...previousHomeNav,market:value=>{if(homeGlobeMode!=='markets')return false;const split=value.indexOf(':');if(split<0)return false;hnGlobe.contentWindow?.postMessage({type:'investedia-mode',mode:'markets',country:value.slice(split+1),exchange:value.slice(0,split)},location.origin);return true;},country:name=>{if(homeGlobeMode!=='markets')return false;hnGlobe.contentWindow?.postMessage({type:'investedia-mode',mode:'markets',country:name},location.origin);return true;}};
document.querySelector('.hn-modes').onclick=e=>{const b=e.target.closest('[data-globe-mode]');if(!b||b.dataset.globeMode===homeGlobeMode)return;const apply=()=>{homeGlobeMode=b.dataset.globeMode;syncHomeMode();sendGlobeMode();if(homeGlobeMode==='markets')showMarketHeadline();else if(window.hnShowNews)hnShowNews();};if(matchMedia('(prefers-reduced-motion: reduce)').matches||!hnGlobe.classList.contains('ready')){apply();return;}hnGlobe.classList.add('hn-swap');setTimeout(()=>{apply();requestAnimationFrame(()=>requestAnimationFrame(()=>hnGlobe.classList.remove('hn-swap')));},280);};
// Cloudflare serves news.html via a 308 redirect to /news; ask for /news directly there to skip that round trip.
const GLOBE_PAGE = /(^|\.)investedia\.com$|\.pages\.dev$/.test(location.hostname) ? 'news' : 'news.html';
const placeGlobe = () => { syncHomeMode();hnGlobe.src = 'assets/globe/' + GLOBE_PAGE + '?embed=1&v=p4-markets-1&' + globeParams()+(homeGlobeMode!=='news'?'&mode='+homeGlobeMode:''); };
addEventListener('resize',()=>{syncHomeMode();sendGlobeMode();});
/* owner 24 Nov 2026: the globe's place is measured when the page opens; in-app browsers (links from other apps) first report a desktop width,
   so re-measure once the page settles and on every size change, and move the globe there (no reload) */
let placeSent='',placeTimer=0;
const sendPlace=()=>{const q=new URLSearchParams(globeParams()),k=q.toString();if(k===placeSent||!hnGlobe.contentWindow)return;placeSent=k;hnGlobe.contentWindow.postMessage({type:'inv-place',cx:+q.get('cx'),cy:+q.get('cy'),r:+q.get('r')},location.origin);};
addEventListener('resize',()=>{clearTimeout(placeTimer);placeTimer=setTimeout(sendPlace,150);});
hnGlobe.addEventListener('load',()=>{placeSent='';sendPlace();[300,1000,2500].forEach(t=>setTimeout(sendPlace,t));});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(sendPlace);
/* also when the text above the globe changes height (popular searches, numbers, headline arriving) */
if(window.ResizeObserver){const ro=new ResizeObserver(()=>{clearTimeout(placeTimer);placeTimer=setTimeout(sendPlace,100);});['.hn-hero','.hn-search','.hn-pop','.hn-tick'].forEach(q=>{const el=document.querySelector(q);if(el)ro.observe(el);});}

// Start the globe right away (it used to wait for web fonts, which delayed it); re-measure the text it avoids once fonts arrive.
placeGlobe();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (hnGlobe.classList.contains('ready')) sendGlobeMode(); });
// Recover when the globe does not come up (slow load, failed frame, or a page restored from history): retry once after 8 s, and redraw on a restored page.
let hnGlobeRetried = false;
const hnGlobeWatch = () => { if (!hnGlobe.classList.contains('ready') && !hnGlobeRetried) { hnGlobeRetried = true; placeGlobe(); } };
/* owner 3 Dec 2026: no timed reload (it restarted a slow-loading globe); only a failed load retries once. */
hnGlobe.addEventListener('error', () => setTimeout(hnGlobeWatch, 500));
addEventListener('pageshow', e => { if (e.persisted) { hnGlobeRetried = false; placeGlobe(); } });
// phone: the globe glides up a little faster than the page as you scroll, then the news follows
// while the globe is pinched the page behind stays exactly where it is (the globe iframe reports the gesture)
let holdY = null;
const holdScroll = () => { if (holdY != null && Math.abs(scrollY - holdY) > 0) scrollTo(0, holdY); };
// While the globe shows a hover card, lift the globe above the hero text so the card is never hidden behind it.
addEventListener('message', e => { if (e.origin === location.origin && e.source === hnGlobe.contentWindow && e.data && e.data.inv === 'globe-hover') document.querySelector('.hn-hero').classList.toggle('hn-hovering', !!e.data.on); });
addEventListener('message', e => {
  if (e.origin !== location.origin || e.source !== hnGlobe.contentWindow || !e.data || e.data.inv !== 'globe-gesture') return;
  if (e.data.on) { holdY = scrollY; document.documentElement.style.overscrollBehavior = 'none'; addEventListener('scroll', holdScroll, { passive: true }); }
  else { setTimeout(() => { holdY = null; document.documentElement.style.overscrollBehavior = ''; removeEventListener('scroll', holdScroll); }, 180); }
});
const glide = () => { if (holdY != null) return; if (!isPhone()) { hnGlobe.style.transform = ''; return; } const y = Math.min(scrollY, 900); hnGlobe.style.transform = `translateY(${-y * .14}px) scale(${1 - y / 4000})`; hnGlobe.style.opacity = Math.max(.5, 1 - y / 1600); /* owner 17 Nov 2026: slower, gentler fade */ };
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) addEventListener('scroll', () => requestAnimationFrame(glide), { passive: true });
fitTitle(); addEventListener('resize', fitTitle); document.fonts && document.fonts.ready.then(fitTitle);
// Live numbers under the name: counted from the same feed and project data the page already shows.
/* owner 25 Nov 2026: phone shows 75K+ (no decimals); tap a number to see it in full with commas (75,837). It stays full while scrolling and
   on later visits in this tab, and keeps counting live. PC always shows the full number. */
const statFull = new Set((() => { try { return JSON.parse(sessionStorage.getItem('inv-stat-full') || '[]'); } catch { return []; } })());
const statFmt = (n, k) => { n = Math.round(n); if (n < 1000 || innerWidth > 900 || statFull.has(k)) return n.toLocaleString('en-US'); return Math.floor(n / 1000) + 'K+'; };
document.querySelectorAll('#hnFacts [data-stat]').forEach(el => { const box = el.parentElement, k = el.dataset.stat; box.setAttribute('role', 'button'); box.tabIndex = 0;
  const flip = () => { statFull.has(k) ? statFull.delete(k) : statFull.add(k); try { sessionStorage.setItem('inv-stat-full', JSON.stringify([...statFull])); } catch {} box.classList.toggle('full', statFull.has(k)); if (homeStats[k]) el.textContent = statFmt(homeStats[k], k); box.setAttribute('aria-label', (homeStats[k] ? Math.round(homeStats[k]).toLocaleString('en-US') + ' ' : '') + k); };
  box.addEventListener('click', flip); box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } }); box.classList.toggle('full', statFull.has(k)); });
function countTo(el, v) { if (!el || !Number.isFinite(v)) return; const key = el.dataset.stat, fmt = n => statFmt(n, key);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(v); return; }
  // Starts from the number on screen, and a newer count replaces a running one (no flicker between the two).
  const from = +(el.dataset.shown || 0), t0 = performance.now(), id = (el._count = (el._count || 0) + 1), f = t => { if (el._count !== id) return; const k = Math.max(0, Math.min(1, (t - t0) / 1400)), e = 1 - Math.pow(1 - k, 3), n = from + (v - from) * e; el.dataset.shown = n; el.textContent = fmt(n); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
// Totals: the news service sends the robot's live counts with every hourly update; the file built with the site is the fallback.
// Each number shows the larger of the two, so it never jumps backwards.
addEventListener('resize', () => { for (const [k, v] of Object.entries(homeStats)) { const el = document.querySelector('[data-stat=' + k + ']'); if (el && !el._counting) el.textContent = statFmt(v, k); } });
/* owner 28 Nov 2026: the numbers count up from zero when they come into view (phone and PC), not while off screen */
const factsSeenP = new Promise(go => { const f = document.getElementById('hnFacts'); if (!f || !window.IntersectionObserver) return go(); const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); setTimeout(go, 120); } }, { threshold: .5 }); io.observe(f); });
const homeStats = {}; function showStats(c) { if (!c) return; for (const k of ['articles', 'companies', 'projects']) if (Number.isFinite(c[k]) && c[k] > (homeStats[k] || 0)) { homeStats[k] = c[k]; const el = document.querySelector('[data-stat=' + k + ']'), v = c[k]; factsSeenP.then(() => countTo(el, v)); } }
const pullStats = () => fetch('assets/globe/site-stats.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(c => { showStats(c); if (c) document.querySelectorAll('[data-cov]').forEach(el => { const v = c[el.dataset.cov]; if (Number.isFinite(v)) el.textContent = v.toLocaleString('en-US'); }); }).catch(() => {});
pullStats(); setInterval(() => { if (!document.hidden) pullStats(); }, 300000);  // owner 25 Nov 2026: numbers keep updating live
/* owner 25 Nov 2026: click a number to replay a smooth count from the round thousand below it */
document.querySelectorAll('#hnFacts [data-stat]').forEach(el => { const box = el.parentElement; box.style.cursor = 'pointer'; box.title = 'Replay';
  box.addEventListener('click', () => { const v = homeStats[el.dataset.stat]; if (!Number.isFinite(v)) return; el._count = (el._count || 0) + 1; el.dataset.shown = Math.floor(v / 1000) * 1000; countTo(el, v); }); });
// The globe loads first: the article sections below it (and their photos) start once the globe has drawn,
// or after 2.5 s, or as soon as the visitor scrolls, so they do not compete with it for bandwidth.
const globeFirst = new Promise(go => { addEventListener('message', e => { if (e.origin === location.origin && e.data?.inv === 'globe-drawn') go(); }); hnGlobe.addEventListener('load', go); setTimeout(go, 2500); addEventListener('scroll', go, { once: true, passive: true }); });
globeFirst.then(loadNews).then(d => {
  hnLive.innerHTML = '<i></i>' + updatedText(d.updated);
  // "news sources" comes only from site-stats.json: publications behind the articles visitors can open (owner, 15 Nov 2026).
  // The live service's count (1,835) covers the robot's whole history, most of which is not on the site.
  // Articles and companies also come only from site-stats.json, the site's one count of each (COUNTS.md, 17 Dec 2026).
  if (d.stats) { const { sources, articles, companies, ...rest } = d.stats; showStats(rest); }
  fetch('assets/globe/news-prices.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null).then(pr => { hnTop.innerHTML = mmEditorial(d.stories || d.top, pr && pr.assets); });
  // confirmedSection hidden (owner, 15 Nov 2026)

  { const L = d.latest.slice(0, 6), short = t => { const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 6e4)); return m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : Math.round(m / 1440) + 'd ago'; };
    window.hnStories = d.stories || L;
    let k = 0; const show = () => { if (homeGlobeMode === 'markets') return showMarketHeadline(); const s = L[k % L.length]; if (!s) return; const src = s.source && s.source.name ? esc(s.source.name) + ' · ' : ''; hnTick.innerHTML = '<a class="hn-pill hn-lb" href="' + url(s) + '"><span class="hn-lv"><i></i>Live</span><span class="hn-ph">' + esc(s.headline) + '</span><span class="hn-lm">' + src + short(s.published_at) + '</span><span class="hn-lk" aria-hidden="true">→</span></a>'; };  // owner 28 Nov 2026: option B, Linear-style bar
    window.hnShowNews = show; show(); if (L.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => { if (document.hidden) return; const a = hnTick.firstChild; a && a.classList.add('out'); setTimeout(() => { k++; show(); }, 260); }, 6000); }
}).catch(() => { hnTop.innerHTML = '<p class="hn-meta">News is loading. Please refresh in a moment.</p>'; });
// Upcoming economic events + earnings (real, refreshed by update_calendar.py)
const CC = { USD: 'us', EUR: 'eu', GBP: 'gb', JPY: 'jp', CNY: 'cn', CAD: 'ca', AUD: 'au', NZD: 'nz', CHF: 'ch' };
const dfmt = d => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
/* owner 29 Nov 2026 (calendar option 2): nearest first, currency multi-select (default all), date + local time + country + currency + impact + official source */
fetch('assets/calendar-live.json', { cache: 'no-cache' }).then(r => r.json()).then(c => {
  const up = c.events.filter(e => Date.parse(e.at) >= Date.now()).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const all = [...new Set(c.events.map(e => e.c).filter(x => x && x !== 'All'))], count = k => up.filter(e => e.c === k).length;
  all.sort((a, b) => count(b) - count(a) || a.localeCompare(b));
  let pick = new Set(); try { pick = new Set(JSON.parse(sessionStorage.getItem('inv-cal-ccy') || '[]').filter(x => all.includes(x))); } catch {}
  const fl = k => CC[k] ? `<img src="assets/globe/flags/${CC[k]}.svg" alt="" class="cu-fl">` : '<span class="cu-fl"></span>';
  const day = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const rel = t => { const d = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : 'In ' + d + ' days'; };
  const draw = () => {
    const rows = up.filter(e => !pick.size || pick.has(e.c)).slice(0, 10); let last = '';
    hnEv.innerHTML = rows.map((e, i) => { const dd = day(e.at), show = dd !== last; last = dd;
      return `<div class="cu-tr${i ? '' : ' cu-next'}" role="row"><span class="cu-d" role="cell">${show ? `<b>${dd}</b><small>${rel(e.at)}</small>` : ''}</span><span class="cu-tm" role="cell">${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>${fl(e.c)}<span role="cell"><span class="cu-pill">${esc(e.c)}</span></span><span class="cu-ev" role="cell">${esc(e.t)}${i ? '' : '<span class="cu-nx">Next</span>'}</span><span class="cu-dots" role="cell" aria-label="Impact ${e.imp} of 3">${[1, 2, 3].map(k => `<i class="${k <= e.imp ? 'on' : ''}"></i>`).join('')}</span><span class="cu-src" role="cell">${esc(e.src || '')}</span></div>`; }).join('') || '<p class="u-note" style="padding:14px 18px">No upcoming events for this selection yet.</p>';
    cuLbl.textContent = pick.size ? [...pick].join(', ') : 'All currencies';
    cuStack.innerHTML = (pick.size ? [...pick] : all).slice(0, 4).map(fl).join('');
  };
  cuMenu.innerHTML = `<label class="cu-o"><input type="checkbox" value="*" ${pick.size ? '' : 'checked'}><span>All currencies</span><small>${up.length}</small></label>` + all.map(k => `<label class="cu-o${count(k) ? '' : ' cu-z'}"><input type="checkbox" value="${esc(k)}" ${pick.has(k) ? 'checked' : ''}>${fl(k)}<span>${esc(k)}</span><small>${count(k)}</small></label>`).join('');
  cuMenu.addEventListener('change', e => { const v = e.target.value; if (v === '*') pick.clear(); else e.target.checked ? pick.add(v) : pick.delete(v);
    cuMenu.querySelectorAll('input').forEach(x => { x.checked = x.value === '*' ? !pick.size : pick.has(x.value); }); try { sessionStorage.setItem('inv-cal-ccy', JSON.stringify([...pick])); } catch {} draw(); });
  const open = v => { cuMenu.hidden = !v; cuBtn.setAttribute('aria-expanded', String(v)); if (v) cuMenu.querySelector('input')?.focus(); };
  cuBtn.addEventListener('click', e => { e.stopPropagation(); open(cuMenu.hidden); });
  document.addEventListener('click', e => { if (!cuMenu.hidden && !e.target.closest('.cu-bar')) open(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !cuMenu.hidden) { open(false); cuBtn.focus(); } });
  try { cuTz.textContent = 'Times in your time zone · ' + Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' '); } catch {}
  draw();
  hnCalSrc.textContent = 'Sources: ' + c.sources.events + '. Upcoming events currently come only from US official schedules; other currencies appear once their official calendars are added.';
}).catch(() => {});
// Library levels (option 3): real courses from assets/learn.js, loaded after the page
{ const sc = document.createElement('script'); sc.src = 'assets/learn.js'; sc.defer = true; sc.onload = () => { const L = window.LEARN; if (!L || !L.courses) return;
  const NAME = { Beginner: 'Beginner', Intermediate: 'Intermediate', Advanced: 'Expert' }, by = { Beginner: [], Intermediate: [], Advanced: [] };
  L.courses.forEach(c => (by[c.level] || by.Beginner).push(c));
  hnLib.innerHTML = Object.entries(by).filter(([, cs]) => cs.length).map(([k, cs], i) => { const n = NAME[k], les = cs.reduce((t, c) => t + (c.lessons ? c.lessons.length : 0), 0), mins = cs.reduce((t, c) => t + (c.min || 0), 0);
    return `<div class="lu-l lu-${i}"><div class="lu-top"><span class="lu-num">${i + 1}</span><h3>${n}</h3></div><div class="lu-m">${cs.length} course${cs.length > 1 ? 's' : ''} · ${les} lessons · ${mins} min</div><ol>${cs.map((c, j) => `<li><a href="lesson.html?c=${encodeURIComponent(c.id)}"><span class="lu-ix">${String(j + 1).padStart(2, '0')}</span><span class="lu-t">${esc(c.t)}</span><span class="lu-mn">${c.min} min</span></a></li>`).join('')}</ol><a class="lu-cert" href="education.html#levels"><span class="lu-th" aria-hidden="true"><b>Investedia</b><i>${n} certificate</i></span><span><b>${n} certificate</b><small>Free, after the level</small></span></a><a class="lu-go" href="lesson.html?c=${encodeURIComponent(cs[0].id)}">Start ${n.toLowerCase()} →</a></div>`; }).join('');
}; document.body.appendChild(sc); }
// Free resources strip (moving logos)
const RES = [['Investor.gov', 'https://www.investor.gov', 'sans'], ['TradingView', 'https://www.tradingview.com', 'sans'], ['Morningstar', 'https://www.morningstar.com', 'serif'], ['Yahoo Finance', 'https://finance.yahoo.com', 'sans'], ['Khan Academy', 'https://www.khanacademy.org/economics-finance-domain', 'sans'], ['FRED', 'https://fred.stlouisfed.org', 'mono'], ['CoinMarketCap', 'https://coinmarketcap.com', 'sans'], ['Bogleheads', 'https://www.bogleheads.org', 'serif'], ['Reuters Markets', 'https://www.reuters.com/markets/', 'sans'], ['SEC EDGAR', 'https://www.sec.gov/edgar', 'mono'], ['Federal Reserve', 'https://www.federalreserve.gov', 'serif'], ['ECB', 'https://www.ecb.europa.eu', 'sans'], ['IMF', 'https://www.imf.org', 'sans'], ['World Bank', 'https://data.worldbank.org', 'sans'], ['Finviz', 'https://finviz.com', 'sans'], ['BIS', 'https://www.bis.org', 'serif'], ['OECD Data', 'https://www.oecd.org/en/data.html', 'sans'], ['Investopedia', 'https://www.investopedia.com', 'sans'], ['CFA Institute', 'https://www.cfainstitute.org', 'serif'], ['Our World in Data', 'https://ourworldindata.org', 'serif'], ['IEA', 'https://www.iea.org', 'sans'], ['Bank of England', 'https://www.bankofengland.co.uk', 'serif'], ['Reserve Bank of India', 'https://www.rbi.org.in', 'serif'], ['African Development Bank', 'https://www.afdb.org', 'sans'], ['Asian Development Bank', 'https://www.adb.org', 'sans'], ['Eurostat', 'https://ec.europa.eu/eurostat', 'mono']];
const resItems = RES.map(([n, u, f]) => `<a class="res-item res-${f}" href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('<span class="res-sep" aria-hidden="true"></span>');
document.getElementById('res-track').innerHTML = resItems + '<span class="res-sep" aria-hidden="true"></span>' + resItems.replace(/<a /g, '<a tabindex="-1" aria-hidden="true" ');
