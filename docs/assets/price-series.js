// Price series shared by the chart pages: which prices belong to which day, and whether a "1D" line is really from the latest session.
// Rule (owner): real data only. A line is never shown as today's unless its prices are from the latest session.
(root => {
  const DAY = 864e5, iso = ms => new Date(ms).toISOString().slice(0, 10), noon = d => Date.parse(d + 'T12:00:00Z');
  const always = a => a?.t === 'crypto', off = (a, d) => !always(a) && new Date(noon(d)).getUTCDay() % 6 === 0;
  const step = (a, d, n) => { let x = d; do x = iso(noon(x) + n * DAY); while (off(a, x)); return x; };
  // calendar day at the asset's own market (longitude is close enough for the date)
  const localDay = (a, ms) => iso(ms + (Number(a?.lo) || 0) / 15 * 36e5);
  const lastSession = (a, ms) => { const d = localDay(a, ms); return off(a, d) ? step(a, d, -1) : d; };
  const weekdays = (a, from, to) => { let n = 0; for (let d = from; d < to && n < 400; n++) d = step(a, d, 1); return n; };

  // intraday.json -> same entries, without the bars that are not from the latest session (or the one before it)
  function intra(file, now = Date.now()) {
    const out = {};
    for (const [s, v] of Object.entries(file?.s || {})) {
      const t = v?.d1?.t, last = t?.length ? t[t.length - 1] * 1000 : 0, a = { t: /-USD$/.test(s) ? 'crypto' : 'stocks' };
      const fresh = last && last <= now + DAY && (always(a) ? now - last < 1.5 * DAY : weekdays(a, iso(last), lastSession(a, now)) <= 1);
      if (fresh) out[s] = v; else { const { d1, ...rest } = v || {}; out[s] = rest; }
    }
    return out;
  }

  // Dated points per period. a: asset {t, p, sp, lo}; hist: assets/hist file; d1: fresh intraday bars; asof: time of the price.
  // about: true = the day is counted back in trading days because the source has no dates (it can be a day off around holidays).
  function periods(a, { hist = null, d1 = null, asof, price = a.p } = {}) {
    const end = lastSession(a, asof), sp = (a.sp || []).filter(Number.isFinite), D = hist?.freq && hist.freq !== 'daily' ? [] : (hist?.daily || []);
    // Join the history to the asset's own latest closes where two days in a row agree. That skips a last bar saved in the middle
    // of a session, and refuses an outdated file or one from another listing or currency.
    const same = (x, y) => Math.abs(x / y - 1) < 3e-4; let bar = -1, at = -1;
    for (let b = D.length - 1; b >= Math.max(1, D.length - 5) && at < 0; b--) for (let k = sp.length - 1; k >= Math.max(1, sp.length - 10); k--) if (same(sp[k], D[b][4]) && same(sp[k - 1], D[b - 1][4])) { bar = b; at = k; break; }
    const lastBar = bar < 0 ? '' : iso(D[bar][0] * 1000), ok = !!lastBar && noon(end) - noon(lastBar) <= 10 * DAY;
    let days;
    if (ok) {
      days = D.slice(0, bar + 1).map(r => ({ d: iso(r[0] * 1000), v: r[4] }));
      const tail = lastBar < end ? sp.slice(at + 1) : [], gap = weekdays(a, lastBar, end); let d = end;  // closes newer than the history file
      const L = tail.map((_, k) => { const x = d; d = step(a, d, -1); return { d: x, v: tail[tail.length - 1 - k], about: k > 0 && gap !== tail.length }; }).reverse();
      if (L.length && L[0].d > lastBar) days.push(...L);
    } else {
      let d = end; days = [];
      for (let k = sp.length - 1; k >= 0; k--) { days.unshift({ d, v: sp[k], about: !always(a) && k < sp.length - 1 }); d = step(a, d, -1); }
    }
    if (days.length) days[days.length - 1] = { ...days[days.length - 1], v: price, latest: true };
    const pts = days.map(p => ({ ...p, t: noon(p.d) })), from = n => pts.filter(p => p.t >= noon(end) - n * DAY), first = pts[0]?.t ?? Infinity, reach = n => ok && first <= noon(end) - n * DAY;
    const W = ok ? (hist.weekly || []) : [], mon = d => iso(noon(d) - (new Date(noon(d)).getUTCDay() + 6) % 7 * DAY);
    const weeks = W.map(r => ({ d: iso(r[0] * 1000), v: r[4], week: true })).filter(p => mon(p.d) < mon(end)).map(p => ({ ...p, t: noon(p.d) }));
    const bars = d1?.c?.length > 3 && d1.t?.length === d1.c.length ? d1.t.map((t, i) => ({ t: t * 1000, d: iso(t * 1000), v: d1.c[i], time: true })).filter(p => Number.isFinite(p.v)) : [];
    const lo = Math.min(...bars.map(p => p.v)), hi = Math.max(...bars.map(p => p.v));
    const two = v => v.length > 1 ? v : null;
    return {
      bar: ok ? bar : -1,  // last finished day in the history file (its volume is complete)
      d: bars.length > 3 && price >= lo * .99 && price <= hi * 1.01 ? bars : null,  // the line has to agree with the price above it
      w: two(pts.slice(-6)), m: two(from(31)), q: reach(80) ? from(92) : null, y: reach(350) ? from(366) : null,
      f: weeks.length > 200 ? [...weeks, { ...pts[pts.length - 1] }] : null
    };
  }

  // articles [{at}] -> { index of the point: [articles] }; a weekend article sits on the next trading day
  function place(arts, pts) {
    const by = {}; if (!pts?.length) return by;
    const time = pts[0].time, first = time ? pts[0].t - 36e5 : noon(pts[0].d) - DAY / 2;
    for (const e of arts) { const t = Date.parse(e.at); if (!(t >= first)) continue; const d = iso(t); let i = pts.findIndex(p => time ? p.t >= t : p.d >= d); if (i < 0) i = pts.length - 1; (by[i] ??= []).push(e); }
    return by;
  }
  const api = { intra, periods, place, lastSession };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.InvSeries = api;
})(typeof window === 'object' ? window : globalThis);
