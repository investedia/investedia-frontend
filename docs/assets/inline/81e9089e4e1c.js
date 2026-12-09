const { icon, fmtP, fmtC, cls, logo, href, cover, areaChart } = UI, M = MOCK;
document.getElementById('art-cover').innerHTML = cover('lead1');
document.getElementById('ai').innerHTML = icon('sparkle') + 'Key points';
document.getElementById('b-save').innerHTML = icon('star') + 'Save';
document.getElementById('tldr').innerHTML = ['September inflation came in above forecasts.', 'Odds of a December Fed cut fell to about 38%.', 'Chip stocks fell, healthcare and Eli Lilly led.'].map(t => `<li>${icon('check')}<span>${t}</span></li>`).join('');
areaChart(document.getElementById('inline-chart'), M.series('SPXday', 78, 7732.5, -0.08, .0025), { height: 180, labels: ['09:30', '12:00', '14:00', '16:00'], fmt: v => v.toLocaleString('en-US', { maximumFractionDigits: 0 }) });
document.getElementById('tags').innerHTML = ['Federal Reserve', 'Inflation', 'S&P 500', 'Semiconductors', 'Earnings'].map(t => `<span class="chip">${t}</span>`).join('');
document.getElementById('mentioned').innerHTML = ['SPX', 'NDX', 'US10Y', 'DELL', 'LLY'].map(s => M.bySym[s]).map(r => `<a class="dd-row" style="padding:10px 18px;border-radius:0;border-bottom:1px solid var(--line-soft)" href="${href(r)}"><span class="ident">${logo(r)}<span><b>${r.c === 'indices' ? r.n : r.s}</b><small>${r.c === 'indices' ? 'Index' : r.n}</small></span></span><span class="num">${fmtP(r)}</span><span class="pill ${cls(r.d)}">${fmtC(r.d, r.y)}</span></a>`).join('');
document.getElementById('related').innerHTML = M.news.slice(3, 7).map(n => `<a class="news-item" ${UI.nhref(n)}><div class="news-meta"><span class="accent" style="font-weight:600">${n.cat}</span><i></i><span>${n.time}</span></div><h3 style="font-size:14px">${UI.esc(n.t)}</h3></a>`).join('');
