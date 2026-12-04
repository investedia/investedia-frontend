/* Investedia financial-history chart (shared by research articles and company profiles). SEC XBRL series, values as most recently
   reported. Exposes window.InvFin = { chart(series) -> html, wire(container) }. Not investment advice. */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Financial chart for corporate articles: SEC XBRL series as most recently reported (later filings carry the company's restatements and
  // split adjustments). Metrics: revenue and net income, revenue growth, net margin, diluted EPS, dividends per share, buybacks; annual or quarterly.
  function chart(S) {
    if (!S || !(S.years || []).length) return '';
    const u = S.unit || '', FS = innerWidth < 600 ? 19 : 11;
    const big = v => { const a = Math.abs(v); return (v < 0 ? '−' : '') + (a >= 1e12 ? (a / 1e12).toFixed(2) + 'T' : a >= 1e9 ? (a / 1e9).toFixed(1) + 'B' : (a / 1e6).toFixed(0) + 'M'); };
    const pct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%', ps = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
    const win = (L, hit) => { const i = L.findIndex(hit), e = i < 0 ? L.length : Math.min(L.length, Math.max(i + 3, 8)); return [Math.max(0, e - 8), e]; };
    const AA = S.years.filter(y => y.rev != null), [a0, a1] = win(AA, y => S.fy != null && String(y.fy) === String(S.fy));
    const A = AA.slice(a0, a1).map(y => ({ k: String(y.fy), on: S.fy != null && String(y.fy) === String(S.fy), ...y }));
    const QQ = (S.quarters || []).filter(q => q.rev != null), [q0, q1] = win(QQ, q => q.end === S.qend), Q = QQ.slice(q0, q1).map(q => ({ k: q.end.slice(0, 7), on: q.end === S.qend, ...q }));
    // growth: annual vs the previous fiscal year; quarterly vs the same quarter a year earlier (four reported quarters back)
    const grow = (L, lag) => L.map((p, i) => { const b = L === A ? AA[a0 + i - 1] : QQ.find(q => Math.abs((new Date(p.end) - new Date(q.end)) / 864e5 - 365) <= 20); return { ...p, v: b && b.rev > 0 && Math.abs(new Date(p.end) - new Date(b.end)) < 400 * 864e5 ? (p.rev / b.rev - 1) * 100 : null }; });
    const M = { rev: ['Revenue and net income', null], gr: ['Revenue growth', pct], mg: ['Net margin', pct], eps: ['Diluted EPS', ps], dps: ['Dividends per share', ps], bb: ['Share buybacks', big] };
    const bars = (P, fmt, title) => { const V = P.filter(p => p.v != null); if (V.length < 2) return '<p class="t-sm">Not enough reported periods for this measure.</p>';
      const W = 640, H = 200, bw = W / P.length, mx = Math.max(...V.map(p => Math.abs(p.v))) || 1, neg = V.some(p => p.v < 0), base = neg ? 100 : 160, k = (neg ? 80 : 130) / mx;
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:720px;display:block" role="img" aria-label="${esc(title)}">` + P.map((p, i) => { const x = i * bw + bw * .25, h = p.v == null ? 0 : Math.max(1, Math.abs(p.v) * k);
        return (p.v == null ? '' : `<rect x="${x}" y="${p.v >= 0 ? base - h : base}" width="${bw * .5}" height="${h}" rx="3" fill="${p.v < 0 ? '#e5484d' : p.on ? '#FF7A1A' : 'rgba(255,255,255,.3)'}"><title>${esc(p.k)} ${esc(title)} ${fmt(p.v)}</title></rect>`)
          + `<text x="${x + bw * .25}" y="${H - 22}" text-anchor="middle" font-size="${FS}" fill="${p.on ? '#fff' : '#9a9a9a'}">${esc(p.k)}</text>`
          + (p.v != null && (p.on || i === P.length - 1) ? `<text x="${x + bw * .25}" y="${p.v >= 0 ? base - h - 6 : base + h + 13}" text-anchor="middle" font-size="${FS}" fill="#fff">${fmt(p.v)}</text>` : ''); }).join('')
        + `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="rgba(255,255,255,.15)"/></svg>`; };
    const dual = P => { const mx = Math.max(...P.map(y => Math.max(y.rev || 0, Math.abs(y.ni || 0)))) || 1, W = 640, H = 200, bw = W / P.length, base = 160, sc = v => Math.max(1, Math.abs(v) / mx * 130);
      return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:720px;display:block" role="img" aria-label="Revenue and net income, ${esc(u)}">` + P.map((y, i) => { const x = i * bw + bw * .18, h = sc(y.rev), nh = y.ni != null ? sc(y.ni) : 0;
        return `<rect x="${x}" y="${base - h}" width="${bw * .32}" height="${h}" rx="3" fill="${y.on ? '#FF7A1A' : 'rgba(255,255,255,.28)'}"><title>${esc(y.k)} revenue ${u} ${big(y.rev)}</title></rect>`
          + (y.ni != null ? `<rect x="${x + bw * .34}" y="${y.ni >= 0 ? base - nh : base}" width="${bw * .3}" height="${nh}" rx="3" fill="${y.ni >= 0 ? (y.on ? '#ffb27a' : 'rgba(255,170,110,.55)') : '#e5484d'}"><title>${esc(y.k)} net income ${u} ${big(y.ni)}</title></rect>` : '')
          + `<text x="${x + bw * .3}" y="${base + 16}" text-anchor="middle" font-size="${FS}" fill="${y.on ? '#fff' : '#9a9a9a'}">${esc(y.k)}</text>`
          + (y.on || i === P.length - 1 ? `<text x="${x + bw * .3}" y="${base - h - 6}" text-anchor="middle" font-size="${FS}" fill="#fff">${big(y.rev)}</text>` : ''); }).join('')
        + `<line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="rgba(255,255,255,.15)"/></svg>`; };
    const panel = (P, m, per) => { if (P.length < 2) return '';
      const val = { gr: null, mg: p => p.ni != null && p.rev > 0 ? p.ni / p.rev * 100 : null, eps: p => p.eps, dps: p => p.dps, bb: p => p.buyback }[m];
      const body = m === 'rev' ? dual(P) : m === 'gr' ? bars(grow(P, 4), pct, 'revenue growth') : bars(P.map(p => ({ ...p, v: val(p) ?? null })), M[m][1], M[m][0]);
      return `<div class="rs-fp" data-p="${per}-${m}" hidden>${body}</div>`; };
    const ms = ['rev', 'gr', 'mg', 'eps', 'dps', 'bb'].filter(m => m === 'rev' || m === 'gr' || A.some(y => ({ mg: y.ni, eps: y.eps, dps: y.dps, bb: y.buyback })[m] != null));
    const per = S.qend && Q.length > 1 ? 'q' : 'a', tab = ms.includes(S.tab) ? S.tab : 'rev';
    const pan = ms.map(m => panel(A, m, 'a')).join('') + (Q.length > 1 ? ['rev', 'gr', 'mg', 'eps'].map(m => panel(Q, m, 'q')).join('') : '');
    const btn = (k, l, on, at) => `<button type="button" class="chip${on ? ' on' : ''}" ${at}="${k}">${l}</button>`;
    return `<h2 class="sh" style="margin-top:22px">Financial history</h2><figure class="rs-fin" style="margin:0" data-per="${per}" data-m="${tab}">`
      + `<div class="rs-fin-tabs" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">${ms.map(m => btn(m, M[m][0], m === tab, 'data-fm')).join('')}</div>`
      + (Q.length > 1 ? `<div class="rs-fin-tabs" style="display:flex;gap:6px;margin-bottom:8px">${btn('a', 'Annual', per === 'a', 'data-fper')}${btn('q', 'Quarterly', per === 'q', 'data-fper')}</div>` : '')
      + pan + `<figcaption class="t-sm">${S.fy != null || S.qend ? 'Highlighted (orange): this article\'s period · ' : ''}red: negative value · amounts in ${esc(u)}, per-share in ${esc(u)} per share. Fiscal periods as defined by the company; values as most recently reported, including later restatements. ${(S.splits || []).length ? 'Per-share values are adjusted for share splits (' + S.splits.map(x => (x.factor >= 1 ? x.factor + '-for-1' : '1-for-' + Math.round(1 / x.factor)) + ' reported from ' + esc(x.from.slice(0, 7))).join(', ') + '), including periods SEC data still shows on the old basis.' : ''} Quarterly bars are three-month periods from 10-Q reports (the fourth quarter is reported only in the annual report). Revenue is the line the company tags as revenue; banks and insurers define it differently. Source: SEC EDGAR XBRL company facts.</figcaption></figure>`;
  }
  function wire(box) {
    const f = box.querySelector('.rs-fin'); if (!f) return;
    const show = () => { const per = f.dataset.per, m = f.dataset.m; let hit = false;
      f.querySelectorAll('.rs-fp').forEach(d => { const on = d.dataset.p === per + '-' + m; d.hidden = !on; hit = hit || on; });
      if (!hit) { f.dataset.m = 'rev'; f.querySelector(`.rs-fp[data-p="${per}-rev"]`).hidden = false; }
      f.querySelectorAll('[data-fm]').forEach(b => { b.classList.toggle('on', b.dataset.fm === f.dataset.m); b.disabled = !f.querySelector(`.rs-fp[data-p="${per}-${b.dataset.fm}"]`); });
      f.querySelectorAll('[data-fper]').forEach(b => b.classList.toggle('on', b.dataset.fper === per)); };
    f.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.fm) f.dataset.m = b.dataset.fm; if (b.dataset.fper) f.dataset.per = b.dataset.fper; show(); });
    show();
  }
  window.InvFin = { chart, wire };
})();
