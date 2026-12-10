/* Country dossier (V3 Global Economic Intelligence, owner pick E1, 9 Dec 2026).
   Renders the top of /countries/<cc> from the JSON block tools/seo.py writes into the page (#cd-data): headline figures,
   each with its own year; real GDP growth against the world; similar-sized economies; companies on Investedia; this
   week's news brief. No extra downloads. The page's static indicator list and table stay below as "Data and sources"
   (search engines and readers without JavaScript keep everything).
   Data rules: every figure shows the year it belongs to; a missing year breaks the line instead of being bridged;
   a series with no value says "not reported"; nothing is estimated or filled in here. */
(() => {
  const el = document.getElementById('cd-data'), mount = document.getElementById('country-dossier');
  if (!el || !mount) return;
  let D; try { D = JSON.parse(el.textContent); } catch (e) { return; }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = v => v == null ? '–' : v >= 1e12 ? '$' + (v / 1e12).toFixed(v >= 1e13 ? 1 : 2) + ' tn' : v >= 1e9 ? '$' + Math.round(v / 1e9).toLocaleString('en') + ' bn' : v >= 1e6 ? '$' + Math.round(v / 1e6).toLocaleString('en') + ' m' : '$' + Math.round(v).toLocaleString('en');
  const people = v => v >= 1e9 ? (v / 1e9).toFixed(2) + ' bn' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' m' : Math.round(v).toLocaleString('en');
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
  const date = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const css = document.createElement('style');
  css.textContent = `
  .cd{--cd-card:rgba(255,255,255,.035);--cd-line:rgba(255,255,255,.1);--cd-ink2:#a1a1aa;--cd-ink3:#8b8b94;--cd-up:#22C55E;--cd-dn:#ff6b6b;--cd-or:#FF7A1A;margin:8px 0 28px;font-variant-numeric:tabular-nums}
  html[data-theme=light] .cd{--cd-card:#fff;--cd-line:#e4e4e7;--cd-ink2:#52525b;--cd-ink3:#6b6b74;--cd-up:#15803D;--cd-dn:#DC2626}
  .cd-top{display:flex;gap:14px;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;margin-bottom:16px}
  .cd-top small{display:block;color:var(--cd-ink3);font-size:13px;margin-bottom:6px}
  .cd-top h1{display:flex;align-items:center;gap:12px;font-size:clamp(30px,4vw,44px);letter-spacing:-.025em;line-height:1.05;margin:0}
  .cd-top h1 img{width:44px;height:32px;border-radius:6px;object-fit:cover;box-shadow:0 0 0 1px var(--cd-line)}
  .cd-tags{display:flex;gap:8px;flex-wrap:wrap}.cd-tag{border:1px solid var(--cd-line);border-radius:99px;padding:4px 11px;font-size:13px;color:var(--cd-ink2);text-decoration:none}.cd-tag b{color:inherit;font-weight:650;margin-left:4px}a.cd-tag:hover{border-color:var(--cd-ink3)}
  .cd-figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(9.5em,1fr));gap:10px;margin-bottom:16px}
  .cd-figs div{border:1px solid var(--cd-line);background:var(--cd-card);border-radius:14px;padding:12px 14px}
  .cd-figs b{display:block;font-size:24px;letter-spacing:-.02em;white-space:nowrap}.cd-figs span{display:block;font-size:13px}.cd-figs em{display:block;font-style:normal;font-size:12px;color:var(--cd-ink3)}
  .cd-grid{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px}
  .cd-card{border:1px solid var(--cd-line);background:var(--cd-card);border-radius:16px;padding:16px}
  .cd-card h2{font-size:16px;letter-spacing:-.01em;margin:0 0 4px}.cd-card p{margin:0 0 10px;color:var(--cd-ink2);font-size:14px}
  .cd-grid{align-items:start}.cd-chart{display:flex;flex-direction:column}.cd-fig{position:relative;height:clamp(220px,28vw,320px)}.cd-fig svg{position:absolute;inset:0;width:100%;height:100%}
  .cd-fig text{font:12px Inter,system-ui,sans-serif;fill:var(--cd-ink3)}
  .cd-key{display:flex;gap:14px;font-size:13px;color:var(--cd-ink3)}.cd-key i{display:inline-block;width:14px;height:2px;vertical-align:middle;margin-right:6px;background:var(--cd-or)}.cd-key i.w{background:none;border-top:2px dashed var(--cd-ink3)}
  .cd-side{display:grid;gap:16px;align-content:start}
  .cd-rows{display:grid}.cd-rows a{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:12px;align-items:center;padding:7px 8px;margin:0 -8px;border-radius:8px;text-decoration:none;color:inherit;font-size:14px}
  .cd-rows a:hover{background:var(--cd-line)}.cd-rows a.on{background:var(--cd-line);font-weight:650}.cd-rows span{text-align:right;white-space:nowrap;color:var(--cd-ink2)}
  .cd-co{display:flex;flex-wrap:wrap;gap:6px}.cd-co a{border:1px solid var(--cd-line);border-radius:99px;padding:5px 11px;font-size:13px;text-decoration:none;color:inherit}.cd-co a:hover{border-color:var(--cd-ink3)}
  .cd-news p{color:inherit;font-size:14px;line-height:1.5}
  .cd-src{font-size:12.5px;color:var(--cd-ink3);margin-top:12px}
  .cd-hide{display:none}
  @media(max-width:860px){.cd-grid{grid-template-columns:minmax(0,1fr)}.cd-fig{height:230px}}`;
  document.head.appendChild(css);

  const g = (D.growth || []).filter(p => typeof p[1] === 'number'), lg = g[g.length - 1], W = (D.world_growth || []).filter(p => typeof p[1] === 'number');
  const span = g.length ? g[g.length - 1][0] - g[0][0] + 1 : 0, gaps = span - g.length;
  const avg = g.length > 2 ? g.reduce((s, p) => s + p[1], 0) / g.length : null;
  const fig = (v, label, sub, cls) => `<div><b${cls ? ` style="color:var(--cd-${cls})"` : ''}>${v}</b><span>${label}</span><em>${sub}</em></div>`;
  const yr = (x, f, sfx = '') => x && typeof x[1] === 'number' ? [f(x[1]), x[0] + sfx] : ['–', 'not reported'];
  const [gdpV, gdpY] = yr(D.gdp, money, ', current US$'), [pcV, pcY] = yr(D.gdppc, money), [inV, inY] = yr(D.infl, v => v.toFixed(1) + '%'), [unV, unY] = yr(D.unemp, v => v.toFixed(1) + '%', ', ILO estimate'), [poV, poY] = yr(D.pop, people);
  const wl = W[W.length - 1];
  const head = avg != null ? `${esc(D.name)} grew ${avg.toFixed(1)}% a year on average, ${g[0][0]}–${lg[0]}` : g.length ? `${esc(D.name)}: real GDP growth` : 'No growth history in the World Bank snapshot';
  const peers = (D.peers || []).map(p => `<a href="countries/${esc(p.cc)}"${p.cc === D.cc ? ' class="on" aria-current="page"' : ''}><b style="font-weight:inherit">${esc(p.name)}</b><span>${money(p.gdp)}</span><span>${typeof p.growth === 'number' ? sign(p.growth) : '–'}</span></a>`).join('');
  const cos = (D.companies || []).map(c => `<a href="companies/${esc(c.slug)}">${esc(c.name)}</a>`).join('');
  const brief = D.brief ? `<p class="cd-src" style="margin:0 0 8px">${D.brief.n} articles from ${D.brief.sources} sources, ${date(D.brief.from)} to ${date(D.brief.to)}</p>${D.brief.lines.map(l => `<p><a href="story?id=${encodeURIComponent(l.id)}" style="color:inherit;text-decoration:none">${esc(l.x)}</a></p>`).join('')}<a class="cd-tag" href="briefing?c=${esc(D.cc)}">Full weekly briefing</a>` : '';

  mount.className = 'cd';
  mount.innerHTML = `<div class="cd-top"><div><small>Economy · ${esc(D.source)}, snapshot ${date(D.asof)}</small><h1><img src="assets/globe/flags/${esc(D.cc)}.svg" alt="" width="44" height="32">${esc(D.name)}</h1></div>
    <div class="cd-tags">${D.rank ? `<span class="cd-tag">World rank by GDP<b>${D.rank}</b></span>` : ''}${D.company_count ? `<span class="cd-tag">Companies on Investedia<b>${D.company_count}</b></span>` : ''}<a class="cd-tag" href="assets/globe/app?country=${encodeURIComponent(D.globe_name || D.name)}">On the globe</a></div></div>
  <div class="cd-figs">${fig(gdpV, 'GDP', gdpY)}${fig(lg ? sign(lg[1]) : '–', 'Real growth', lg ? lg[0] + (wl ? ', world ' + sign(wl[1]) : '') : 'not reported', lg ? (lg[1] < 0 ? 'dn' : 'up') : '')}${fig(pcV, 'GDP per person', pcY)}${fig(inV, 'Inflation', inY)}${fig(unV, 'Unemployment', unY)}${fig(poV, 'People', poY)}</div>
  <div class="cd-grid"><div class="cd-card cd-chart"><h2>${head}</h2><div class="cd-key"><span><i></i>${esc(D.name)}</span>${W.length ? '<span><i class="w"></i>World</span>' : ''}</div><div class="cd-fig" role="img" aria-label="${esc(head)}"></div>
    <p class="cd-src">Real GDP growth, annual %. ${gaps > 0 ? gaps + (gaps === 1 ? ' missing year is' : ' missing years are') + ' left as gaps.' : ''} Other figures are the latest value the World Bank reports for each series, so their years can differ. Source: <a href="${esc(D.source_url)}" rel="noopener">${esc(D.source)}</a> (${esc(D.license)}). Not investment advice.</p></div>
    <div class="cd-side">${peers ? `<div class="cd-card"><h2>Similar-sized economies</h2><p>By GDP, with latest real growth</p><div class="cd-rows">${peers}</div></div>` : ''}
      ${cos ? `<div class="cd-card"><h2>Companies from ${esc(D.name)}</h2><div class="cd-co">${cos}</div></div>` : ''}
      ${brief ? `<div class="cd-card cd-news"><h2>This week in ${esc(D.name)}</h2>${brief}</div>` : ''}</div></div>`;
  // the page's own title and plain indicator list repeat what the dossier shows; keep them for readers without JavaScript
  document.querySelector('.page-head')?.classList.add('cd-hide');
  document.querySelectorAll('[data-cd-dup]').forEach(n => n.classList.add('cd-hide'));

  const box = mount.querySelector('.cd-fig');
  const draw = () => {
    const w = box.clientWidth, h = box.clientHeight, m = { l: 38, r: 12, t: 14, b: 24 };
    const all = g.concat(W); if (!all.length || w < 40) { box.innerHTML = ''; return; }
    const x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0]));
    let y0 = Math.min(0, ...all.map(p => p[1])), y1 = Math.max(0, ...all.map(p => p[1])); const pad = (y1 - y0) * .08 || 1; y0 -= pad; y1 += pad;
    const X = x => m.l + (x - x0) / (x1 - x0 || 1) * (w - m.l - m.r), Y = y => m.t + (y1 - y) / (y1 - y0) * (h - m.t - m.b);
    const step = y1 - y0 > 24 ? 10 : y1 - y0 > 12 ? 5 : y1 - y0 > 6 ? 2 : 1; let s = '';
    for (let v = Math.ceil(y0 / step) * step; v <= y1; v += step) s += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" stroke-opacity="${v === 0 ? .45 : .12}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${v}%</text>`;
    const every = w < 380 ? 3 : w < 560 ? 2 : 1;
    for (let x = x0; x <= x1; x++) if ((x - x0) % every === 0 || x === x1) s += `<text x="${X(x)}" y="${h - 5}" text-anchor="middle">${w < 460 ? "'" + String(x).slice(2) : x}</text>`;
    const path = pts => { let d = '', prev = null; for (const [x, y] of pts) { d += (prev !== null && x === prev + 1 ? 'L' : 'M') + X(x).toFixed(1) + ' ' + Y(y).toFixed(1); prev = x; } return d; };
    if (W.length) s += `<path d="${path(W)}" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="4 4"/>`;
    s += `<path d="${path(g)}" fill="none" stroke="#FF7A1A" stroke-width="2.6" stroke-linejoin="round"/>` + g.map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="3" fill="#FF7A1A"><title>${x}: ${sign(y)}</title></circle>`).join('');
    if (lg) s += `<text x="${Math.min(X(lg[0]), w - m.r)}" y="${Y(lg[1]) - 9}" text-anchor="end" style="fill:#FF7A1A;font-weight:600">${sign(lg[1])}</text>`;
    box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" style="color:var(--cd-ink3)">${s}</svg>`;
  };
  draw(); if (window.ResizeObserver) new ResizeObserver(draw).observe(box);
})();
