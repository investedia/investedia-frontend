// Asset page: ?s=SYMBOL. Price, chart, volatility, big-move analysis, related articles. Crypto streams through our live relay when it is configured.
(() => {
  const root = document.getElementById('ap'), qs = new URLSearchParams(location.search), EMB = qs.get('embed') === '1';
  const ALIAS = { XAU: 'GC=F', XAG: 'SI=F', WTI: 'CL=F', BRENT: 'BZ=F', NG: 'NG=F', HG: 'HG=F', PL: 'PL=F', ZW: 'ZW=F', ZC: 'ZC=F', ZS: 'ZS=F', KC: 'KC=F', SB: 'SB=F', BTC: 'BTC-USD', ETH: 'ETH-USD', SOL: 'SOL-USD', XRP: 'XRP-USD', SPX: '^GSPC', NDX: '^NDX', DJI: '^DJI', FTSE: '^FTSE', DAX: '^GDAXI', N225: '^N225' };
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = v => v == null || !isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) >= 1 ? 2 : 4, minimumFractionDigits: Math.abs(v) >= 1 ? 2 : 4 });
  const money = v => S.a?.t === 'fx' && Number.isFinite(v) ? v.toLocaleString('en-US', v >= 20 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { minimumFractionDigits: 4, maximumFractionDigits: 4 }) : window.InvPrefs ? InvPrefs.fmt(v, S.a) : nf(v);
  const fmt = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(Math.abs(v) >= 10 ? 1 : 2) + '%';
  const cls = v => v > 0.005 ? 'u' : v < -0.005 ? 'd' : 'o', arrow = v => v > 0.005 ? '↑' : v < -0.005 ? '↓' : '↔︎', col = v => v > 0.005 ? '#34d399' : v < -0.005 ? '#f87171' : '#8b8b94';
  const pc = (a, b) => b ? (a / b - 1) * 100 : 0;
  const S = { win: 'm', a: null, intra: {}, live: null, hist: null };
  const std = sp => { const r = (sp || []).slice(-22).map((x, i, v) => i ? (x / v[i - 1] - 1) * 100 : null).slice(1); if (r.length < 8) return null; const m = r.reduce((t, x) => t + x, 0) / r.length; return Math.sqrt(r.reduce((t, x) => t + (x - m) ** 2, 0) / r.length); };
  // dated points per period (assets/js/price-series.js); a period without real data is null
  const periods = () => InvSeries.periods(S.a, { hist: S.hist, d1: S.intra[S.a.s]?.d1, asof: S.live ? Date.now() : Date.parse(S.mAsof || '') || Date.now(), price: S.live?.p ?? S.a.p });
  // Chart (2026-11 design): price axis left, time axis below, soft gradient fill, glowing line, news markers with an article card
  const NEWS_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 9h8M8 12h8M8 15h5"/></svg>';
  function chart(a, pts, c, rel) {
    if (!pts || pts.length < 2) return '';
    const v = pts.map(p => p.v);
    const W = 600, H = 220, lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * .08 || hi * .002 || 1, room = rel && rel.length ? (hi - lo + 2 * pad) * .3 : 0, L0 = lo - pad - (MK === 'c' ? room : 0), H0 = hi + pad + (MK === 'b' ? room : 0), r = H0 - L0;  // free lane for the news markers (top for b, bottom for c)
    const X = i => i / (v.length - 1) * W, Y = y => H - (y - L0) / r * H;
    const d = v.map((y, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(y).toFixed(1)).join(''), gid = 'apg' + Math.random().toString(36).slice(2, 7);
    const dec = r < 2 ? 2 : r < 20 ? 1 : 0, tick = k => (L0 + r * k / 4);
    const yw = Math.round(8 + 7.1 * Math.max(...[4, 3, 2, 1, 0].map(k => money(tick(k)).length)));
    const yl = [4, 3, 2, 1, 0].map(k => `<span style="top:${(100 - k * 25).toFixed(1)}%">${money(tick(k))}</span>`).join('');
    const grid = [1, 2, 3].map(k => `<line x1="0" x2="${W}" y1="${H * k / 4}" y2="${H * k / 4}"/>`).join('');
    const n = Math.min(innerWidth < 700 ? 4 : 6, pts.length), day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const xl = Array.from({ length: n }, (_, k) => { const i = Math.round(k * (pts.length - 1) / (n - 1)), p = pts[i]; return `<span style="left:${(i / (pts.length - 1) * 100).toFixed(1)}%">${p.time ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : day(p.t)}</span>`; }).join('');
    return `<div class="ap-yax" style="width:${yw}px">${yl}</div><div class="ap-plot" style="left:${yw}px"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="color:${c}"><defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><g class="ap-grid">${grid}</g><path d="${d}L${W} ${H}L0 ${H}Z" fill="url(#${gid})"/><path class="ap-ln" d="${d}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>${pins(a, rel, pts, L0, r)}</div><div class="ap-xax" style="left:${yw}px">${xl}</div>`;
  }
  // News pins on the chart: each article that names the asset sits on the line at its publication time; same numbers as the list below
  const MK = (new URLSearchParams(location.search).get('mk') || 'b').replace(/[^abc]/g, '') || 'a';
  // marker glyph options (?ic=): 1 article sheet, 2 newspaper, 3 source initials, 4 direction arrow, 5 article number
  const IC = (new URLSearchParams(location.search).get('ic') || '2').replace(/[^1-5]/g, '') || '1';
  const PAPER_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5h11v13a2 2 0 0 0 2 2H7a2 2 0 0 1-2-2z"/><path d="M16 9h3v9a2 2 0 0 1-2 2"/><path d="M8 9h5M8 12h5M8 15h3"/></svg>';
  const pinGlyph = x => { const dir = x.i.direction;
    if (IC === '2') return PAPER_IC;
    if (IC === '3') return `<b>${esc((x.s.source?.name || 'N').replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'N')}</b>`;
    if (IC === '4') return `<b>${dir === 'up' ? '↑' : dir === 'down' ? '↓' : '↔︎'}</b>`;
    if (IC === '5') return `<b>${x.num}</b>`;
    return NEWS_IC; };
  function pins(a, rel, pts, L0, rr) {
    if (!pts || pts.length < 2 || !rel.length) return '';
    const v = pts.map(p => p.v), by = InvSeries.place(rel.map(({ s }, n) => ({ at: s.published_at, n })), pts), at = {}; for (const [i, L] of Object.entries(by)) for (const e of L) at[e.n] = +i;
    const lo = L0 ?? Math.min(...v), r = rr ?? (Math.max(...v) - lo || 1), max = innerWidth < 700 ? 5 : 7, gap = innerWidth < 700 ? 12 : 7;
    // one marker per day, on that day (the newest article); markers that would touch are left out, never moved to another day
    const L = []; for (const x of rel.map(({ s, i }, n) => ({ s, i, num: rel.length - n, left: at[n] / (v.length - 1) * 100 })).filter(x => Number.isFinite(x.left))) if (L.length < max && L.every(y => Math.abs(y.left - x.left) >= gap)) L.push(x);
    return L.map(x => { const fi = Math.min(v.length - 1, x.left / 100 * (v.length - 1)), i0 = Math.floor(fi), y = v[i0] + ((v[Math.min(v.length - 1, i0 + 1)] - v[i0]) * (fi - i0)), top = 100 - (y - lo) / r * 100;
      return `<button type="button" class="ap-pin n" style="left:${Math.max(1, x.left).toFixed(1)}%;top:${top.toFixed(1)}%;--y:${top.toFixed(1)}%;--yv:${top.toFixed(2)}" data-n="${x.num}" aria-label="Article ${x.num}: ${esc(x.s.headline)}"><i class="ap-pin-ic ic-${IC}">${pinGlyph(x)}</i></button>`;
    }).join('');
  }
  let HQ = {};  // verified head-office cities (company-hq.json), filled when the page data loads
  const find = (by, s) => by[s] || by[ALIAS[s]] || by[s + '-USD'] || by[s + '=F'] || by['^' + s] || Object.values(by).find(a => a.n && a.n.toLowerCase() === s.toLowerCase());
  function related(a, stories) {
    const sym = a.s.toUpperCase(), base = sym.replace('-USD', '').replace('=X', ''), name = (a.n || '').toLowerCase(), out = [];
    for (const s of stories) { const i = (s.impacts || []).find(i => { const t = String(i.ticker || '').toUpperCase(); return t === sym || t === base || (name.length > 3 && String(i.name || '').toLowerCase() === name); }); if (i) out.push({ s, i }); }
    const seen = new Set(out.map(x => x.s.id));
    for (const e of (S.an2?.by?.[sym] || S.an2?.by?.[base] || [])) if (!seen.has(e.id)) { seen.add(e.id); out.push({ s: { id: e.id, headline: e.h, published_at: e.at, source: { name: e.src }, url: e.url, image: e.img ? { file: e.img } : null, event_type: e.fam, old: !e.lib }, i: { direction: e.dir === 'up' ? 'up' : e.dir === 'down' ? 'down' : 'mixed' } }); }
    const heads = new Set(out.map(x => x.s.headline));
    for (const [id, headline, at, src] of S.lib || []) if (!seen.has(id) && !heads.has(headline)) { seen.add(id); out.push({ s: { id, headline, published_at: at, source: { name: src } }, i: { direction: 'mixed' } }); }
    out.sort((x, y) => Date.parse(y.s.published_at) - Date.parse(x.s.published_at)); S.arts = out.map(({ s }) => ({ at: s.published_at, id: s.id, h: s.headline, src: s.source?.name || '', url: s.old ? s.url : '' }));
    return out.slice(0, 25);
  }
  if (window.InvPrefs) InvPrefs.onChange(() => { if (S.a) render(); });
  // Pop-up (owner 24 Dec 2026, option B3): price, one large chart that follows the finger, white dots on days with articles,
  // exact high and low on the price scale, then each figure once.
  const PER = { d: ['1D', 'today'], w: ['5D', '5 days'], m: ['1M', 'month'], q: ['3M', '3 months'], y: ['1Y', 'year'], f: ['5Y', '5 years'] };
  function popup({ a, W, live, price, dayChg, sym, rel, an, base, level, dayLo, dayHi, vol, H, lastD, vd, lo, hi }) {
    if (!W[S.nw]) S.nw = W.m ? 'm' : W.w ? 'w' : 'm';
    const k = S.nw, pts = W[k] || [], phone = innerWidth < 700, kind = ({ stocks: a.g === 'Index' ? 'Index' : 'Stock', crypto: 'Crypto', cmd: 'Commodity', fx: 'Currency pair' })[a.t] || '';
    const dF = (t, o) => new Date(t).toLocaleDateString('en-GB', { timeZone: 'UTC', ...o }), dm = t => dF(t, { day: 'numeric', month: 'short' }), adm = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const badge = v => `<i class="n-ar ${cls(v)}">${arrow(v)}</i>${fmt(v)}`, asof = Date.parse(S.mAsof || '');
    const bar = (l, x, y) => Number.isFinite(x) && Number.isFinite(y) && y > x ? `<div class="n-rg"><span>${l}</span><div class="n-tr"><i style="left:${Math.max(0, Math.min(100, (price - x) / (y - x) * 100)).toFixed(1)}%"></i></div><div class="n-re"><b>${money(x)}</b><b>${money(y)}</b></div></div>` : '';
    const row = (l, v) => v ? `<div><dt>${l}</dt><dd>${v}</dd></div>` : '', fresh = !!(W.q || W.y || W.f), closes = (W.m || []).map(p => p.v);
    const usual = !live?.v && lastD?.[5] && vd.length >= 10 ? (lastD[5] / (vd.reduce((x, y) => x + y, 0) / vd.length)).toFixed(2) + '×' : '';
    const perf = Object.entries({ w: '5D', m: '1M', q: '3M', y: '1Y' }).filter(([x]) => W[x]).map(([x, l]) => { const v = pc(W[x].at(-1).v, W[x][0].v); return `<div><small>${l}</small><span>${badge(v)}</span></div>`; }).join('');
    const href = e => e.url ? esc(e.url) : 'story?id=' + encodeURIComponent(e.id), tgt = e => e.url ? 'target="_blank" rel="noopener"' : 'target="_top"', arts = S.arts || [];
    const first = pts[0]?.v;
    root.innerHTML = `<div class="n${pts.length && pts.at(-1).v < first ? ' n-dn' : ''}">
      <header class="n-h"><span class="ap-ic">${window.AssetIcons ? AssetIcons.icon(a) : ''}</span><div><h1${a.n.length > 17 ? ' class="lg"' : ''}>${esc(a.n)}</h1><small>${[esc(sym), phone && a.g && a.g !== 'Index' ? '' : kind, a.g && a.g !== 'Index' ? esc(a.g) : ''].filter(Boolean).join(' · ')}</small></div>
        ${WATCH}</header>
      <div class="n-g"><section class="n-main">
        <div class="n-px"><b data-k="p">${money(price)}</b><div class="n-ch"></div><small class="pa-asof"></small></div>
        <div class="n-chart" tabindex="0" role="slider" aria-label="${esc(a.n)} price chart, ${PER[k][1]}" aria-valuemin="0" aria-valuemax="${Math.max(0, pts.length - 1)}"></div>
        <div class="n-seg" role="group" aria-label="Period">${Object.entries(PER).filter(([x]) => W[x] || x === 'd').map(([x, w]) => `<button type="button" class="n-b" data-n="${x}" aria-pressed="${x === k}"${W[x] ? '' : ' disabled title="No fresh prices for today"'}>${w[0]}</button>`).join('')}</div>
        <a class="n-news"></a></section>
      <aside class="n-cd"><h3>Key figures</h3>${dayHi > dayLo ? bar('Day range', dayLo, dayHi) : ''}${bar('1-month range', Math.min(...closes), Math.max(...closes))}${fresh ? bar('52-week range', H?.lo52, H?.hi52) : ''}
        <dl>${fresh || live?.v ? row(live?.v ? 'Volume, 24 hours' : `Volume, ${dm(lastD?.[0] * 1000)}`, vol) + row('Compared with 20-day average', usual) : ''}${row('Country', esc(a.k || ''))}${HQ[a.s] ? row('Headquarters', `<a class="n-hq" href="assets/globe/app?company=${encodeURIComponent(a.s)}" target="_top" aria-label="${esc(HQ[a.s].hq_city)}, show headquarters on the globe"><span>${esc(HQ[a.s].hq_city)}</span>${ARROW}</a>`) : ''}${a.t === 'stocks' && a.g !== 'Index' ? '<div class="n-co"><dt>Company</dt><dd><span class="ap-co-slot"></span></dd></div>' : ''}</dl></aside></div>
      ${arts.length ? `<section class="n-cd"><div class="n-hd"><h3>Latest news</h3><a href="news.html?asset=${encodeURIComponent(a.s)}" target="_top">View all →</a></div>${arts.slice(0, 4).map(e => `<a class="n-li" href="${href(e)}" ${tgt(e)}><b>${esc(e.h)}</b><small>${esc(e.src)} · ${adm(e.at)}</small></a>`).join('')}</section>` : ''}
      <section class="n-cd"><div class="n-hd"><h3>Analysis</h3>${level ? `<span class="ap-lv">${level[0]}</span>` : ''}</div><p class="n-tx">${esc(an ? an.text : (base || 'Not enough price history to measure volatility yet.'))}</p>${an ? `<small class="ap-meta">${an.ai ? 'Written with AI from the price data and the linked articles' : 'Generated from the price data and the linked articles'}</small>` : ''}${perf ? `<div class="n-pf">${perf}</div>` : ''}</section>
      <p class="mv-note">${live ? 'Live price.' : 'Prices are delayed.'} Dots mark days with articles, not proof that an article moved the price. Not investment advice.</p></div>`;

    const q = x => root.querySelector(x), box = q('.n-chart'), by = 'yf'.includes(k) ? {} : InvSeries.place(arts, pts);
    // the article list keeps the newest ones only; days before it starts are not "days without news"
    const oldest = S.lib?.length >= 30 && arts.length ? S.lib[S.lib.length - 1][2].slice(0, 10) : '';
    const name = p => p.time ? new Date(p.t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : p.latest ? 'Latest price' : (p.week ? 'Week of ' : p.about ? 'About ' : '') + dF(p.t, 'yf'.includes(k) ? { day: 'numeric', month: 'short', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' }) + (p.week ? '' : ', close');
    const card = (L, none) => { const el = q('.n-news'); if (!arts.length) { el.hidden = true; return; } const e = L?.[0];
      if (e) { el.href = href(e); el.target = e.url ? '_blank' : '_top'; el.rel = 'noopener'; } else el.removeAttribute('href');
      el.innerHTML = `<i aria-hidden="true">${PAPER_IC}</i><span>${e ? `<small>${adm(e.at)} · ${esc(e.src)}${L.length > 1 ? ` · ${L.length} articles` : ''}</small><b>${esc(e.h)}</b>` : `<b class="no">${none}</b>`}</span>`; };
    let G = null, on = null;
    const draw = () => {
      if (!pts.length || !box.clientWidth) return; const v = pts.map(p => p.v), w = box.clientWidth, h = innerWidth < 700 ? 258 : 330, top = 16, bot = 34, ph = h - top - bot, L = Math.min(...v), M = Math.max(...v), pad = (M - L) * .06 || Math.abs(M) * .002 || 1;
      const raw = (M - L || pad) / 3, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * mag).find(x => x >= raw * .999), lab = t => money(t).replace(/\.00$/, '');
      const Y = t => top + (1 - (t - L + pad) / (M - L + 2 * pad)) * ph, ticks = []; for (let t = Math.ceil((L - pad) / step) * step; t <= M + pad; t += step) if ([L, M].every(x => Y(t) < Y(x) - 16 || Y(t) > Y(x) + 30)) ticks.push(t);
      const gut = Math.min(w * .32, 10 + 7.1 * Math.max(...[money(L), money(M), ...ticks.map(lab)].map(x => x.length))), pw = w - gut, X = i => 5 + i / (pts.length - 1) * (pw - 10), n = Math.min(innerWidth < 700 ? 4 : 6, pts.length);
      const line = v.map((y, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(y).toFixed(1)).join(''), xl = p => p.time ? name(p) : dF(p.t, k === 'f' ? { year: 'numeric' } : k === 'y' ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
      const ext = (i, t) => { const y = Y(v[i]); return `<line class="el" x1="${X(i).toFixed(1)}" x2="${(pw + 2).toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/><text class="hl" x="${w}" y="${(y + 1).toFixed(1)}" text-anchor="end">${money(v[i])}</text><text x="${w}" y="${(y + 15).toFixed(1)}" text-anchor="end">${t}</text>`; };
      // one dot per day with articles; days closer than a dot share one, on the latest of them
      const dots = []; for (const i of Object.keys(by).map(Number).sort((x, y) => x - y)) { const g = dots.at(-1); if (g && X(i) - X(g.from) < 11) g.i = i; else dots.push({ from: i, i }); }
      box.innerHTML = `<svg width="${w}" height="${h}" aria-hidden="true"><defs><linearGradient id="n-gr" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
        ${ticks.map(t => `<line class="gr" x1="0" x2="${pw}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}"/><text x="${w}" y="${(Y(t) + 4).toFixed(1)}" text-anchor="end">${lab(t)}</text>`).join('')}<line class="bs" x1="0" x2="${pw}" y1="${Y(first).toFixed(1)}" y2="${Y(first).toFixed(1)}"/>
        <path d="${line}L${X(pts.length - 1)} ${top + ph}L${X(0)} ${top + ph}Z" fill="url(#n-gr)"/><path class="ap-ln n-ln" d="${line}"/>${M > L ? ext(v.lastIndexOf(M), 'High') + ext(v.lastIndexOf(L), 'Low') : ''}
        <circle class="n-end" cx="${X(pts.length - 1)}" cy="${Y(v.at(-1))}" r="4.5"/>${dots.map(g => `<circle class="n-dot" data-from="${g.from}" data-to="${g.i}" cx="${X(g.i).toFixed(1)}" cy="${Y(v[g.i]).toFixed(1)}" r="4.5"/>`).join('')}
        ${Array.from({ length: n }, (_, j) => { const i = Math.round(j * (pts.length - 1) / (n - 1)); return `<text x="${j === 0 ? 0 : j === n - 1 ? pw : X(i).toFixed(1)}" y="${h - 4}" text-anchor="${j === 0 ? 'start' : j === n - 1 ? 'end' : 'middle'}">${xl(pts[i])}</text>`; }).join('')}
        <g class="n-cur" visibility="hidden"><line y1="4" y2="${top + ph}"/><circle r="5.5"/></g></svg>`;
      G = { X, Y, pw }; show(on);
    };
    function show(i) {
      on = i; const p = pts[i ?? pts.length - 1], now = S.live?.p ?? price, c = p ? pc(i == null ? now : p.v, first) : 0, day = S.live?.o ? pc(S.live.p, S.live.o) : dayChg;
      q('.n-px>b').textContent = money(i == null ? now : p.v);
      q('.n-ch').innerHTML = i == null ? `<span>${badge(day)} <em>day</em></span>${k === 'd' || !p ? '' : `<span>${badge(c)} <em>${PER[k][1]}</em></span>`}` : `<span>${badge(c)} <em>since ${pts[0].time ? name(pts[0]) : (pts[0].about ? 'about ' : '') + dF(pts[0].t, 'yf'.includes(k) ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' })}</em></span>`;
      q('.pa-asof').textContent = i != null ? name(p) : S.live ? 'Live' : 'Delayed' + (Number.isFinite(asof) ? ' · updated ' + new Date(asof).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
      box.setAttribute('aria-valuenow', i ?? Math.max(0, pts.length - 1)); if (p) box.setAttribute('aria-valuetext', `${money(p.v)}, ${name(p)}`);
      const g = q('.n-cur'); if (g && G) { g.setAttribute('visibility', i == null ? 'hidden' : 'visible'); if (i != null) { const x = G.X(i), [l, d] = g.children; l.setAttribute('x1', x); l.setAttribute('x2', x); d.setAttribute('cx', x); d.setAttribute('cy', G.Y(p.v)); } }
      const keys = Object.keys(by).map(Number), sel = i ?? (keys.length ? Math.max(...keys) : -1), L = by[sel];
      root.querySelectorAll('.n-dot').forEach(e => e.classList.toggle('on', !!L && sel >= +e.dataset.from && sel <= +e.dataset.to));
      card(i == null || 'yf'.includes(k) ? L || arts.slice(0, 1) : L, oldest && p && !p.time && p.d < oldest ? `Article dots start on ${dm(Date.parse(oldest))}` : 'No articles on this day');
    }
    draw(); if (!pts.length) show(null);
    S.draw = () => { if (box.isConnected) draw(); }; S.tick = () => { if (on == null && box.isConnected) show(null); };
    const at = e => { if (G) show(Math.max(0, Math.min(pts.length - 1, Math.round((e.clientX - box.getBoundingClientRect().left - 5) / (G.pw - 10) * (pts.length - 1))))); };
    box.onpointerdown = box.onpointermove = at;
    // a mouse leaving the chart block, or a tap outside it, goes back to the latest price; after a touch the day stays, so its article can be opened
    q('.n-main').onpointerleave = e => { if (e.pointerType === 'mouse') show(null); };
    root.onpointerdown = e => { if (on != null && !e.target.closest('.n-chart,.n-news')) show(null); };
    box.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -1e4, End: 1e4 }[e.key]; if (d) { e.preventDefault(); show(Math.max(0, Math.min(pts.length - 1, (on ?? pts.length - 1) + d))); } }; box.onblur = () => { if (on != null && matchMedia('(hover: hover)').matches) show(null); };
  }
  // Drawn icons: the arrow character turns into a blue emoji on iPhones.
  const ARROW = '<svg class="ap-go" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8.5 7H17v8.5"/></svg>';
  const WATCH = `<button type="button" class="ap-btn${EMB ? ' pa-watch-top' : ''}" id="ap-watch" aria-pressed="false" aria-label="Add to watchlist"><svg class="ap-star" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.6l2.55 5.2 5.75.83-4.16 4.05.98 5.72L12 16.7l-5.12 2.7.98-5.72L3.7 9.63l5.75-.83z"/></svg><span>Watch</span></button>`;
  // Every redraw ends here, so the button always gets its place and its saved state back.
  function render() { redraw(); paintWatch(); }
  function redraw() {
    const W = periods(); if (!W[S.win]) S.win = W.m ? 'm' : 'w'; S.nw ||= W.d ? 'd' : 'm';
    const a = S.a, live = S.live, price = live?.p ?? a.p, dayChg = live?.o ? pc(live.p, live.o) : a.d, m = EMB || S.win === 'd' ? dayChg : W[S.win] ? pc(W[S.win].at(-1).v, W[S.win][0].v) : 0, sd = std(a.sp), z = sd ? a.d / sd : null, rel = S.rel, an = Math.abs(Date.parse(S.mAsof) - Date.parse(S.anAsof)) < 1.5 * 864e5 ? S.an?.[a.s] : null;  // an old analysis text ("down 10% today") is never shown beside a newer price
    const level = z == null ? null : Math.abs(z) >= 2 ? ['Unusually large move', 'big'] : Math.abs(z) >= 1.3 ? ['Notable move', 'mid'] : ['Within normal range', 'ok'];
    const lo = Math.min(...(a.sp || [a.p])), hi = Math.max(...(a.sp || [a.p])), pos = hi === lo ? 50 : (price - lo) / (hi - lo) * 100;
    const sym = a.s.replace(/=F$/, '').replace(/^\^/, '').replace(/=X$/, '').replace('-USD', '');
    const base = z == null ? '' : `${a.n} is ${a.d > 0 ? 'up' : a.d < 0 ? 'down' : 'flat'} ${Math.abs(a.d).toFixed(2)}% today, ${Math.abs(z).toFixed(1)}× its typical daily move (21-day volatility: ${sd.toFixed(2)}%).`;
    const cell = (l, v, bar, sub, tip) => `<div><small>${l}</small><b class="mono">${v}</b>${bar != null ? `<div class="mh-rg ap-rgb"><s style="width:${bar}%"></s><i style="left:${bar}%"></i></div>` : ''}${tip ? `<em class="ap-rgt">${tip}<span>Current price</span></em>` : ''}${sub ? `<span class="ap-rgs">${sub}</span>` : ''}</div>`;
    const rgc = (l, lo, hi, cur, kind) => { if (!(isFinite(lo) && isFinite(hi) && hi > lo)) return ''; const f = Math.max(0, Math.min(1, (cur - lo) / (hi - lo))), bar = (f * 100).toFixed(0);
      const sub = kind === 'd' ? (f >= .8 ? 'Near day high' : f <= .2 ? 'Near day low' : 'Mid day range') : kind === 'y' ? `${Math.round(f * 100)}% through 52W range` : (f <= .5 ? `${Math.round((cur / lo - 1) * 100)}% above monthly low` : `${Math.round((1 - cur / hi) * 100)}% below monthly high`);
      return cell(l, `${money(lo)} – ${money(hi)}`, bar, sub, kind === 'd' ? money(cur) : ''); };
    const d1 = (S.intra[a.s]?.d1?.c || []).filter(isFinite), H = W.bar >= 0 ? S.hist : null, lastD = H?.daily[W.bar];
    const vd = (H?.daily || []).slice(Math.max(0, W.bar - 20), W.bar).map(r => r[5]).filter(v => v > 0), volAvg = !live?.v && lastD?.[5] && vd.length >= 10 ? `${(lastD[5] / (vd.reduce((x, y) => x + y, 0) / vd.length)).toFixed(2)}× 20D avg` : '';
    const dayLo = live?.l ?? (d1.length > 3 ? Math.min(...d1) : null), dayHi = live?.h ?? (d1.length > 3 ? Math.max(...d1) : null);
    const vol = live?.v ? (window.InvPrefs ? InvPrefs.compact(live.v, { t: 'crypto' }) : null) : (lastD && lastD[5] ? new Intl.NumberFormat(window.InvPrefs ? undefined : 'en', { notation: 'compact', maximumFractionDigits: 1 }).format(lastD[5]) : null);
    const mon = W.m ? pc(W.m.at(-1).v, W.m[0].v) : 0;
    const figs = [rgc('Day range', dayLo, dayHi, price, 'd'), rgc('52-week range', H?.lo52, H?.hi52, price, 'y'), rgc('1-month range', lo, hi, price, 'm'), vol ? cell('Volume', vol, null, volAvg) : '', cell('Week', `<span class="${cls(a.w)}">${arrow(a.w)} ${fmt(a.w || 0)}</span>`), cell('Month', `<span class="${cls(mon)}">${arrow(mon)} ${fmt(mon)}</span>`)].filter(Boolean);
    document.title = `${a.n} (${sym}) · Investedia`;
    if (EMB) { popup({ a, W, live, price, dayChg, sym, rel, an, base, level, dayLo, dayHi, vol, H, lastD, vd, lo, hi }); return; }
    root.innerHTML = `<a class="ap-back" href="markets.html">← Markets</a>
      <header class="ap-h"><span class="ap-ic">${window.AssetIcons ? AssetIcons.icon(a) : ''}</span><div><h1>${esc(a.n)}</h1><small>${esc(sym)} · ${({ stocks: a.g === 'Index' ? 'Index' : 'Stock', crypto: 'Crypto', cmd: 'Commodity', fx: 'Currency pair' })[a.t] || ''}${a.t === 'stocks' && a.g !== 'Index' ? '<span class="ap-co-slot"></span>' : ''}</small></div><span class="ap-st ${live ? 'live' : ''}"><i></i>${live ? 'Live' : 'Delayed'}</span></header>
      <div class="ap-px"><span class="ap-p mono" data-k="p">${money(price)}</span><span class="ap-chip ${cls(m)}" data-k="c">${arrow(m)} ${fmt(m)}</span></div>
      <div class="ap-seg">${[['d', 'Today'], ['w', 'Week'], ['m', 'Month']].map(([k, l]) => `<button type="button" data-k="${k}" aria-pressed="${k === S.win}"${W[k] ? '' : ' disabled title="No fresh prices for this period"'}>${l}</button>`).join('')}</div>
      <div class="ap-ch"><div class="ap-cv mk-${MK}">${chart(a, W[S.win], col(m), rel)}<div class="ap-tip" hidden></div></div></div>
      <div class="ap-fig">${figs.join('')}</div>
      <div class="ap-act">${tvSym(a) ? (EMB ? `<a class="ap-btn p" href="asset.html?s=${encodeURIComponent(a.s)}&chart=1#ap-chart" target="_top">Full chart${ARROW}</a>` : '<button type="button" class="ap-btn p" id="ap-full">Full chart</button>') : ''}${WATCH}${HQ[a.s] ? `<a class="ap-btn" href="assets/globe/app?company=${encodeURIComponent(a.s)}" target="_top">Headquarters · ${esc(HQ[a.s].hq_city)}${ARROW}</a>` : ''}</div>
      <section class="ap-card ${level ? level[1] : ''}"><div class="ap-ch2 ap-ma-h"><i class="ap-ma-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></i><h3>Move Analysis</h3>${level ? `<span class="ap-lv"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${level[1] === 'ok' ? '<path d="m5 12.5 4.5 4.5L19 7.5"/>' : '<path d="M12 7v6M12 17h.01"/>'}</svg>${level[0]}</span>` : ''}</div>
        <p class="ap-tx">${esc(an ? an.text : (base || 'Not enough price history to measure volatility yet.')).replace(/\b(up|down) (\d+(?:\.\d+)?%)/, (_, w, v) => `${w} <span class="ap-hl ${w === 'up' ? 'up' : 'dn'}">${w === 'up' ? '+' : '−'}${v}</span>`).replace(/(volatility:? )(\d+(?:\.\d+)?%)/, '$1<b>$2</b>')}</p>
        ${an ? `<small class="ap-meta">${an.ai ? 'Written with AI from the price data and the linked articles' : 'Generated from the price data and the linked articles'} · updated ${new Date(S.anAsof).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</small>` : ''}
        <div class="ap-pro"><b>Live analysis is coming to Investedia Pro.</b> Real-time alerts the moment ${esc(a.n)} makes an unusual move, and deeper analysis of every catalyst. Free analysis refreshes about every 15 minutes.</div></section>
      <section class="ap-sec ap-rc"><div class="ap-rc-h"><i class="ap-rc-ic">${NEWS_IC}</i><h2>Related Coverage</h2>${rel.length ? `<a class="ap-rc-all" href="news.html?asset=${encodeURIComponent(a.s)}"${EMB ? ' target="_top"' : ''}>View all <span aria-hidden="true">→</span></a>` : ''}</div>${rel.length ? `<ol class="ap-rc-list">${rel.slice(0, EMB ? 3 : 20).map(({ s, i }, n) => { const tag = ({ earnings: 'Earnings', capital: 'Capital', 'macro-data': 'Macro', regulation: 'Policy', 'm&a': 'M&A', geopolitics: 'Geopolitics', rates: 'Rates', 'energy-supply': 'Energy', 'commodity-prices': 'Commodities', guidance: 'Guidance', labor: 'Labor', trade: 'Trade' })[s.event_type] || (s.category ? s.category[0].toUpperCase() + s.category.slice(1) : '');
        return `<li id="ap-a${rel.length - n}"><a href="${s.old ? esc(s.url) : 'story?id=' + encodeURIComponent(s.id)}"${s.old ? ' target="_blank" rel="noopener"' : EMB ? ' target="_top"' : ''}>${s.image?.file ? `<img src="assets/globe/${esc(s.image.file)}" alt="" loading="lazy">` : '<span class="ap-rc-noimg"></span>'}<span class="ap-rc-tx"><small>${new Date(s.published_at).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc(s.source?.name || '')}</small><b>${esc(s.headline)}</b></span>${tag ? `<span class="ap-rc-tag">${esc(tag)}</span>` : ''}</a></li>`; }).join('')}</ol><a class="ap-more" href="news.html?asset=${encodeURIComponent(a.s)}"${EMB ? ' target="_top"' : ''}>See all articles on the News page →</a>` : '<p class="ap-none">No article in our feed names this asset right now. Coverage appears here as soon as it is published.</p>'}</section>
      <p class="mv-note">Prices are delayed by 15 to 30 minutes unless marked Live. Analysis describes the news around a move, not proof it caused it. Not investment advice.</p>`;
  }
  // Owner (15 Nov 2026): in the pop-up, Watch sits in the top bar next to "Open full page".
  const placeWatch = () => { const b = document.getElementById('ap-watch'); if (!b || !EMB) return; let w = 128; try { const f = parent.document.querySelector('.pk-full'); if (f) w = f.offsetWidth; } catch {} b.classList.add('pa-watch-top'); b.style.right = (62 + w + 8) + 'px'; document.documentElement.classList.add('pa-has-topwatch'); };
  try { parent.document.fonts?.ready.then(placeWatch); parent.addEventListener("resize", placeWatch); } catch {}
  const paintWatch = () => { const b = document.getElementById('ap-watch'); placeWatch(); if (!b || !window.INVWATCH) return; const on = INVWATCH.has({ kind: 'asset', src: 'site', s: S.a.s }); b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Remove from watchlist' : 'Add to watchlist'); b.querySelector('span').textContent = on ? 'Watching' : 'Watch'; };
  // TradingView symbol for the free chart widget; null = no valid mapping, the button is hidden
  const TV = { '^GSPC': 'FOREXCOM:SPXUSD', '^IXIC': 'NASDAQ:IXIC', '^NDX': 'NASDAQ:NDX', '^DJI': 'TVC:DJI', '^RUT': 'TVC:RUT', '^VIX': 'TVC:VIX', '^FTSE': 'TVC:UKX', '^GDAXI': 'XETR:DAX', '^FCHI': 'TVC:CAC40', '^STOXX50E': 'TVC:SX5E', '^N225': 'TVC:NI225', '^HSI': 'TVC:HSI', 'GC=F': 'OANDA:XAUUSD', 'SI=F': 'OANDA:XAGUSD', 'PL=F': 'OANDA:XPTUSD', 'HG=F': 'COMEX:HG1!', 'CL=F': 'TVC:USOIL', 'BZ=F': 'TVC:UKOIL', 'NG=F': 'NYMEX:NG1!', 'ZW=F': 'CBOT:ZW1!', 'ZC=F': 'CBOT:ZC1!', 'ZS=F': 'CBOT:ZS1!', 'KC=F': 'ICEUS:KC1!', 'SB=F': 'ICEUS:SB1!', 'CC=F': 'ICEUS:CC1!', 'CT=F': 'ICEUS:CT1!' };
  const tvSym = a => TV[a.s] || (a.t === 'crypto' ? 'COINBASE:' + a.s.replace('-USD', '') + 'USD' : a.t === 'fx' ? 'FX:' + a.s : a.t === 'stocks' && /^[A-Z]{1,5}(-[A-Z])?$/.test(a.s) && a.cc === 'us' ? a.s.replace('-', '.') : null);
  function fullChart() {
    const box = root.querySelector('.ap-ch'); if (!box || box.dataset.tv) return; box.dataset.tv = '1'; box.style.height = 'auto';
    box.innerHTML = '<p class="ap-tvn">The full chart is provided by TradingView. Loading it connects your browser to TradingView, which receives your IP address and may set its own cookies. Nothing loads until you press the button.</p><button type="button" class="ap-btn p" id="ap-tvgo">Load TradingView chart</button>';
    box.querySelector('#ap-tvgo').onclick = () => { box.style.height = 'clamp(460px, 72vh, 760px)'; box.id = 'ap-chart'; box.scrollIntoView({ block: 'start', behavior: 'smooth' }); box.innerHTML = '<div class="tradingview-widget-container" style="height:100%"><div class="tradingview-widget-container__widget" style="height:calc(100% - 22px)"></div><div class="tradingview-widget-copyright"><a href="https://www.tradingview.com/" target="_blank" rel="noopener">Chart by TradingView</a> · data may be delayed</div></div>'; const sc = document.createElement('script'); sc.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'; sc.async = true; sc.text = JSON.stringify({ autosize: true, symbol: tvSym(S.a), interval: 'D', theme: 'dark', style: '1', locale: 'en', backgroundColor: '#0e0e10', hide_side_toolbar: true, allow_symbol_change: false, withdateranges: true, details: false, calendar: false }); box.querySelector('.tradingview-widget-container').append(sc); };
  }
  const poll = () => { if (!window.INV_LIVE_URL || S.a.t !== 'crypto') return; const t = async () => { if (!window.InvConsent?.allows('live')) return; try { const j = await (await fetch(INV_LIVE_URL, { cache: 'no-store' })).json(), v = j.p?.[S.a.s]; if (v) { const first = !S.live; S.live = { p: v.p, o: v.o || v.p / (1 + (v.pc || 0) / 100), h: v.h, l: v.l, v: v.v }; if (first) render(); else if (EMB) S.tick?.(); else { const p = root.querySelector('[data-k=p]'), c = root.querySelector('[data-k=c]'); if (p) { p.textContent = money(v.p); p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash'); } const m = S.win === 'd' ? pc(S.live.p, S.live.o) : null; if (c && m != null) { c.className = 'ap-chip ' + cls(m); c.textContent = `${arrow(m)} ${fmt(m)}`; } } } } catch {} }; t(); setInterval(() => { if (!document.hidden) t(); }, 3000); };
  const s = qs.get('s') || qs.get('asset') || '';
  Promise.all([AssetIcons.ready, fetch('assets/globe/company-hq.json').then(r => r.ok ? r.json() : null).catch(() => null), fetch('assets/globe/markets.json').then(r => r.json()), fetch('assets/globe/news-prices.json').then(r => r.json()).catch(() => ({ assets: {} })), fetch('assets/intraday.json').then(r => r.json()).catch(() => ({ s: {} })), fetch('assets/globe/news-archive.json').then(r => r.ok ? r.json() : null).catch(() => null), fetch('assets/globe/analysis.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null), fetch('assets/globe/asset-news.json').then(r => r.ok ? r.json() : null).catch(() => null), fetch('assets/globe/price-map.json').then(r => r.ok ? r.json() : null).catch(() => null)])
    .then(async ([, hqd, m, np, i, arc, an, an2, pm]) => {
      HQ = (hqd && hqd.companies) || {};
      const by = Object.fromEntries((m.assets || []).map(a => [a.s, a])); Object.assign(by, np.assets || {}); const mine = !!np.assets?.[s];
      const a = s && find(by, s); if (!a) { root.innerHTML = `<a class="ap-back" href="markets.html">← Markets</a><div class="nb-none">We couldn’t find “${esc(s)}”. Try the search in the News menu.</div>`; return; }
      const getJ = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null), tk = a.t === 'fx' ? a.s + '=X' : a.s, shard = /^[A-Z]/.test(tk) ? tk[0] : '_';
      const file = Object.entries(pm?.map || {}).find(([, y]) => y === tk)?.[0] || a.s.replace(/-USD$|=F$|^\^/g, '');  // GC=F -> XAU, ^GSPC -> SPX
      const [hist, lib] = await Promise.all([getJ('assets/hist/' + encodeURIComponent(file) + '.json'), getJ('assets/globe/library-index/tick-' + shard + '.json')]); S.hist = hist; S.lib = lib?.[tk] || [];
      S.a = a; S.mAsof = mine ? np.asof : m.asof; S.an2 = an2; S.intra = InvSeries.intra(i); S.an = an?.items || {}; S.anAsof = an?.asof; S.rel = related(a, (arc && arc.stories) || []); render(); poll(); if (qs.get('chart') === '1' && !EMB) setTimeout(() => { fullChart(); root.querySelector('.ap-ch')?.scrollIntoView({ block: 'start' }); }, 50);
      root.addEventListener('click', e => { const b = e.target.closest('.ap-seg button'); if (b) { S.win = b.dataset.k; render(); return; }
        const nb = e.target.closest('[data-n].n-b'); if (nb) { S.nw = nb.dataset.n; render(); root.querySelector(`.n-b[data-n=${S.nw}]`)?.focus({ preventScroll: true }); return; }
        if (e.target.closest('#ap-watch') && window.INVWATCH) { const on = INVWATCH.toggle({ kind: 'asset', src: 'site', s: S.a.s }); paintWatch(); if (on) document.getElementById('ap-watch')?.classList.add('pop'); return; }
        if (e.target.closest('#ap-full')) { fullChart(); return; }
        const pin = e.target.closest('.ap-pin'); const tip = root.querySelector('.ap-tip');
        if (e.target.closest('.ap-tip[data-id]')) { openArt(root.querySelector('.ap-tip').dataset.id); return; }
        if (pin && tip) { const it = S.rel.find((x, n) => S.rel.length - n === +pin.dataset.n); if (!it) return; if (matchMedia('(hover: hover)').matches || (!tip.hidden && tip.dataset.n === pin.dataset.n)) { openArt(it.s.id); return; }
          showTip(pin); return; }
        if (tip && !e.target.closest('.ap-tip')) tip.hidden = true; });
      const showTip = pin => { const tip = root.querySelector('.ap-tip'), it = S.rel.find((x, n) => S.rel.length - n === +pin.dataset.n); if (!tip || !it) return;
        const s = it.s, img = s.image?.file ? `<img src="assets/globe/${esc(s.image.file)}" alt="" loading="lazy">` : '';
        tip.dataset.n = pin.dataset.n; tip.dataset.id = s.id;
        tip.innerHTML = `${img}<div><span class="nf-eb">${esc(s.source?.name || '')} · ${new Date(s.published_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><b>${esc(s.headline)}</b></div><span class="ap-tip-go">${ARROW}</span>`; tip.hidden = false;
        const box = root.querySelector('.ap-cv').getBoundingClientRect(), pb = pin.getBoundingClientRect(), w = Math.min(330, box.width - 8);
        tip.style.width = w + 'px'; tip.style.left = Math.max(4, Math.min(box.width - w - 4, pb.left - box.left + pb.width / 2 - w / 2)) + 'px';
        const above = pb.top - box.top > 96; tip.classList.toggle('below', !above); tip.style.top = (above ? pb.top - box.top - 84 : pb.bottom - box.top + 10) + 'px'; };
      const openArt = id => { const o = S.rel.find(x => x.s.id === id)?.s; if (o?.old && o.url) { window.open(o.url, '_blank', 'noopener'); return; } const u = 'story?id=' + encodeURIComponent(id); if (EMB) { try { top.location.href = u; return; } catch {} } location.href = u; };
      root.addEventListener('mouseover', e => { const pin = e.target.closest('.ap-pin'); if (pin && matchMedia('(hover: hover)').matches) showTip(pin); });
      root.addEventListener('mouseout', e => { const pin = e.target.closest('.ap-pin'); if (pin && matchMedia('(hover: hover)').matches && !e.relatedTarget?.closest?.('.ap-tip,.ap-pin')) root.querySelector('.ap-tip').hidden = true; });
      // in the pop-up sheet, Escape closes the sheet in one press (the key goes to this frame, not the page behind)
      if (EMB) addEventListener('keydown', e => { if (e.key === 'Escape') { try { parent.postMessage({ inv: 'peek-close' }, location.origin); } catch {} } });
      // "View in Companies": shown once the company directory page is published (it lives on its own page)
      const coLink = () => { const slot = root.querySelector('.ap-co-slot'); if (!slot) return; (window.__invCo ??= fetch('data/companies.json').then(r => r.ok ? r.json() : null).catch(() => null)).then(d => { const c = d?.companies?.find(c => (c.listings || []).some(l => l.s === S.a.s)); if (c && slot.isConnected) slot.innerHTML = `<a class="ap-co" href="companies/${encodeURIComponent(c.slug)}.html" ${EMB ? 'target="_top"' : ''}><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20.5V5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 14 5v15.5M14 10h3.5a1.5 1.5 0 0 1 1.5 1.5v9M3 20.5h18M8 8h3M8 12h3M8 16h3"/></svg>Company profile</a>`; }); };
      coLink(); new MutationObserver(coLink).observe(root, { childList: true }); addEventListener('resize', () => S.draw?.());
      window.INVWATCH?.on(paintWatch);  // the saved list arrives after the page, and a failed save is undone
    }).catch(e => { console.error('asset', e); root.innerHTML = '<div class="nb-none">Asset data could not load. Please refresh.</div>'; });
})();
