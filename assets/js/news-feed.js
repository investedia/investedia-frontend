// News page: article of the day, biggest movers, and "event -> reaction" cards. Helpers (esc, ago, loadNews, BF, flagSrc, company, logoSrc) come from home-news.js.
(() => {
  const $ = id => document.getElementById(id);
  const WIN = [['d', 'Today', 1], ['w', 'Week', 7], ['m', 'Month', 30]];
  const SORT = [['new', 'Newest'], ['big', 'Biggest reaction']];
  const CATN = { markets: 'Markets', companies: 'Companies', economy: 'Economy', technology: 'Technology', crypto: 'Crypto', commodities: 'Commodities', geopolitics: 'Geopolitics' };
  const navigation = new URLSearchParams(location.search);
  function showNavigationFilter() {
    const filter = [...navigation].find(([key]) => ['category', 'region', 'asset', 'sector'].includes(key));
    if (!filter) return;
    const names = { companies: 'Companies', technology: 'Technology', crypto: 'Crypto', economy: 'Economy', commodities: 'Commodities', geopolitics: 'Geopolitics', stocks: 'Stocks', indices: 'Indices', energy: 'Oil & energy', bonds: 'Bonds', currencies: 'Currencies', financials: 'Financials', healthcare: 'Healthcare', consumer: 'Consumer', industrials: 'Industrials' };
    const bar = document.createElement('div');
    bar.className = 'nf-x nn-active-filter';
    bar.innerHTML = `<span>News · ${esc(names[filter[1]] || filter[1])}</span><a href="news.html">Clear filter ×</a>`;
    $('nf-hero').before(bar);
  }
  const S = { win: 'w', sort: 'new', q: '', shown: 10, stories: [], by: {}, intra: {}, mk: [] };
  const pc = (a, b) => b ? (a / b - 1) * 100 : 0;
  const move = (a, k) => a.held || a.p == null ? NaN : k === 'd' ? a.d : k === 'w' ? a.w : (a.sp && a.sp.length > 1 ? pc(a.sp[a.sp.length - 1], a.sp[0]) : NaN);
  const fmt = v => v == null || !isFinite(v) ? 'Data unavailable' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(Math.abs(v) >= 10 ? 1 : 2) + '%';
  const cls = v => v > 0.005 ? 'u' : v < -0.005 ? 'd' : 'o';
  const col = v => v > 0.005 ? '#34d399' : v < -0.005 ? '#f87171' : '#8b8b94';
  const series = (a, k) => k === 'd' ? (S.intra[a.s]?.d1?.c || (a.sp || []).slice(-2)) : k === 'w' ? (a.sp || []).slice(-6) : (a.sp || []);
  // filled mini-chart for the movers cards
  const area = (v, w, h, c) => { if (v.length < 2) return ''; const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1, pts = v.map((y, i) => (i / (v.length - 1) * w).toFixed(1) + ' ' + (h - 3 - (y - lo) / r * (h - 6)).toFixed(1)), id = 'g' + Math.random().toString(36).slice(2, 8);
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><path d="M0 ${h}L${pts.join('L')}L${w} ${h}Z" fill="url(#${id})"/><path d="M${pts.join('L')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`; };
  const line = (v, w, h, c) => { if (v.length < 2) return ''; const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1; return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${v.map((y, i) => (i ? 'L' : 'M') + (i / (v.length - 1) * w).toFixed(1) + ' ' + (h - 3 - (y - lo) / r * (h - 6)).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`; };
  const arrow = d => `<span role="img" aria-label="${d==='up'?'up':d==='down'?'down':'mixed or neutral'}" class="nf-ar ${d === 'up' ? 'u' : d === 'down' ? 'd' : 'o'}">${d === 'up' ? '↑' : d === 'down' ? '↓' : d === 'mixed' ? '↔︎' : '–'}</span>`;
  const bf = a => !window.InvConsent?.allows('images') ? '' : a.t === 'crypto' ? `https://cdn.brandfetch.io/crypto/${encodeURIComponent(a.s.split('-')[0])}/w/96/h/96/fallback/404?c=${BF}` : a.t === 'stocks' && !/[\^=]/.test(a.s) ? `https://cdn.brandfetch.io/ticker/${encodeURIComponent(a.s)}/w/96/h/96/fallback/404?c=${BF}` : '';
  const aIcon = a => AssetIcons.icon(a);
  const iIcon = i => i.kind === 'country' ? (flagSrc(i.country) ? `<img class="nb-fl" src="${flagSrc(i.country)}" alt="" onerror="this.remove()">` : AssetIcons.icon({ n: i.name })) : AssetIcons.icon({ s: i.ticker || '', n: i.name, t: /-USD$/.test(i.ticker || '') ? 'crypto' : 'stocks', cc: i.country ? String(i.country).toLowerCase() : '' });
  // The reactions of one article: priced assets first, then other touched names with just the arrow.
  const find = t => t && (S.by[t] || S.by[t.replace(/-USD$/, '')] || S.by[t.replace(/=X$/, '')]) || null;
  const reactions = s => { const seen = new Set(), out = []; for (const i of s.impacts || []) { const k = i.ticker || i.name.toLowerCase(); if (seen.has(k)) continue; seen.add(k); out.push({ i, a: find(i.ticker) }); } return out.sort((x, y) => !!y.a - !!x.a).slice(0, 4); };
  const biggest = s => Math.max(0, ...reactions(s).filter(r => r.a).map(r => Math.abs(move(r.a, S.win))));
  const rxRow = ({ i, a }) => { const why = i.why ? `<small class="nf-why">${esc(i.why)}</small>` : ''; if (a) { const m = move(a, S.win); return `<div class="nf-rx" data-s="${esc(a.s)}" role="button" tabindex="0"><span>${aIcon(a)}</span><span class="nf-nmw"><b>${esc(a.n)}</b>${why}</span>${arrow(i.direction)}${line(series(a, S.win), 60, 20, col(m))}<span class="mono nf-mv ${cls(m)}">${fmt(m)}<small>${S.win === 'd' ? '24h' : S.win === 'w' ? 'week' : 'month'}</small></span></div>`; } return `<div class="nf-rx nf-rx2"><span>${iIcon(i)}</span><span class="nf-nmw"><b>${esc(i.name)}</b>${why}</span>${arrow(i.direction)}</div>`; };
  // Net read of an article (how many touched names it pushes up, down or both ways) and the home-market index for its country.
  const homeIndex = s => { const iso = (typeof ISO !== 'undefined' && ISO[s.location?.country] || '').toLowerCase(); return iso ? S.mk.find(a => a.m && a.cc === iso && a.t === 'stocks' && /^\^/.test(a.s)) : null; };
  const related = s => { const keys = new Set((s.impacts || []).map(i => (i.ticker || i.name || '').toLowerCase())); return S.stories.filter(o => o.id !== s.id && Date.now() - Date.parse(o.published_at) < 30 * 864e5 && ((o.impacts || []).some(i => keys.has((i.ticker || i.name || '').toLowerCase())) || (o.location?.country && o.location.country === s.location?.country && (o.category === s.category)))).sort((x, y) => Date.parse(y.published_at) - Date.parse(x.published_at)).slice(0, 2); };
  const relBlock = s => { const L = related(s); return L.length ? `<div class="nf-alsow"><span class="nf-eb">Related news</span>${L.map(o => `<a class="nf-rel" href="story?id=${encodeURIComponent(o.id)}"><span>${esc(o.headline)}</span><small>${ago(o.published_at)}</small></a>`).join('')}</div>` : ''; };
  const watchRow = (a) => { const m = move(a, S.win); return `<div class="nf-rx" data-s="${esc(a.s)}" role="button" tabindex="0"><span>${aIcon(a)}</span><span class="nf-nmw"><b>${esc(a.n)}</b><small class="nf-why">Home market for this article</small></span><span></span>${line(series(a, S.win), 60, 20, col(m))}<span class="mono nf-mv ${cls(m)}">${fmt(m)}<small>${S.win === 'd' ? '24h' : S.win === 'w' ? 'week' : 'month'}</small></span></div>`; };
  const withPhoto = s => { if (s && !s.image && window.TopicPhoto) s.image = TopicPhoto.pick(s.id, [s.headline, s.summary].join(' '), s.category); return s; }; // owner 24 Nov 2026: topic photo, not the globe
  const thumbOf = s => (withPhoto(s), s.image) ? `assets/globe/${esc(s.image.file)}` : '';
  const hit = (s, q) => !q || [s.headline, s.summary, ...(s.entities || []).map(e => e.name), ...(s.impacts || []).map(i => i.name), s.location?.country, s.location?.place].some(t => String(t || '').toLowerCase().includes(q));
  function hero() {
    const day = S.stories.filter(s => Date.now() - Date.parse(s.published_at) < 36 * 36e5);
    const pool = (day.length ? day : S.stories).map(s => ({ s, sc: (s.importance || 1) * 10 + (s.market_moving ? 8 : 0) + reactions(s).filter(r => r.a).length * 3 + (Date.parse(s.published_at) - Date.now()) / 36e5 })).sort((a, b) => b.sc - a.sc);
    const top = pool.slice(0, 3).map(x => x.s); if (!top.length) { $('nf-hero').innerHTML = ''; return; }
    // Owner 21 Nov 2026 (option C): swipe through the top 3 instead of one big square card. No photo: night map from our globe.
    const card = (s, n) => {
      const th = thumbOf(s), L = s.location || {}, r = reactions(s)[0];
      const chip = r ? (r.a ? `<span class="nf-chip">${aIcon(r.a)}<b>${esc(r.a.n)}</b><span class="mono ${cls(move(r.a, 'd'))}">${fmt(move(r.a, 'd'))}</span></span>` : `<span class="nf-chip">${iIcon(r.i)}<b>${esc(r.i.name)}</b>${arrow(r.i.direction)}</span>`) : '';
      const im = th ? `<div class="im" style="background-image:url('${th}')" role="img" aria-label="${esc(s.image?.alt || 'Illustrative topic photograph')}"><span class="nf-photo-credit">Illustration · ${esc(s.image?.credit || s.image?.source || 'Pixabay')}</span></div>`
        : Number.isFinite(L.lat) ? `<div class="im nf-map"><iframe src="assets/globe/news.html?embed=1&cx=.5&cy=.5&r=.45&z=20&at=${L.lat.toFixed(3)},${L.lon.toFixed(3)}" loading="lazy" tabindex="-1" aria-hidden="true" title=""></iframe><i class="nf-pin"></i></div>` : '<div class="im"></div>';
      return `<a class="nf-card" href="story?id=${encodeURIComponent(s.id)}">${im}<div class="tx"><span class="nf-eb">${esc(CATN[s.category] || '')}${L.place ? ' · ' + esc(L.place) : ''} · ${ago(s.published_at)}</span><h2>${esc(s.headline)}</h2>${chip ? `<div class="nf-chips">${chip}</div>` : ''}</div></a>`;
    };
    // PC (owner 21 Nov 2026, option B): one wide card, picture left, then "Also today" with the next two.
    const pcTop = L => { const s = L[0], th = thumbOf(s), Lc = s.location || {}, r = reactions(s)[0];
      const im = th ? `<div class="im" style="background-image:url('${th}')" role="img" aria-label="${esc(s.image?.alt || 'Illustrative topic photograph')}"><span class="nf-photo-credit">Illustration · ${esc(s.image?.credit || s.image?.source || 'Pixabay')}</span></div>` : Number.isFinite(Lc.lat) ? `<div class="im nf-map"><iframe src="assets/globe/news.html?embed=1&cx=.5&cy=.5&r=.45&z=20&at=${Lc.lat.toFixed(3)},${Lc.lon.toFixed(3)}" loading="lazy" tabindex="-1" aria-hidden="true" title=""></iframe><i class="nf-pin"></i></div>` : '<div class="im"></div>';
      const chip = r ? (r.a ? `<span class="nf-chip">${aIcon(r.a)}<b>${esc(r.a.n)}</b><span class="mono ${cls(move(r.a, 'd'))}">${fmt(move(r.a, 'd'))}</span></span>` : `<span class="nf-chip">${iIcon(r.i)}<b>${esc(r.i.name)}</b>${arrow(r.i.direction)}</span>`) : '';
      const row = o => { const t = thumbOf(o), l = o.location || {}; return `<a class="nf-also" href="story?id=${encodeURIComponent(o.id)}"><span class="th${t ? '' : ' nf-map'}"${t ? ` style="background-image:url('${t}')"` : ''}>${!t && Number.isFinite(l.lat) ? `<iframe src="assets/globe/news.html?embed=1&cx=.5&cy=.5&r=.45&z=20&at=${l.lat.toFixed(3)},${l.lon.toFixed(3)}" loading="lazy" tabindex="-1" aria-hidden="true" title=""></iframe>` : ''}</span><span><small class="nf-eb">${esc(CATN[o.category] || '')} · ${ago(o.published_at)}</small><b>${esc(o.headline)}</b></span></a>`; };
      return `<section class="nf-pctop" aria-label="Article of the day"><a class="nf-wide" href="story?id=${encodeURIComponent(s.id)}">${im}<div class="tx"><span class="nf-eb">Article of the day · ${esc(CATN[s.category] || '')} · ${ago(s.published_at)}</span><h2>${esc(s.headline)}</h2>${chip ? `<div class="nf-chips">${chip}</div>` : ''}<span class="nf-go">Read the article →</span></div></a>${L.length > 1 ? `<div class="nf-alsoh nf-eb">Also today</div>${L.slice(1).map(row).join('')}` : ''}</section>`; };
    $('nf-hero').innerHTML = `<section class="nf-top" aria-label="Top stories"><div class="nf-top-h"><b>Top stories</b><span id="nf-top-n">1 / ${top.length}</span></div><div class="nf-car" id="nf-car">${top.map(card).join('')}</div><div class="nf-dots" aria-hidden="true">${top.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</div></section>${pcTop(top)}`;
    const car = $('nf-car'), dots = [...document.querySelectorAll('.nf-dots i')];
    car.addEventListener('scroll', () => { const w = car.firstElementChild.offsetWidth + 12, i = Math.min(top.length - 1, Math.round(car.scrollLeft / w)); dots.forEach((d, k) => d.classList.toggle('on', k === i)); $('nf-top-n').textContent = `${i + 1} / ${top.length}`; }, { passive: true });
  }
  function strip() {
    const known = a => !/[.\d]/.test(a.s.replace(/[=^-]/g, '')) && a.t !== 'fx' && (a.m || a.t === 'crypto' || a.t === 'cmd' || S.intra[a.s]);
    const L = S.mk.filter(known).filter(a => isFinite(a.d) && Math.abs(a.d) < 40 && series(a, 'd').length >= (a.t === 'stocks' ? 6 : 2)).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 10);
    // design A (11 Nov 2026): equal cards, ticker + one-line name, big move, filled chart, and the newest linked article as the reason
    const nm = x => String(x || '').toLowerCase().replace(/\b(inc|corp|corporation|group|plc|ltd|co|sa|ag|nv|holdings?)\b|[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
    const about = (st, a) => reactions(st).some(r => r.a && r.a.s === a.s) || [...(st.impacts || []).map(i => i.name), ...(st.entities || []).map(e => e.name)].some(n => n && nm(n) === nm(a.n));
    const newest = [...S.stories].sort((x, y) => Date.parse(y.published_at) - Date.parse(x.published_at));
    const why = a => newest.find(st => about(st, a));
    const tick = a => String(a.s).replace(/[=^].*$/, '').replace(/-USD$/, '');
    $('nf-strip').innerHTML = L.map(a => { const w = why(a); return `<div class="nf-t" role="group" aria-label="${esc(a.n)}"><button type="button" class="nf-tb" data-s="${esc(a.s)}"><span class="nf-tk">${aIcon(a)}<b>${esc(tick(a))}</b></span><span class="nf-tn">${esc(a.n)}</span><span class="mono ${cls(a.d)}">${fmt(a.d)}</span>${area(series(a, 'd'), 200, 40, col(a.d))}</button>${w ? `<a class="nf-why" href="story?id=${encodeURIComponent(w.id)}" title="${esc(w.headline)}">${esc(w.headline)}</a>` : '<span class="nf-why none">No linked article in this window</span>'}</div>`; }).join('');
  }
  function draw() {
    const cut = Date.now() - WIN.find(w => w[0] === S.win)[2] * 864e5, q = S.q.trim().toLowerCase();
    let L = S.stories.filter(s => Date.parse(s.published_at) >= cut && hit(s, q));
    L = S.sort === 'big' ? L.map(s => ({ s, time: Date.parse(s.published_at), reaction: biggest(s) }))
      .sort((a, b) => b.reaction - a.reaction || b.time - a.time).map(entry => entry.s)
      : L.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
    $('nf-list').innerHTML = L.slice(0, S.shown).map(s => { const th = thumbOf(s), rx = reactions(s); return `<article class="nf-ev"><div class="l"><span class="nf-source-circle">${esc((s.source?.name || 'N').slice(0,2).toUpperCase())}</span><span class="nf-eb">${esc(CATN[s.category] || '')} · ${esc((s.location?.place || '').split(',')[0])} · ${ago(s.published_at)}</span><h3><a href="story?id=${encodeURIComponent(s.id)}">${esc(s.headline)}</a></h3><p>${esc(s.why || s.summary || '')}</p>${th ? `<div class="ph" style="background-image:url('${th}')"></div>` : ''}</div><div class="r"><div class="nf-rh"><span class="nf-eb">What moved</span></div>${rx.length ? rx.map(rxRow).join('') : '<p class="nf-quiet0">This article does not name a company or asset yet.</p>'}${(() => { const h = homeIndex(s); return h && !rx.some(r => r.a === h) ? `<div class="nf-alsow"><span class="nf-eb">Also watching</span>${watchRow(h)}</div>` : ''; })()}${relBlock(s)}<a class="nf-more2" href="story?id=${encodeURIComponent(s.id)}">See the full chain →</a></div></article>`; }).join('') || '<div class="nf-none">No articles match. Try a wider window or another search.</div>';
    $('nf-more').hidden = L.length <= S.shown;
    document.querySelectorAll('#nf-win button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === S.win));
    document.querySelectorAll('#nf-sort button').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === S.sort));
    $('nf-chip').hidden = !q; $('nf-chip').className = 'nf-x'; $('nf-chip').innerHTML = q ? `<button type="button">${esc(S.q)} <span aria-hidden="true">×</span></button>` : '';
  }

  // ---- Mover detail: chart with numbered pins + article rail (what happened, how much it gained or lost) ----
  const DAY = 864e5;
  const tradingDates = (a, n) => { const out = []; let d = new Date(); d.setUTCHours(12, 0, 0, 0); const wk = x => x.getUTCDay() % 6 === 0; if (a.t !== 'crypto') while (wk(d)) d = new Date(d - DAY); while (out.length < n) { out.unshift(d.toISOString().slice(0, 10)); d = new Date(d - DAY); if (a.t !== 'crypto') while (wk(d)) d = new Date(d - DAY); } return out; };
  function steps(a, k) {
    const days = WIN.find(w => w[0] === k)[2], list = S.stories.filter(st => Date.now() - Date.parse(st.published_at) <= days * DAY && (st.impacts || []).some(i => find(i.ticker) === a)).sort((x, y) => Date.parse(x.published_at) - Date.parse(y.published_at));
    const v = series(a, k), intra = k === 'd' && S.intra[a.s]?.d1;
    const dates = intra ? null : tradingDates(a, (a.sp || []).length).slice(-v.length);
    return list.map((st, n) => {
      const t = Date.parse(st.published_at); let x, m, unit;
      if (intra) { const [t0, t1] = intra.t.map(z => z * 1000); x = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))); const j = Math.round(x * (v.length - 1)); m = pc(v[v.length - 1], v[j]); unit = 'since'; }
      else { const ds = new Date(t).toISOString().slice(0, 10); let j = dates.findIndex(z => z >= ds); if (j < 0) j = v.length - 1; if (j < 1) j = 1; x = j / (v.length - 1); m = pc(v[j], v[j - 1]); unit = 'that day'; }
      return { st, x, m, unit, n: n + 1, j: Math.round(x * (v.length - 1)), i: st.impacts.find(i => find(i.ticker) === a) };
    });
  }
  function sheet(a, k) {
    const m = move(a, k), v = series(a, k), st = steps(a, k), up = m >= 0;
    const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1;
    const pins = st.map(z => { const j = Math.round(z.x * (v.length - 1)); const y = 1 - (v[j] - lo) / r; return `<button type="button" aria-label="Article step ${z.n}" class="nf-pin ${cls(z.m)}" data-n="${z.n}" style="left:${(z.x * 100).toFixed(1)}%;top:${(y * 88 + 6).toFixed(1)}%">${z.n}</button>`; }).join('');
    const best = st.length ? st.reduce((b, z) => Math.abs(z.m) > Math.abs(b.m) ? z : b) : null;
    const gapOf = (z, nx) => { const to = nx ? v[nx.j] : v[v.length - 1], g = pc(to, v[z.j]); return `<li class="nf-gap ${cls(g)}"><span>${g > 0.005 ? '↑' : g < -0.005 ? '↓' : '↔︎'} then ${fmt(g)} ${nx ? 'until step ' + nx.n : 'until now'}</span></li>`; };
    const mx = Math.max(0.01, ...st.map(z => Math.abs(z.m)));
    const rail = st.length ? st.map((z, q) => `<li class="nf-step ${cls(z.m)}" data-n="${z.n}"><span class="nf-dot">${z.n}</span><div><span class="nf-eb">${new Date(z.st.published_at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${ago(z.st.published_at)}</span><a href="story?id=${encodeURIComponent(z.st.id)}"><b>${esc(z.st.headline)}</b></a><p>${esc(z.i?.why || z.st.why || '')}</p><div class="nf-bar2"><i style="width:${Math.max(4, Math.abs(z.m) / mx * 100).toFixed(0)}%"></i><span class="mono ${cls(z.m)}">${fmt(z.m)}<small> ${z.unit}</small></span></div></div></li>`).join('') : '<li class="nf-quiet">No article in our feed names this asset in this window, so there is no news to point to for this move.</li>';
    // Mover panel, option A (owner 15 Nov 2026): price first, chart with start line, four figures, honest "no news" box, actions.
    const W = 300, H = 120, P = 6, xy = (y, i) => [P + i * (W - 2 * P) / Math.max(1, v.length - 1), P + (1 - (y - lo) / r) * (H - 2 * P)];
    const pts = v.map(xy), dpath = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1)).join(''), c = col(m), [ex, ey] = pts[pts.length - 1] || [0, 0], by = (pts[0] || [0, 0])[1];
    const chart = v.length > 1 ? `<svg class="nf-ch2" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><linearGradient id="nfg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".26"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><line x1="0" x2="${W}" y1="${by.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#3a3a40" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/><path d="${dpath}L${ex.toFixed(1)},${H}L${pts[0][0].toFixed(1)},${H}Z" fill="url(#nfg)"/><path d="${dpath}" fill="none" stroke="${c}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="3.5" fill="${c}"/></svg>` : '';
    const wk = (a.sp || []).slice(-6), wlo = wk.length ? Math.min(...wk) : null, whi = wk.length ? Math.max(...wk) : null, cents = a.u === '¢/lb' || a.u === '¢/bu';
    const pfmt = x => !Number.isFinite(x) ? '—' : (cents ? x * 100 : x).toLocaleString('en-US', { maximumFractionDigits: cents || (x >= 1) ? 2 : 4, minimumFractionDigits: 2 });
    const unit = a.u ? esc(a.u) : esc(a.cur || ''), kind = { stocks: 'Stock', crypto: 'Crypto', cmd: 'Commodity', fx: 'Currency', idx: 'Index', bonds: 'Bond' }[a.t] || '';
    const tick = String(a.s).replace(/^\^/, ''), mono = tick.replace(/=[A-Z]$/, '').replace(/-USD$/, '').replace(/[^A-Z0-9]/gi, '').slice(0, 3).toUpperCase();
    const logo = a.t === 'stocks' ? aIcon(a) : `<span class="nf-mono" aria-hidden="true">${esc(mono)}</span>`;
    const lab = { d: 'today', w: 'this week', m: 'this month' }[k], span = { d: 'Today', w: 'Last 6 trading days', m: 'Last ' + (a.sp || []).length + ' trading days' }[k];
    const watching = !!window.INVWATCH?.has?.({ kind: 'asset', src: 'site', s: a.s });
    const BELL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>';
    const STAR = `<svg viewBox="0 0 24 24" width="16" height="16" fill="${watching ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/></svg>`;
    return `<div class="nf-sh0"><span class="nf-lg">${logo}</span><div><b class="nf-nm">${esc(a.n)}</b><span class="nf-sy">${esc(tick)}${kind ? ` <span class="nf-kind">${kind}</span>` : ''}</span></div><button class="nf-close" type="button" aria-label="Close">×</button></div>
      <div class="nf-px"><span class="nf-pv">${pfmt(a.p)}</span>${unit ? `<span class="nf-pu">${unit}</span>` : ''}<span class="nf-pc ${cls(m)}">${m > 0.005 ? '▲' : m < -0.005 ? '▼' : ''} ${fmt(Math.abs(m)).replace(/^[+−]/, '')} ${lab}</span></div>
      <div class="nf-tot2"><span>${span}</span><div class="nb-seg nf-wtabs">${WIN.map(([kk, l]) => `<button type="button" data-k="${kk}" aria-pressed="${kk === k}">${l}</button>`).join('')}</div></div>
      <div class="nf-chart">${chart}${pins}</div>
      <div class="nf-ax"><span>${k === 'd' ? 'Open' : 'Start'}</span><span>Now</span></div>
      <div class="nf-figs">${[['Today', a.d], ['Week', a.w], ['Month', move(a, 'm')]].map(([l, x]) => `<div><small>${l}</small><b class="mono ${cls(x)}">${Number.isFinite(x) ? fmt(x) : '—'}</b></div>`).join('')}<div><small>Week range</small><b class="mono">${wlo == null ? '—' : pfmt(wlo) + '–' + pfmt(whi)}</b></div></div>
      ${st.length ? `<div class="nf-sum"><b>${st.length}</b> ${st.length === 1 ? 'article' : 'articles'} named it${best ? ` · biggest move <b class="${cls(best.m)}">${fmt(best.m)}</b> at step ${best.n}` : ''}</div>` : `<div class="nf-nonews"><b>No news linked to this move</b><p>No article in our feed names ${esc(a.n)} ${lab}. The price moved without a story we can point to.</p></div>`}
      <div class="nf-acts"><a class="nf-act pri" href="asset.html?s=${encodeURIComponent(a.s)}">Open full chart <span aria-hidden="true">→</span></a><button type="button" class="nf-act" data-nf-watch="${esc(a.s)}" aria-pressed="${watching}">${STAR}${watching ? 'Watching' : 'Watch'}</button><button type="button" class="nf-act" data-nf-alert>${BELL}Alert me</button></div>
      ${st.length ? `<ol class="nf-rail">${rail}</ol>` : ''}
      <p class="mv-note">Moves shown are the asset's price change on the day of each article (or since it, for 24h). They show the news around a move, not proof it caused it. Not investment advice.</p>`;
  }
  let cur = null, sheetFocus = null;
  function openSheet(sym, k) {
    const a = S.by[sym]; if (!a) return; if (!$('nf-sheet') || $('nf-sheet').hidden) sheetFocus=document.activeElement; cur = { a, k: k || S.win };
    let el = $('nf-sheet'); if (!el) { el = document.createElement('div'); el.id = 'nf-sheet'; el.className = 'nf-sheet'; el.innerHTML = '<div class="nf-bg"></div><aside class="nf-pane" role="dialog" aria-modal="true" aria-label="Asset news and price context"></aside>'; document.body.append(el); el.addEventListener('click', e => { if (e.target.closest('.nf-bg,.nf-close,.nf-act.pri')) closeSheet(); const wb = e.target.closest('[data-nf-watch]'); if (wb && window.INVWATCH) { INVWATCH.toggle({ kind: 'asset', src: 'site', s: wb.dataset.nfWatch }); paint(); } if (e.target.closest('[data-nf-alert]')) { closeSheet(); const nb = document.getElementById('notif-btn'); if (nb) { scrollTo({ top: 0 }); setTimeout(() => nb.click(), 60); } } const w = e.target.closest('.nf-wtabs button'); if (w) { cur.k = w.dataset.k; paint(); } const p = e.target.closest('.nf-pin'); if (p) { el.querySelectorAll('.nf-step').forEach(x => x.classList.toggle('on', x.dataset.n === p.dataset.n)); el.querySelectorAll('.nf-pin').forEach(x => x.classList.toggle('on', x === p)); const t = el.querySelector(`.nf-step[data-n="${p.dataset.n}"]`); t && t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' }); } }); }
    paint(); el.hidden = false; document.documentElement.classList.add('nf-lock'); el.querySelector('.nf-pane').scrollTop = 0; el.querySelector('.nf-close').focus({preventScroll:true});
  }
  const paint = () => { $('nf-sheet').querySelector('.nf-pane').innerHTML = sheet(cur.a, cur.k); };
  function closeSheet() { const el = $('nf-sheet'); if (el && !el.hidden) {el.hidden = true;sheetFocus?.focus({preventScroll:true});} document.documentElement.classList.remove('nf-lock'); }
  document.addEventListener('keydown', e => {
 const el=$('nf-sheet');
 if(el&&!el.hidden&&e.key==='Tab'){const f=[...el.querySelectorAll('button,a[href]')].filter(x=>x.offsetParent!==null),first=f[0],last=f.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
 if(e.key==='Escape')closeSheet();
 const row=e.target.closest('.nf-rx[role=button]');if(row&&['Enter',' '].includes(e.key)){e.preventDefault();openSheet(row.dataset.s);}
 });
  $('nf-win').innerHTML = WIN.map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="false">${l}</button>`).join('');
  $('nf-sort').innerHTML = SORT.map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="false">${l}</button>`).join('');
  $('nf-win').onclick = e => { const b = e.target.closest('button'); if (b) { S.win = b.dataset.k; S.shown = 10; draw(); } };
  $('nf-sort').onclick = e => { const b = e.target.closest('button'); if (b) { S.sort = b.dataset.k; S.shown = 10; draw(); } };
  $('nf-q').addEventListener('input', e => { S.q = e.target.value; S.shown = 10; draw(); });
  $('nf-more').onclick = () => { S.shown += 10; draw(); };
  $('nf-chip').onclick = () => { S.q = ''; $('nf-q').value = ''; draw(); };
  $('nf-strip').onclick = e => { const t = e.target.closest('.nf-tb'); if (t) openSheet(t.dataset.s, 'w'); };
  document.querySelectorAll('[data-strip]').forEach(b => b.onclick = () => $('nf-strip').scrollBy({ left: (+b.dataset.strip) * Math.max(240, $('nf-strip').clientWidth * .8), behavior: 'smooth' }));
  $('nf-list').addEventListener('click', e => { const r = e.target.closest('.nf-rx[data-s]'); if (r) openSheet(r.dataset.s); });
  document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); $('nf-q').focus(); } });
  Promise.all([AssetIcons.ready, window.InvNewsSource.load('assets/globe/news-archive.json').catch(() => loadNews()), fetch('assets/globe/markets.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => ({ assets: [] })), fetch('assets/globe/news-prices.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => ({ assets: {} })), fetch('assets/intraday.json', { cache: 'no-cache' }).then(r => r.json()).catch(() => ({ s: {} }))])
    .then(([, n, m, np, i]) => { S.mk = m.assets || []; S.stories = (n.stories || []).filter(st => InvNewsMenu.matches(st, navigation, S.mk)); S.by = Object.fromEntries(S.mk.map(a => [a.s, a])); for (const [k, a] of Object.entries(np.assets || {})) S.by[k] = a; S.intra = i.s || {}; $('nf-up').textContent = 'Updated ' + freshAgo(n.updated || n.updated_at); showNavigationFilter(); hero(); strip(); draw(); { const mv = new URLSearchParams(location.search).get('mover'); if (mv && S.by[mv]) openSheet(mv, 'w'); } })
    .catch(e => { console.error('news', e); $('nf-list').innerHTML = '<div class="nf-none">News could not load. Please refresh.</div>'; });
})();
