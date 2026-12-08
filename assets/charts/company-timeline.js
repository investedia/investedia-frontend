/* Company financial timeline · Style 1 · C2 "Timeline + events feed" (owner pick, 4 Dec 2026). Self-contained.
   Usage:  <script src="/assets/charts/inv-chart.js"></script><script src="/assets/charts/company-timeline.js"></script>
           InvCompanyTimeline.mount(el, { companyId: 'nvidia' | 'lei:…', name: 'NVIDIA' })  → Promise<{ destroy } | null>
   Data:   assets/charts/companies/index.json + b-<nn>.json (32 buckets) (tools/charts/build_company_timeline.py), SEC EDGAR via Corporate Intelligence.
   Rules (owner): verified figures only; annual and quarterly kept separate; real gaps shown, never bridged; a spin-off breaks
   the line (accounting scope); earnings per share and dividends per share are held until the split-adjustment audit is complete.
   Nothing renders (el stays empty and hidden) when there is no data for the company. Not investment advice. */
(function () {
  if (window.InvCompanyTimeline) return;
  const BASE = (document.currentScript && document.currentScript.src.replace(/[^/]*$/, '')) || '/assets/charts/';
  const DAY = 864e5, YEAR = 365.2425 * DAY;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fd = x => { const d = new Date(x); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // reporting currency comes from the filing data (series "unit"); figures are never converted
  const CUR = { USD: ['$', 'US dollars'], EUR: ['€', 'euros'], GBP: ['£', 'pounds sterling'], JPY: ['¥', 'Japanese yen'], CNY: ['CN¥', 'Chinese yuan'], CAD: ['C$', 'Canadian dollars'],
    BRL: ['R$', 'Brazilian reais'], MXN: ['MX$', 'Mexican pesos'], TWD: ['NT$', 'New Taiwan dollars'], INR: ['₹', 'Indian rupees'], KRW: ['₩', 'South Korean won'], AUD: ['A$', 'Australian dollars'], HKD: ['HK$', 'Hong Kong dollars'], CHF: ['CHF ', 'Swiss francs'] };
  const money = unit => { const u = String(unit || 'USD').toUpperCase(), c = CUR[u] || [u + ' ', u];
    return { code: u, name: c[1], fmt: v => (v < 0 ? '−' : '') + c[0] + (window.InvChart ? InvChart.fmtBig(Math.abs(v)) : Math.abs(v)) }; };
  const FAM = { split: ['÷', 'Stock split', .9], spin_off: ['↗', 'Spin-off', .95], acquisition: ['A', 'Acquisition', .85], dividend: ['D', 'Dividend', .45], earnings: ['E', 'Earnings', .4], buyback: ['B', 'Buyback', .4] };
  const MET = { rev: ['Revenue', true], ni: ['Net income', true], buyback: ['Share buybacks', false] };   // [label, has quarters]
  const PER = [['3Y', 3], ['5Y', 5], ['10Y', 10], ['All', 0]];
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  let idxP = null;

  const STYLE = `.ivs1{--c-bg:var(--bg-2,#111113);--c-hi:var(--card-hi,#1d1d20);--c-line:var(--line,#29292D);--c-soft:var(--line-soft,#1f1f23);--c-fg:var(--fg,#fff);--c-fg2:var(--fg-2,#A1A1AA);--c-fg3:var(--fg-3,#8B8B94);--c-acc:var(--accent,#FF7A1A);--c-up:var(--up,#22C55E);--c-dn:var(--down,#ff7373);font:400 14px/1.45 Inter,system-ui,sans-serif;font-feature-settings:'tnum' 1;color:var(--c-fg)}
.ivs1 *{box-sizing:border-box;min-width:0}.ivs1 button{font:inherit;color:inherit}
.ivs1 .ivs-duo{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;align-items:start}
.ivs1 .ivs-card{border:1px solid var(--c-line);border-radius:12px;background:var(--c-bg)}
.ivs1 .ivs-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-bottom:1px solid var(--c-line)}
.ivs1 .ivs-tabs>button{all:unset;box-sizing:border-box;padding:14px 18px;border-right:1px solid var(--c-line);cursor:pointer;transition:background .15s}.ivs1 .ivs-tabs>button:last-child{border-right:0}.ivs1 .ivs-tabs>button:hover{background:color-mix(in srgb,var(--c-hi) 60%,transparent)}
.ivs1 .ivs-tabs>button:disabled{opacity:.45;cursor:default}.ivs1 .ivs-tabs>button.ivs-on{box-shadow:inset 0 -2px 0 var(--c-fg)}.ivs1 .ivs-tabs>button:focus-visible{outline:2px solid var(--c-acc);outline-offset:-2px}
.ivs1 .ivs-tabs small{color:var(--c-fg3);font-size:12.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ivs1 .ivs-tabs b{font-size:24px;letter-spacing:-.02em;font-weight:600;display:block;line-height:1.25}
.ivs1 .ivs-tabs .ivs-d{font-size:12px;color:var(--c-fg2);white-space:nowrap}
.ivs1 .ivs-ab{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;font-size:10px;font-weight:700;color:#0a0a0b;vertical-align:1px;font-style:normal;margin-right:4px}.ivs1 .ivs-ab.ivs-up{background:var(--c-up)}.ivs1 .ivs-ab.ivs-dn{background:var(--c-dn)}
.ivs1 .ivs-body{padding:14px 18px 16px}.ivs1 .ivs-bar1{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}
.ivs1 .ivs-legend{display:flex;gap:14px;font-size:12.5px;color:var(--c-fg2)}.ivs1 .ivs-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
.ivs1 .ivs-ctl{display:flex;gap:6px;flex-wrap:wrap}.ivs1 .ivs-seg{display:inline-flex;gap:2px;border:1px solid var(--c-line);border-radius:8px;padding:2px}
.ivs1 .ivs-seg button{border:0;background:none;color:var(--c-fg2);font-size:12.5px;padding:5px 10px;cursor:pointer;border-radius:6px;white-space:nowrap}.ivs1 .ivs-seg button.ivs-on{color:var(--c-fg);background:var(--c-hi)}.ivs1 .ivs-seg button:disabled{opacity:.35;cursor:default}
.ivs1 .ivs-note{font-size:12px;color:var(--c-fg3);margin-top:8px}.ivs1 .ivs-note b{color:var(--c-fg2);font-weight:600}
.ivs1 .ivs-src{color:var(--c-fg3);font-size:11.5px;margin-top:10px}
.ivs1 .ivs-feed{max-height:640px;overflow:auto}.ivs1 .ivs-feed .ivs-hd{padding:14px 16px;border-bottom:1px solid var(--c-line);position:sticky;top:0;background:var(--c-bg);z-index:1;border-radius:12px 12px 0 0}.ivs1 .ivs-feed .ivs-hd b{font-size:14px}
.ivs1 .ivs-feed small{color:var(--c-fg3);font-size:12px}.ivs1 .ivs-it{padding:12px 16px;border-bottom:1px solid var(--c-soft);cursor:pointer}.ivs1 .ivs-it:hover{background:color-mix(in srgb,var(--c-hi) 60%,transparent)}.ivs1 .ivs-it.ivs-on{background:var(--c-hi);box-shadow:inset 2px 0 0 var(--c-acc)}
.ivs1 .ivs-it .ivs-h{font-weight:500;margin:2px 0;line-height:1.35}.ivs1 .ivs-it .ivs-x{display:none;color:var(--c-fg2);font-size:13px;margin-top:6px}.ivs1 .ivs-it.ivs-on .ivs-x{display:block}.ivs1 .ivs-it .ivs-x p{margin:0 0 6px}.ivs1 .ivs-it a{color:var(--c-fg);margin-right:10px;font-size:12.5px;text-decoration:underline;text-decoration-color:var(--c-line);text-underline-offset:3px}
.ivs1 .ivs-fam,.ivs1 .ivs-chips i{display:inline-grid;place-items:center;width:16px;height:16px;border-radius:50%;background:var(--c-fg);color:var(--c-bg);font-size:9.5px;font-weight:700;margin-right:6px;font-style:normal}
.ivs1 .ivs-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.ivs1 .ivs-chips button{border:1px solid var(--c-line);background:none;color:var(--c-fg2);border-radius:99px;padding:3px 10px;font-size:12px;cursor:pointer}.ivs1 .ivs-chips button.ivs-on{color:var(--c-fg);background:var(--c-hi)}.ivs1 .ivs-chips i{width:15px;height:15px;font-size:9px;margin-right:5px}
.ivs1 .ivs-empty{padding:16px;color:var(--c-fg3);font-size:13px}
.ivs1 .ivc{display:flex;flex-direction:column}.ivs1 .ivc-top,.ivs1 .ivc-meta,.ivs1 .ivc-ti,.ivs1 .ivc-ohlc,.ivs1 .ivc-state,.ivs1 .ivc-sr{display:none}
.ivs1 .ivc-plot{position:relative;height:var(--h,420px);cursor:crosshair;touch-action:pan-y;outline:none;user-select:none}.ivs1 .ivc-c{position:absolute;inset:0;width:100%;height:100%}
.ivs1 .ivc-x{position:absolute;inset:0;pointer-events:none;z-index:2}.ivs1 .ivc-x i,.ivs1 .ivc-x>span{position:absolute;left:0;top:0}.ivs1 .ivc-xl{width:1px;background:var(--ivc-cross)}.ivs1 .ivc-yl{height:0;border-top:1px dashed var(--ivc-cross)}
.ivs1 .ivc-dots i{width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:50%;border:2px solid var(--ivc-bg)}
.ivs1 .ivc-xc,.ivs1 .ivc-yc{background:var(--ivc-chip);color:var(--ivc-chipink);font-size:10.5px;font-weight:600;border-radius:3px;padding:2px 6px;white-space:nowrap;line-height:14px}
.ivs1 .ivc-tip{position:absolute;left:0;top:0;pointer-events:none;background:var(--card,#171719);border:1px solid var(--c-line);border-radius:10px;padding:8px 10px;font-size:12px;min-width:170px;max-width:280px;z-index:3;box-shadow:0 10px 30px rgba(0,0,0,.25)}
.ivs1 .ivc-th{color:var(--c-fg3);font-size:11px;margin-bottom:3px}.ivs1 .ivc-tr{display:grid;grid-template-columns:8px 1fr auto;gap:8px;align-items:center}.ivs1 .ivc-tr i{width:8px;height:8px;border-radius:50%}.ivs1 .ivc-tr span{color:var(--c-fg2)}.ivs1 .ivc-tr b{font-weight:600}.ivs1 .ivc-te{color:var(--c-acc);margin-top:4px;font-weight:500;white-space:normal}
@media (max-width:900px){.ivs1 .ivs-duo{grid-template-columns:minmax(0,1fr)}.ivs1 .ivs-feed{max-height:440px}}
@media (max-width:600px){.ivs1 .ivs-vy,.ivs1 .ivs-fy{display:none}.ivs1 .ivs-tabs .ivs-d{white-space:normal}.ivs1 .ivs-tabs>button{padding:10px 12px}.ivs1 .ivs-tabs b{font-size:19px}.ivs1 .ivs-tabs small{font-size:11.5px}.ivs1 .ivs-body{padding:12px}}`;
  function style() { if (document.getElementById('ivs1-css')) return; const s = document.createElement('style'); s.id = 'ivs1-css'; s.textContent = STYLE; document.head.append(s); }

  // ---------- data rules ----------
  const spins = c => c.events.filter(e => e.family === 'spin_off').map(e => Date.parse(e.d));
  // one series per period type; a NaN point marks a real gap (missing fiscal year or quarter) or a scope break at a spin-off
  function points(c, m, step) {
    const src = step === '1Q' ? c.quarters : c.years, P = src.filter(p => p[m] != null).map(p => ({ x: Date.parse(p.end), v: p[m] }));
    const brk = spins(c), X = [], Y = [], seg = []; let sg = 0;
    // scope breaks from the series (Corporate Intelligence): a later filing re-reported the next period on a different scope
    const sb = (c.scope_breaks || []).map(b => [Date.parse(b.between[0]), Date.parse(b.between[1])]);
    P.forEach((p, i) => { const pr = P[i - 1];
      if (pr) { const cross = brk.some(b => pr.x < b && p.x >= b) || sb.some(b => b[0] === pr.x && b[1] === p.x), gap = (p.x - pr.x) > (step === '1Q' ? 120 : 400) * DAY;
        if (cross || gap) { X.push((pr.x + p.x) / 2); Y.push(NaN); seg.push(-1); } if (cross) sg++; }
      X.push(p.x); Y.push(p.v); seg.push(sg); });
    return { x: X, y: Y, seg };
  }
  function latest(c, m) { const p = points(c, m, '1Y'); let i = p.y.length - 1; while (i >= 0 && isNaN(p.y[i])) i--; if (i < 0) return null;
    const j = i - 1 >= 0 && !isNaN(p.y[i - 1]) ? i - 1 : -1;   // previous fiscal year only if adjacent (no gap, same scope)
    const ok = j >= 0 && p.seg[j] === p.seg[i] && Math.abs((p.x[i] - p.x[j]) / DAY - 365) < 25 && p.y[j];
    return { v: p.y[i], x: p.x[i], yoy: ok ? (p.y[i] / p.y[j] - 1) * 100 : null, neg: ok && p.y[j] < 0 }; }
  function events(c, on, name) { const out = [];
    for (const s of c.splits || []) if (s.factor > 0) out.push({ id: 'split-' + s.from, x: Date.parse(s.from), family: 'split', p: .9, short: 'Stock split', label: s.factor >= 1 ? `${s.factor}-for-1 stock split` : `1-for-${Math.round(1 / s.factor)} reverse stock split`, split: s });
    for (const e of c.events) { const f = FAM[e.family]; if (f) out.push({ id: e.id, x: Date.parse(e.d), family: e.family, p: f[2], label: e.headline, short: f[1], a: e }); }
    return out.filter(e => on.has(e.family)).sort((a, b) => a.x - b.x); }
  // a labelled marker at each scope change in this view (annual breaks only on the annual view, quarterly on quarterly)
  function scopeBands(c, step, C, m) { const ends = new Set((step === '1Q' ? c.quarters : c.years).filter(p => p[m] != null).map(p => p.end));
    return (c.scope_breaks || []).filter(b => ends.has(b.between[0]) && ends.has(b.between[1])).map(b => { const a = Date.parse(b.between[0]), z = Date.parse(b.between[1]), m = (a + z) / 2;
      return { x0: m - 2 * DAY, x1: m, fill: 'rgba(0,0,0,0)', edge: C.acc, label: 'Scope change', ink: C.fg3 }; }); }
  const badge = L => !L || L.yoy == null || L.neg ? '<span>no comparable year</span>' : `<i class="ivs-ab ${L.yoy >= 0 ? 'ivs-up' : 'ivs-dn'}">${L.yoy >= 0 ? '↑' : '↓'}</i>${Math.abs(L.yoy).toFixed(1)}%<span class="ivs-vy"> vs prior year</span>`;
  function body(e) {
    if (e.split) return `<p>Per-share history is held until the split-adjustment audit is complete. Revenue, net income and buybacks are company totals and are not affected by splits.</p><span style="font-size:12px">Evidence: later SEC filings re-report earlier periods at this ratio.</span>`;
    const a = e.a; return `<p>${esc(a.summary || '')}</p>${a.family === 'spin_off' ? '<p><b>Accounting scope:</b> periods before this date include the spun-off business; the line breaks here and growth is not computed across it.</p>' : ''}
      <div>${(a.sources || []).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('')}<a href="/history?id=${esc(a.id)}">Open the article</a></div>`; }

  async function mount(el, opt) {
    opt = opt || {}; if (!el || !window.InvChart) return null; style();
    idxP = idxP || get(BASE + 'companies/index.json'); const idx = await idxP; const slug = idx && idx.ids && idx.ids[opt.companyId];
    const b = slug && idx.bucket && idx.bucket[slug] && await get(BASE + 'companies/b-' + idx.bucket[slug] + '.json'), c = b && b[slug];
    if (!c || !c.years.length) { el.hidden = true; return null; }
    el.hidden = false; el.classList.add('ivs1');
    const cur = money(c.unit), big = cur.fmt;
    const css = n => getComputedStyle(el).getPropertyValue(n).trim();
    const has = m => c.years.some(y => y[m] != null);
    const st = { m: has('rev') ? 'rev' : 'ni', res: '1Y', per: 'All', on: new Set(Object.keys(FAM)), sel: null };
    let ch = null;
    const narrow = () => el.clientWidth < 600;
    function build() {
      if (ch) ch.destroy(); const C = { bg: css('--c-bg'), line: css('--c-line'), hi: css('--c-hi'), fg: css('--c-fg'), fg2: css('--c-fg2'), fg3: css('--c-fg3'), acc: css('--c-acc') };
      if (!MET[st.m][1]) st.res = '1Y'; if (st.res === '1Q' && !c.quarters.some(q => q[st.m] != null)) st.res = '1Y';
      const ev = events(c, st.on, opt.name), m = st.m, step = st.res, p = points(c, m, step), bars = step === '1Q' || m === 'buyback';
      let { x, y, seg } = p; if (bars) { const k = y.map(v => !isNaN(v)); x = x.filter((_, i) => k[i]); y = y.filter((_, i) => k[i]); seg = seg.filter((_, i) => k[i]); }
      const end = Date.parse((c.quarters.at(-1) && c.quarters.at(-1).end > c.years.at(-1).end ? c.quarters.at(-1) : c.years.at(-1)).end), yrs = PER.find(q => q[0] === st.per)[1];
      const quarterNote = step === '1Q' ? ' Quarters are as filed; a missing bar is a quarter with no separately reported, comparable figure (often the fourth, which is only in the annual report).' : ' A break in the line is a fiscal year with no comparable figure (not reported, or the company changed its fiscal year-end).';
      el.innerHTML = `<div class="ivs-duo"><div><div class="ivs-card"><div class="ivs-tabs" role="tablist">${Object.keys(MET).map(k => { const L = has(k) ? latest(c, k) : null; return `<button role="tab" aria-selected="${k === m}" class="${k === m ? 'ivs-on' : ''}" data-m="${k}" ${has(k) ? '' : 'disabled'}><small>${MET[k][0]}${L ? '<span class="ivs-fy"> · FY ' + new Date(L.x).getUTCFullYear() + '</span>' : ''}</small><b>${L ? big(L.v) : '—'}</b><span class="ivs-d">${L ? badge(L) : 'not reported'}</span></button>`; }).join('')}</div>
        <div class="ivs-body"><div class="ivs-bar1"><div class="ivs-legend"><span><i style="background:${C.fg}"></i>${MET[m][0]} · ${step === '1Q' ? 'quarterly' : 'fiscal years'}</span><span><i style="background:${C.acc}"></i>Events</span></div>
          <div class="ivs-ctl"><div class="ivs-seg">${PER.map(([l]) => `<button data-p="${l}" class="${l === st.per ? 'ivs-on' : ''}">${l}</button>`).join('')}</div><div class="ivs-seg">${[['1Q', 'Quarterly'], ['1Y', 'Annual']].map(([r, l]) => `<button data-r="${r}" class="${st.res === r ? 'ivs-on' : ''}" ${r === '1Q' && !MET[m][1] ? 'disabled' : ''}>${l}</button>`).join('')}</div></div></div>
          <div class="ivs-plot" style="--h:${narrow() ? 300 : 430}px"></div>
          <div class="ivs-note"><b>As reported</b> totals in ${cur.code === 'USD' ? 'US dollars' : esc(cur.name) + ' (' + cur.code + '), the currency the company reports in'}, from SEC filings.${quarterNote}${(c.scope_breaks || []).length ? ' A dashed orange line marks a change in accounting scope (a later filing re-reported the next period on a different basis, for example after a spin-off or sale); growth is not computed across it.' : ''} Earnings per share and dividends per share are held until the split-adjustment audit is complete.</div></div></div>
        <p class="ivs-src">${esc(c.source)}. Not investment advice.</p></div>
        <div class="ivs-card ivs-feed"><div class="ivs-hd"><b>Events</b> <small>${ev.length} · newest first</small><div class="ivs-chips">${Object.entries(FAM).map(([k, f]) => `<button data-f="${k}" class="${st.on.has(k) ? 'ivs-on' : ''}"><i>${f[0]}</i>${f[1]}</button>`).join('')}</div></div>
          ${ev.length ? ev.slice().reverse().map(e => `<div class="ivs-it ${e.id === st.sel ? 'ivs-on' : ''}" data-e="${esc(e.id)}"><small><span class="ivs-fam">${FAM[e.family][0]}</span>${fd(e.x)} · ${esc(e.short)}</small><div class="ivs-h">${esc(e.split ? (opt.name ? opt.name + ': ' : '') + e.label : e.a.headline)}</div><div class="ivs-x">${body(e)}</div></div>`).join('') : '<div class="ivs-empty">No published articles for the selected event types.</div>'}</div></div>`;
      ch = InvChart.create(el.querySelector('.ivs-plot'), {
        series: [{ id: m, name: MET[m][0], unit: 'usd', color: bars ? C.fg3 : C.fg, kind: bars ? 'bar' : 'line', area: !bars, dots: false, width: 1.6, fmt: big,
          res: [{ step, label: step === '1Q' ? 'Quarterly (fiscal)' : 'Annual (fiscal years)', dateStep: step === '1Q' ? 'FQ' : 'FY', slot: step === '1Q' ? 91.3 * DAY : YEAR, x, y, seg }] }],
        bands: scopeBands(c, step, C, m), units: { usd: { name: cur.code, axis: v => big(v).replace(/\.0+(?=[A-Za-z]*$)/, ''), fmt: big } }, axisW: n => n ? 50 : 60, events: ev, zero: true, padX: .01, meta: false, note: false, endLabels: false,
        home: yrs ? [end - yrs * YEAR, end + 50 * DAY] : null,
        theme: { bg: C.bg, grid: C.line, gridDash: [3, 4], gridX: 'rgba(0,0,0,0)', zero: C.line, axis: C.fg3, axisStrong: C.fg2, cross: C.fg3, accent: C.acc, labelHi: C.fg, guide: C.line, chip: C.hi, chipInk: C.fg, pillBg: C.hi, endInk: C.bg,
          font: 'Inter, system-ui, sans-serif', fs: 11.5, lw: 1.6, area: true, areaA: .12, axisSide: 'left', xTicks: 'none', crossH: false, marker: 'pin', noteHi: C.acc, noteInk: '#0a0a0b', noteRing: C.line, noteText: r => (FAM[r.family] || ['•'])[0] },
        onEvent: e => { if (e) focus(e.id, false); } });
      if (st.sel && ev.some(e => e.id === st.sel)) ch.select(st.sel);
    }
    function focus(id, fromFeed) { st.sel = id; el.querySelectorAll('.ivs-it').forEach(n => n.classList.toggle('ivs-on', n.dataset.e === id)); const n = el.querySelector(`.ivs-it[data-e="${CSS.escape(id)}"]`);
      if (n && !fromFeed) { const f = el.querySelector('.ivs-feed'); f.scrollTo({ top: n.offsetTop - f.querySelector('.ivs-hd').offsetHeight - 8, behavior: 'smooth' }); }
      if (fromFeed) { const v = ch.view, x = (events(c, st.on).find(q => q.id === id) || {}).x; if (x != null && (x < v[0] || x > v[1])) { const w = v[1] - v[0]; ch.setView(x - w / 2, x + w / 2); } ch.select(id); } }
    const onClick = e => { const t = e.target.closest('[data-m],[data-p],[data-r],[data-f],.ivs-it'); if (!t || t.disabled || !el.contains(t)) return;
      if (t.classList.contains('ivs-it')) { if (!e.target.closest('a')) focus(t.dataset.e, true); return; }
      if (t.dataset.p) { st.per = t.dataset.p; el.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('ivs-on', b === t)); const y = PER.find(q => q[0] === st.per)[1];
        const last = Date.parse((c.quarters.at(-1) && c.quarters.at(-1).end > c.years.at(-1).end ? c.quarters.at(-1) : c.years.at(-1)).end); y ? ch.setView(last - y * YEAR, last + 50 * DAY) : ch.reset(); return; }
      if (t.dataset.m) st.m = t.dataset.m; else if (t.dataset.r) st.res = t.dataset.r; else if (t.dataset.f) { st.on.has(t.dataset.f) ? st.on.delete(t.dataset.f) : st.on.add(t.dataset.f); }
      const v = ch && ch.view; build(); if (v && !t.dataset.m && !t.dataset.r) ch.setView(v[0], v[1], true); };
    el.addEventListener('click', onClick);
    let wasNarrow = narrow(); const ro = new ResizeObserver(() => { if (narrow() !== wasNarrow) { wasNarrow = narrow(); const v = ch.view; build(); ch.setView(v[0], v[1], true); } }); ro.observe(el);
    const mo = new MutationObserver(() => { const v = ch.view; build(); ch.setView(v[0], v[1], true); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    build();
    return { slug, get chart() { return ch; }, destroy() { ro.disconnect(); mo.disconnect(); el.removeEventListener('click', onClick); if (ch) ch.destroy(); el.innerHTML = ''; el.classList.remove('ivs1'); } };
  }
  window.InvCompanyTimeline = { mount };
})();
