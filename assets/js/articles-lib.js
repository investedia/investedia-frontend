// All articles library (articles.html, news.html#all): news and historical articles in one list, newest first (owner 4 Dec 2026).
// Every filter lives in the URL (?page=2&cat=economy&date=7d&reg=eu&q=oil&sort=old&kind=news&yr=2008&src=…), so each page
// can be shared and bookmarked. Unfiltered pages load one small page file (historical shards only where the page reaches
// them); filters load the compact index once.
function initArticles() {
  const $ = id => document.getElementById(id), BASE = 'assets/globe/library-index/';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CAT = { companies: 'Companies', economy: 'Economy', commodities: 'Commodities', markets: 'Markets', technology: 'Technology', geopolitics: 'Geopolitics', crypto: 'Crypto' };
  const REG = { na: 'North America', latam: 'Latin America', eu: 'Europe', af: 'Africa', me: 'Middle East', asia: 'Asia', oc: 'Oceania' };
  const DATES = [['', 'Any time'], ['1d', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days']];
  const fmt = n => n.toLocaleString('en-US'), nice = c => CAT[c] || (c ? c[0].toUpperCase() + c.slice(1) : 'News');
  const link = r => (r.hist ? 'history?id=' : 'story?id=') + encodeURIComponent(r.id);
  const img = r => { if (!r.i && window.TopicPhoto) { const p = TopicPhoto.pick(r.id, r.h, r.c); if (p) r.i = p.file; } return r.i ? 'assets/globe/' + r.i : null; } // owner 24 Nov 2026: topic photo instead of the night map
  // Owner 22 Nov 2026: articles without a photo show a night map of where it happened (NASA VIIRS Black Marble, via our tile cache)
  const GIBS = /(^|\.)investedia\.com$/.test(location.hostname) ? '/gibs/' : 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/';
  const night = r => { if (typeof r.la !== 'number' || typeof r.lo !== 'number') return '';
    const d = 9, c = Math.floor((r.lo + 180) / d), w = Math.floor((90 - r.la) / d), fx = (r.lo + 180) / d - c, fy = (90 - r.la) / d - w, S = 4;
    const q = f => Math.max(0, Math.min(1, (f * S - .5) / (S - 1))), px = q(fx), py = q(fy), pin = (f, k) => ((f * S - k * (S - 1)) * 100).toFixed(1);
    return `<span class="al-night"><span class="m" style="background-image:url('${GIBS}VIIRS_Black_Marble/default/2012-01-01/500m/5/${w}/${c}.png');background-position:${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%"></span><i style="left:${pin(fx, px)}%;top:${pin(fy, py)}%"></i>${r.p ? `<b>${esc(r.p)}</b>` : ''}</span>`; };;
  let TOPSRC = [], meta, HM = null, live = [], renderId = 0;
  const downloads = new Map();
  const state = () => { const u = new URLSearchParams(location.search); return { page: Math.max(1, parseInt(u.get('page')) || 1), cat: u.get('cat') || '', date: u.get('date') || '', reg: u.get('reg') || '', q: (u.get('q') || '').trim(), sort: u.get('sort') || 'new', kind: u.get('kind') || '', yr: u.get('yr') || '', src: u.get('src') || '' }; };
  const href = (s, ch) => { const n = { ...s, ...ch }, u = new URLSearchParams(); if (n.page > 1) u.set('page', n.page); for (const k of ['cat', 'date', 'reg', 'q', 'kind', 'yr', 'src']) if (n[k]) u.set(k, n[k]); if (n.sort !== 'new') u.set('sort', n.sort); const q = u.toString(); return (location.pathname.split('/').pop() || 'news.html') + (q ? '?' + q : '') + (document.querySelector('.al-onnews') ? '#all' : ''); };
  const go = (ch, push = true) => { const url = href(state(), { page: 1, ...ch }); if (push) history.pushState(null, '', url); else history.replaceState(null, '', url); render(); };
  const get = f => {
    if (!downloads.has(f)) downloads.set(f, fetch(BASE + f, { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw Error(f); return r.json(); })
      .catch(error => { downloads.delete(f); throw error; }));
    return downloads.get(f);
  };
  // Release 2b: published historical articles (assets/history, release-ledger batches only), original dates, never in the live feed
  let HIST = null; const histIdx = () => HIST || (HIST = fetch('assets/history/index.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null));
  const histRows = () => histIdx().then(i => i && i.library ? Promise.all(i.library.map(f => fetch('assets/history/' + f.file).then(r => r.json()))).then(l => l.flat()) : []);
  // Lazy paging (owner 3 Dec): Historical reads one or two 1,000-row shards per page; All places historical rows among
  // the news pages exactly, by binary search over news pages and the per-date historical counts (no full catalogue).
  const SH = new Map(), shardRows = k => SH.get(k) || (SH.set(k, histIdx().then(i => fetch('assets/history/' + i.library[k].file).then(r => { if (!r.ok) throw Error('shard'); return r.json(); })).catch(e => { SH.delete(k); throw e; })), SH.get(k));
  let DAYS = null; const histDays = () => DAYS || (DAYS = histIdx().then(i => i && i.library_days ? fetch('assets/history/' + i.library_days).then(r => r.json()) : []));
  const histGt = (days, t) => { let n = 0; for (const [d, c] of days) { if (d + 'T12:00:00Z' > t) n += c; else break; } return n; };
  async function histSlice(j, n) { const i = await histIdx(), out = []; while (out.length < n) { const at = j + out.length, k = Math.floor(at / 1000); if (!i.library[k]) break;
    const rows = await shardRows(k); const part = rows.slice(at % 1000, at % 1000 + n - out.length); if (!part.length) break; out.push(...part); } return out; }
  // News rows a..a+n-1 (newest first) from the page files; when a deep page file is missing (static fallback keeps only
  // pages 1-100), from the one 15,000-row catalogue part that holds it (tools/news_library_index.py PART), never all parts.
  const PART = 15000; let deepFail = false;
  async function newsRows(a, n) {
    const out = [], PP = meta.per_page;
    while (out.length < n && a + out.length < meta.total) {
      const at = a + out.length, p = Math.floor(at / PP);
      const pg = p >= 100 && deepFail ? null : await get('page-' + (p + 1) + '.json').catch(() => null);
      let part;
      if (Array.isArray(pg)) part = pg.slice(at % PP, at % PP + n - out.length);
      else { if (p >= 100) deepFail = true; if (!meta.all_parts) throw Error('page'); part = (await get('all-' + (Math.floor(at / PART) + 1) + '.json')).slice(at % PART, at % PART + n - out.length); }
      if (!part.length) break; out.push(...part);
    }
    return out;
  }
  const newsAt = async a => (await newsRows(a, 1))[0];
  // historical rows newer than t; pages newer than the newest historical date need no historical file at all
  const histNewer = async t => (HM && HM.last && t > HM.last ? 0 : histGt(await histDays(), t));
  async function allPage(o, n) {
    // smallest news index a whose merged position a + (historical newer than it) >= o; it lies in [o - historical total, o]
    const N = meta.total; let lo = Math.max(0, o - HM.total), hi = Math.min(N, o);
    if (hi < N && HM.last) { const r = await newsAt(hi); if (r && r.t > HM.last) lo = hi; }  // newer than every historical article: no search
    while (lo < hi) { const m = (lo + hi) >> 1, r = await newsAt(m); if (!r) throw Error('page'); if (m + await histNewer(r.t) >= o) hi = m; else lo = m + 1; }
    const nw = await newsRows(lo, n);
    if (nw.length === n && HM && HM.last && nw[n - 1].t > HM.last) return nw;
    const hs = await histSlice(o - lo, n);
    return [...nw, ...hs].sort((x, y) => (x.t < y.t ? 1 : x.t > y.t ? -1 : (x.hist ? 1 : 0) - (y.hist ? 1 : 0))).slice(0, n);
  }
  const isFiltered = s => s.cat || s.date || s.reg || s.q || s.sort !== 'new' || s.yr || s.src;
  // Owner 4 Dec 2026: one library. "All articles" (news and historical together, newest first) is the default collection;
  // News or Historical only when chosen. Historical articles keep their original dates and never enter the live feed.
  const kindOf = s => (s.kind === 'news' || s.kind === 'hist' ? s.kind : 'all');
  const day = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  const time = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const row = r => `<a class="al-row${img(r) || night(r) ? '' : ' noimg'}" href="${link(r)}">${img(r) ? `<img src="${esc(img(r))}" alt="" loading="lazy" onerror="this.remove();this.parentNode&&this.parentNode.classList.add('noimg')">` : night(r)}<div><div class="al-ct">${esc(nice(r.c))}${r.hist ? '' : ' · ' + time(r.t)}</div><h3>${esc(r.h)}</h3><div class="al-sr">${esc(r.s || '')}${r.n ? ' · ' + esc(r.n) : ''}${r.k > 1 ? ' · ' + r.k + ' sources' : ''}</div></div></a>`;
  function options(s) {
    const opt = (key, val, label, count) => `<button type="button" data-k="${key}" data-v="${esc(val)}" aria-pressed="${s[key] === val}"><i></i>${esc(label)}${count != null ? `<small>${fmt(count)}</small>` : ''}</button>`;
    // counts follow the chosen collection: All = news + historical (one combined count)
    const K = kindOf(s), H = HM ? HM.total : 0, inN = K !== 'hist', inH = K !== 'news' && HM;
    const mix = key => { const o = {}; for (const [m, on] of [[meta[key], inN], [HM && HM[key], inH]]) if (on && m) for (const [k, v] of Object.entries(m)) o[k] = (o[k] || 0) + v; return o; };
    const TOT = (inN ? meta.total + live.length : 0) + (inH ? H : 0), CATS = Object.entries(mix('categories')).sort((a, b) => b[1] - a[1]), REGS = mix('regions');
    $('al-cat').innerHTML = opt('cat', '', 'All', TOT) + CATS.map(([c, n]) => opt('cat', c, nice(c), n)).join('');
    $('al-date').innerHTML = DATES.map(([v, l]) => opt('date', v, l)).join('');
    // Release 2b: collection (news / historical), year and source filters; sections are added once, styled like the others
    if (!$('al-kind')) { $('al-cat').previousElementSibling.insertAdjacentHTML('beforebegin', '<h2>Collection</h2><div class="al-opts" id="al-kind"></div>');
      $('al-reg').insertAdjacentHTML('afterend', '<h2>Year</h2><label class="al-search"><select id="al-yr" aria-label="Year"></select></label><div class="al-opts" id="al-src"></div>');
      $('al-yr').addEventListener('change', e => go({ yr: e.target.value })); }
    // one combined count only (owner 4 Dec 2026): no separate news or historical counters
    const ko = (v, l, n) => `<button type="button" data-k="kind" data-v="${v}" aria-pressed="${K === (v || 'all')}"><i></i>${l}${n != null ? `<small>${fmt(n)}</small>` : ''}</button>`;
    $('al-kind').innerHTML = ko('', 'All articles', meta.total + live.length + H) + ko('news', 'News') + (H ? ko('hist', 'Historical') : '');
    const y1 = new Date().getUTCFullYear(), y0 = HM && HM.first ? +HM.first.slice(0, 4) : +String(meta.first).slice(0, 4);
    $('al-yr').innerHTML = '<option value="">Any year</option>' + Array.from({ length: y1 - y0 + 1 }, (_, i) => y1 - i).map(y => `<option${String(y) === s.yr ? ' selected' : ''}>${y}</option>`).join('');
    $('al-src').innerHTML = s.src ? `<button type="button" data-k="src" data-v="" aria-pressed="true"><i></i>Source: ${esc(s.src)} ✕</button>` : '';
    if (!$('al-srcs')) { $('al-src').insertAdjacentHTML('beforebegin', '<h2>Source</h2><label class="al-search"><select id="al-srcs" aria-label="Source"></select></label>'); $('al-srcs').addEventListener('change', e => go({ src: e.target.value })); }
    $('al-srcs').innerHTML = '<option value="">Any source' + (isFiltered(s) ? '' : ' (choose a filter to list sources)') + '</option>' + (s.src && !TOPSRC.some(x => x[0] === s.src) ? `<option selected>${esc(s.src)}</option>` : '') + TOPSRC.map(([n, c]) => `<option value="${esc(n)}"${n === s.src ? ' selected' : ''}>${esc(n.length > 60 ? n.slice(0, 58) + '…' : n)} (${fmt(c)})</option>`).join('');
    $('al-reg').innerHTML = opt('reg', '', 'All regions') + Object.entries(REG).filter(([k]) => REGS[k]).map(([k, l]) => opt('reg', k, l, REGS[k])).join('');
    $('al-chips').innerHTML = [['', 'All', TOT], ...CATS.map(([c, n]) => [c, nice(c), n])].map(([v, l, n]) => `<button type="button" data-k="cat" data-v="${esc(v)}" aria-pressed="${s.cat === v}">${esc(l)} ${fmt(n)}</button>`).join('');
    if (document.activeElement !== $('al-q')) $('al-q').value = s.q; $('al-sort').value = s.sort; document.querySelectorAll('.al-seg [data-sort]').forEach(b => b.setAttribute('aria-pressed', b.dataset.sort === s.sort));
  }
  async function rows(s) {
    // owner 25 Nov 2026: only the first 100 page files are deployed statically (Cloudflare's 20,000-file limit); deeper pages
    // come from the published index, else from the one catalogue part that holds them (newsRows)
    const plain = s.sort === 'new' && !(s.cat || s.date || s.reg || s.q || s.src), PP = meta.per_page, o = (s.page - 1) * PP;
    const withLive = L => (s.page === 1 ? [...live, ...L] : L);
    if (plain && !s.yr && (kindOf(s) === 'news' || !HM)) { try { return { list: withLive(await newsRows(Math.min(o, (meta.pages - 1) * PP), PP)), total: meta.total + live.length }; } catch {} }
    // owner 25 Nov 2026: the catalog comes in parts (all-1.json …) so no file passes Cloudflare's 25 MB limit
    if (plain && kindOf(s) === 'hist' && HM) {
      if (!s.yr) return { list: await histSlice(o, PP), total: HM.total };
      const days = await histDays(), j0 = histGt(days, s.yr + '-12-31T12:00:00Z'), n = days.filter(([d]) => d.startsWith(s.yr)).reduce((t, [, c]) => t + c, 0);
      return { list: o < n ? await histSlice(j0 + o, Math.min(PP, n - o)) : [], total: n }; }
    if (plain && !s.yr && kindOf(s) === 'all' && HM) { try { return { list: withLive(await allPage(o, PP)), total: meta.total + live.length + HM.total }; } catch {} }
    const all = kindOf(s) === 'hist' ? [] : meta.all_parts ? (await Promise.all(Array.from({ length: meta.all_parts }, (_, k) => get('all-' + (k + 1) + '.json')))).flat() : await get('all.json');
    const now = Date.now(), win = { '1d': 864e5, '7d': 7 * 864e5, '30d': 30 * 864e5 }[s.date], q = s.q.toLowerCase();
    const hist = kindOf(s) === 'news' ? [] : await histRows();
    let L = [...(kindOf(s) === 'hist' ? [] : live), ...all, ...hist].sort((a, b) => (a.t < b.t ? 1 : a.t > b.t ? -1 : 0)).filter(r => (!s.yr || String(r.t).startsWith(s.yr)) && (!s.cat || r.c === s.cat) && (!s.reg || r.g === s.reg) && (!win || now - Date.parse(r.t) <= win) && (!q || (r.h + ' ' + (r.s || '') + ' ' + (r.n || '')).toLowerCase().includes(q)));
    { const n = new Map(); for (const r of L) if (r.s) n.set(r.s, (n.get(r.s) || 0) + 1); TOPSRC = [...n].sort((a, b) => b[1] - a[1]).slice(0, 40); }
    if (s.src) L = L.filter(r => r.s === s.src);
    if (s.sort === 'old') L = L.reverse(); else if (s.sort === 'src') L = [...L].sort((a, b) => b.k - a.k || (a.t < b.t ? 1 : -1));
    return { list: L.slice((s.page - 1) * meta.per_page, s.page * meta.per_page), total: L.length };
  }
  function pager(s, pages) {
    if (pages <= 1) return '';
    const filtered = isFiltered(s);
    const a = (p, label, extra = '') => `<a${filtered || p > 5 ? ' rel="nofollow"' : ''} href="${href(s, { page: p })}" data-page="${p}"${p === s.page && !extra ? ' aria-current="page"' : ''}${extra}>${label}</a>`;
    const set = new Set([1, pages, s.page - 1, s.page, s.page + 1, s.page + 2].filter(p => p >= 1 && p <= pages)); if (s.page <= 3) [2, 3, 4, 5].forEach(p => p <= pages && set.add(p));
    let out = a(Math.max(1, s.page - 1), '‹', s.page === 1 ? ' aria-disabled="true" aria-label="Previous page"' : ' aria-label="Previous page"'), prev = 0;
    for (const p of [...set].sort((x, y) => x - y)) { if (p - prev > 1) out += '<span>…</span>'; out += a(p, p, '').replace('<a ', p > 3 && p !== pages && p !== s.page ? '<a class="far" ' : '<a '); prev = p; }
    return out + a(Math.min(pages, s.page + 1), '›', s.page === pages ? ' aria-disabled="true" aria-label="Next page"' : ' aria-label="Next page"');
  }
  async function render() {
    const id = ++renderId, s = state(); options(s);
    let res; try { res = await rows(s); } catch { if (id === renderId) $('al-list').innerHTML = '<p class="al-empty">Articles could not load. Please try again.</p>'; return; }
    if (id !== renderId) return; options(s);
    const pages = Math.max(1, Math.ceil(res.total / meta.per_page)); let list = res.list, lead = '';
    if (s.page === 1 && !s.q && !document.querySelector('.al-onnews')) { const i = list.findIndex(img); if (i >= 0) { const r = list[i]; list = list.filter((_, k) => k !== i);
      lead = `<a class="al-lead" href="${link(r)}"><img src="${esc(img(r))}" alt=""><div><div class="al-ct">${esc(nice(r.c))} · ${day(r.t)}${r.hist ? '' : ' ' + time(r.t)}</div><h2>${esc(r.h)}</h2><p id="al-lead-sum"></p><div class="al-sr">${esc(r.s || '')}${r.n ? ' · ' + esc(r.n) : ''}</div></div></a>`;
      fetch('assets/globe/library/' + encodeURIComponent(r.id) + '.json').then(x => x.ok ? x.json() : fetch('assets/globe/library-days/' + String(r.t).slice(0, 10) + '.json').then(y => y.ok ? y.json() : {}).then(b => b[r.id] || null)).then(d => { const p = $('al-lead-sum'); if (id === renderId && p && d?.summary) p.textContent = d.summary; }).catch(() => {}); } }
    $('al-lead').innerHTML = lead;
    const from = res.total ? (s.page - 1) * meta.per_page + 1 : 0;
    $('al-count').innerHTML = res.total ? `${fmt(res.total)}<span class="al-rng"> · ${fmt(from)}–${fmt(Math.min(res.total, s.page * meta.per_page))}</span>` : '';
    let html = '', d0 = ''; for (const r of list) { const d = day(r.t); if (d !== d0) { html += `<div class="al-day">${d}</div>`; d0 = d; } html += row(r); }
    $('al-list').innerHTML = html || '<p class="al-empty">No articles match these filters.</p>';
    $('al-pg').innerHTML = pager(s, pages);
    if (!document.querySelector('.al-onnews')) document.title = 'All articles' + (s.page > 1 ? ' · page ' + s.page : '') + ' · Investedia';
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-k]'); if (b) { go({ [b.dataset.k]: b.dataset.v }); return; }
    const p = e.target.closest('#al-pg a[data-page]'); if (p && !e.metaKey && !e.ctrlKey) { e.preventDefault(); history.pushState(null, '', p.getAttribute('href')); render(); const top = document.getElementById('all'); top ? top.scrollIntoView({ behavior: 'smooth' }) : scrollTo({ top: 0, behavior: 'smooth' }); }
  });
  let qt; $('al-q').addEventListener('input', e => { clearTimeout(qt); qt = setTimeout(() => go({ q: e.target.value.trim() }, false), 250); });
  $('al-sort').addEventListener('change', e => go({ sort: e.target.value }));
  document.querySelectorAll('.al-seg [data-sort]').forEach(b => b.addEventListener('click', () => go({ sort: b.dataset.sort })));
  $('al-fbtn').addEventListener('click', () => { const o = $('al-side').classList.toggle('open'); $('al-fbtn').setAttribute('aria-expanded', String(o)); });
  $('al-done').addEventListener('click', () => { $('al-side').classList.remove('open'); $('al-fbtn').setAttribute('aria-expanded', 'false'); scrollTo({ top: 0 }); });
  addEventListener('popstate', render);
  get('meta.json').then(async m => {
    meta = m;
    // newest articles that arrived after the last site build come from the live feed, without duplicates
    try { const n = await fetch('assets/globe/news-live.json', { cache: 'no-cache' }).then(r => r.json()); const first = (await get('page-1.json'))[0];
      live = (n.stories || []).filter(x => first && x.published_at > first.t).map(x => ({ id: x.id, h: x.headline, c: x.category, t: x.published_at, s: x.source?.name, n: x.location?.country, g: x.location?.region, k: (x.sources || []).length || 1, i: x.image?.file })); } catch {}
    // days the hourly robot added after the last site build (news service); deduplicated by id
    try { const D = window.InvData, first = (await get('page-1.json'))[0], newest = first ? first.t.slice(0, 10) : '';
      if (D && D.get) { const days = Object.keys((await D.get('library')).data.days || {}).filter(d => d >= newest).sort().reverse();
        const extra = (await Promise.all(days.map(d => D.get('library?day=' + d).then(r => r.data.rows || []).catch(() => [])))).flat();
        const have = new Set([...live.map(r => r.id)]); const pageIds = new Set((await get('page-1.json')).map(r => r.id));
        for (const r of extra) if (!have.has(r.id) && !pageIds.has(r.id) && (!first || r.t > first.t)) { live.push(r); have.add(r.id); }
        live.sort((a, b) => (a.t < b.t ? 1 : -1)); } } catch {}
    try { const hi = await histIdx(); HM = hi && hi.library_meta && hi.library_meta.total ? hi.library_meta : null; } catch {}
    const subN = m.total + live.length + (HM ? HM.total : 0); const since = HM && HM.first && HM.first < m.first ? HM.first : m.first;
    const sub2 = `${fmt(subN)} articles from ${fmt(m.sources)} news sources${HM ? ' and cited official sources' : ''}, since ${new Date(since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    $('al-sub').textContent = sub2; $('al-sub2').textContent = sub2; render();
  }).catch(() => { $('al-sub').textContent = 'Articles could not load.'; });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initArticles); else initArticles();
