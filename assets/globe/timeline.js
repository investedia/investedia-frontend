/* Globe page timelines (preview, owner 8 Dec 2026): "timeline UIs too and include history in just the globe page".
   Three options on the current Globe page, same globe, same feed. Each sets one dated window from 2000 to now:
     A · Ribbon     monthly article counts 2000 → now, drag the window, presets, play
     B · Steps      one date, step back and forward by day / week / month / year, tap the date for a year/month grid
     C · Year rail  years 2026 → 2000 down the side with their counts; pick a year, then a month
   "Live" returns to the usual recent window. Choose with ?tl=a|b|c (preview switch at the top). Homepage untouched. */
(() => {
  const T = window.InvGlobeTL, A = window.InvArchive; if (!T || !A) return;
  const qs = new URLSearchParams(location.search), OPT = (qs.get('tl') || 'a').toLowerCase().replace(/[^abc]/g, '') || 'a';
  const DAY = 864e5, M0 = Date.UTC(2000, 0, 1), now = () => Date.now(), phone = () => innerWidth <= 820;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const fmtN = n => n.toLocaleString('en-US'), d = t => new Date(t), Y = t => d(t).getUTCFullYear(), Mo = t => d(t).getUTCMonth();
  const dd = t => `${d(t).getUTCDate()} ${MON[Mo(t)]} ${Y(t)}`;
  function label(r) {
    if (!r) return 'Live · last 2 days';
    const a = r.a, b = Math.min(r.b, now()), span = b - a;
    if (span <= DAY + 1) return dd(a);
    if (Y(a) === Y(b) && Mo(a) === Mo(b)) return `${d(a).getUTCDate()}–${d(b).getUTCDate()} ${MON[Mo(a)]} ${Y(a)}`;
    if (Mo(a) === 0 && d(a).getUTCDate() === 1 && span > 360 * DAY && span < 367 * DAY) return String(Y(a));
    return `${MON[Mo(a)]} ${Y(a)} – ${MON[Mo(b)]} ${Y(b)}`;
  }
  let MONTHS = [], MAXM = 1, YEARS = {}, MAXY = 1;
  // ---------- shared state: one window, sent to the globe(s) and the feed ----------
  const S = T.S; let cur = null, sel = 0, tmr = 0; const subs = [];
  function setRange(r, quick) {
    cur = r ? { a: Math.max(M0, r.a), b: Math.min(now(), r.b) } : null; subs.forEach(f => f(cur));
    clearTimeout(tmr); tmr = setTimeout(() => apply(cur), quick ? 0 : 140);
  }
  async function apply(r) {
    const my = ++sel; S.range = r;
    const send = (f, tries) => { if (my !== sel) return; let fn; try { fn = f.contentWindow?.InvGlobeSetRange; } catch {}
      if (fn) { try { fn(r ? r.a : null, r ? r.b : null); } catch {} } else if (tries < 100) setTimeout(() => send(f, tries + 1), 300); };  // the globe may still be loading (deep links)
    T.frames().forEach(f => send(f, 0));
    if (!r) { S.arch = null; T.renderTab(); count(null); return; }
    count('…');
    let rows; try { rows = await A.range(r.a, r.b); } catch { count('could not load'); return; }
    if (my !== sel) return;
    S.arch = rows.map(A.story).reverse(); for (const s of S.arch) if (!S.byId[s.id]) S.byId[s.id] = s;
    T.renderTab(); count(rows.length);
  }
  const counters = []; function count(n) { counters.forEach(el => el.textContent = n == null ? '' : typeof n === 'number' ? fmtN(n) + (n === 1 ? ' article' : ' articles') : n); }
  // play: walk the current window forward to now
  let playT = 0; const playBtns = [];
  function play(on) {
    clearInterval(playT); playT = 0; playBtns.forEach(b => b.classList.toggle('on', !!on));
    if (!on) return; let r = cur || { a: Date.UTC(2016, 0, 1), b: Date.UTC(2016, 1, 1) - 1 }; const len = r.b - r.a, step = Math.max(len, 7 * DAY);
    if (r.b >= now() - DAY) r = { a: M0, b: M0 + len };
    setRange(r, true);
    playT = setInterval(() => { if (!cur || cur.b >= now() - DAY) return play(false); setRange({ a: cur.a + step, b: cur.b + step }, true); }, 900);
  }
  const PLAY = '<svg viewBox="0 0 24 24"><path d="M7 5v14l11-7z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
  function playBtn() { const b = document.createElement('button'); b.className = 'tx-play'; b.setAttribute('aria-label', 'Play through time'); b.innerHTML = PLAY;
    b.onclick = () => play(!playT); playBtns.push(b); new MutationObserver(() => b.innerHTML = b.classList.contains('on') ? PAUSE : PLAY).observe(b, { attributes: true, attributeFilter: ['class'] }); return b; }

  // ---------- styles ----------
  const css = document.createElement('style'); css.textContent = `
body.tx #tl,body.tx #tlBtn{display:none!important}
body.tx-a #facFB{bottom:178px}body.tx-b #facFB{bottom:84px}body.tx-c #facFB{left:204px;bottom:auto;top:118px}
.tx-box{position:fixed;z-index:16;color:var(--tx,#f4f4f5);font:13px/1.35 Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.tx-box button{font:inherit;color:inherit;background:none;border:0;cursor:pointer}
.tx-play{width:32px;height:32px;border-radius:50%;background:#f4f4f5!important;display:grid;place-items:center;flex:none}
.tx-play svg{width:13px;height:13px;fill:#0a0a0b}
.tx-play.on{background:#FF7A1A!important}
.tx-seg{display:flex;gap:2px;padding:3px;border-radius:999px;background:rgba(255,255,255,.06)}
.tx-seg button{padding:5px 11px;border-radius:999px;font-size:12.5px;color:rgba(244,244,245,.72)}
.tx-seg button[aria-pressed=true]{background:#f4f4f5;color:#0a0a0b;font-weight:600}
.tx-live{display:inline-flex;align-items:center;gap:6px}.tx-live::before{content:"";width:7px;height:7px;border-radius:50%;background:#FF7A1A;box-shadow:0 0 0 3px rgba(255,122,26,.18)}
.tx-k{font-size:10.5px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:rgba(244,244,245,.5)}
.tx-c{color:rgba(244,244,245,.6);font-size:12.5px}
/* A · Ribbon */
#txA{left:84px;right:392px;bottom:30px;border-radius:18px;padding:12px 14px 10px}
#txA .hd{display:flex;align-items:center;gap:12px;margin-bottom:8px}
#txA .rd b{display:block;font-size:15px;font-weight:600;letter-spacing:-.01em}
#txA .sp{flex:1}
#txA .rb{position:relative;height:46px;touch-action:none;cursor:grab}
#txA canvas{position:absolute;inset:0;width:100%;height:100%}
#txA .br{position:absolute;top:-3px;bottom:-3px;border:1.5px solid #FF7A1A;border-radius:7px;background:rgba(255,122,26,.10);box-shadow:0 0 18px rgba(255,122,26,.25);pointer-events:none;min-width:3px}
#txA .yl{position:relative;height:16px;margin-top:4px;font-size:11px;color:rgba(244,244,245,.5)}
#txA .yl span{position:absolute;transform:translateX(-50%)}
#txA .yl .nw{color:#FF7A1A;font-weight:600;transform:translateX(-100%)}
/* B · Steps */
#txB{left:50%;transform:translateX(calc(-50% - 150px));bottom:30px;border-radius:999px;padding:6px;display:flex;align-items:center;gap:6px}
#txB .ar{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.06)}
#txB .ar svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
#txB .ar:disabled{opacity:.3;cursor:default}
#txB .dt{min-width:176px;padding:2px 12px;border-radius:14px;text-align:center}
#txB .dt b{display:block;font-size:15px;font-weight:600}
#txB .dt:hover{background:rgba(255,255,255,.06)}
#txB .lv{padding:0 14px;height:36px;border-radius:999px;background:rgba(255,255,255,.06)}
#txB .lv[aria-pressed=true]{background:rgba(255,122,26,.16);color:#FF9B4D}
#txBg{position:fixed;z-index:17;left:50%;transform:translateX(calc(-50% - 150px));bottom:88px;width:min(560px,calc(100vw - 24px));border-radius:18px;padding:14px}
#txBg[hidden]{display:none}
#txBg .gy{display:grid;grid-template-columns:repeat(9,1fr);gap:4px;margin:8px 0 12px}
#txBg .gm{display:grid;grid-template-columns:repeat(12,1fr);gap:4px;margin-top:8px}
#txBg .gy button,#txBg .gm button{height:38px;border-radius:9px;font-size:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.15;border:1px solid transparent}
#txBg button small{font-size:10px;opacity:.65}
#txBg button[aria-pressed=true]{border-color:#FF7A1A;color:#fff}
/* C · Year rail */
#txC{left:74px;top:118px;bottom:30px;width:118px;border-radius:18px;padding:10px 8px;display:flex;flex-direction:column;gap:6px}
#txC .ls{flex:1;display:flex;flex-direction:column;justify-content:space-between;min-height:0}
#txC .yr{display:grid;grid-template-columns:38px 1fr;align-items:center;gap:6px;padding:0 6px;border-radius:7px;flex:1;min-height:0;font-size:11.5px;color:rgba(244,244,245,.72)}
#txC .yr i{display:block;height:5px;border-radius:3px;background:rgba(255,255,255,.18)}
#txC .yr:hover{background:rgba(255,255,255,.05)}
#txC .yr[aria-pressed=true]{background:rgba(255,122,26,.14);color:#fff;font-weight:600}
#txC .yr[aria-pressed=true] i{background:#FF7A1A}
#txC .top{display:flex;align-items:center;justify-content:space-between;gap:6px}
#txC .lv{padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.06);font-size:12px}
#txC .lv[aria-pressed=true]{background:rgba(255,122,26,.16);color:#FF9B4D}
#txCm{position:fixed;z-index:16;left:202px;bottom:30px;border-radius:16px;padding:10px 12px;display:flex;align-items:flex-end;gap:10px}
#txCm[hidden]{display:none}
#txCm .ms{display:flex;gap:3px;align-items:flex-end}
#txCm .ms button{width:34px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;color:rgba(244,244,245,.66);padding:4px 0;border-radius:8px}
#txCm .ms button i{display:block;width:14px;border-radius:3px;background:rgba(255,255,255,.2)}
#txCm .ms button[aria-pressed=true]{color:#fff;font-weight:600;background:rgba(255,122,26,.12)}
#txCm .ms button[aria-pressed=true] i{background:#FF7A1A}
#txCm .rd b{display:block;font-size:15px;font-weight:600}
/* preview switch */
#txSw{position:fixed;z-index:40;top:14px;left:50%;transform:translateX(-50%);display:flex;gap:2px;padding:3px;border-radius:999px;font:600 12px Inter,system-ui,sans-serif;background:rgba(255,122,26,.95)!important;color:#0a0a0b}
#txSw a{padding:5px 10px;border-radius:999px;color:#0a0a0b;text-decoration:none}
#txSw a[aria-current=true]{background:#0a0a0b;color:#fff}
@media(max-width:820px){
 #txSw{top:100px;left:12px;transform:none;font-size:11px}
 body.tx #facFB{left:12px!important;right:auto!important;top:142px!important;bottom:auto!important}
 #txCm{flex-wrap:wrap;align-items:center}#txCm .rd{flex:1 0 100%;display:flex;gap:8px;align-items:baseline}#txCm .rd b{display:inline}
 #txA{left:8px;right:8px;bottom:calc(var(--sheetH,34vh) + 10px);padding:10px 10px 8px;border-radius:16px}
 #txA .hd{flex-wrap:wrap;gap:8px}#txA .tx-seg{order:3;width:100%;justify-content:space-between}#txA .tx-seg button{padding:5px 9px}
 #txA .rb{height:38px}
 #txB{left:8px;right:8px;transform:none;bottom:calc(var(--sheetH,34vh) + 10px);border-radius:18px;flex-wrap:wrap;justify-content:space-between}
 #txB .dt{flex:1;min-width:0}#txB .tx-seg{width:100%;justify-content:space-between}#txB .tx-seg button{flex:1}
 #txBg{left:8px;right:8px;width:auto;transform:none;bottom:calc(var(--sheetH,34vh) + 120px)}#txBg .gy{grid-template-columns:repeat(7,1fr)}#txBg .gm{grid-template-columns:repeat(6,1fr)}
 #txC{left:8px;right:8px;top:auto;bottom:calc(var(--sheetH,34vh) + 10px);width:auto;flex-direction:column;padding:8px}
 #txC .ls{flex-direction:row;overflow-x:auto;scrollbar-width:none;gap:4px;justify-content:flex-start}
 #txC .yr{flex:none;display:flex;flex-direction:column;gap:4px;padding:6px 9px;font-size:12px}#txC .yr i{width:28px}
 #txCm{left:8px;right:8px;bottom:calc(var(--sheetH,34vh) + 112px);overflow-x:auto}#txCm .ms button{width:26px}
}`;
  document.head.append(css); document.body.classList.add('tx', 'tx-' + OPT);

  // preview switch, labelled on screen (owner rule: options labelled on the image)
  const sw = document.createElement('nav'); sw.id = 'txSw'; sw.className = 'glass'; sw.setAttribute('aria-label', 'Timeline preview');
  sw.innerHTML = [['a', 'A · Ribbon'], ['b', 'B · Steps'], ['c', 'C · Year rail']].map(([k, t]) => { const u = new URL(location.href); u.searchParams.set('tl', k); return `<a href="${u.pathname + u.search}" aria-current="${k === OPT}">${t}</a>`; }).join('');
  document.body.append(sw);

  const PRE = [['live', 'Live'], ['7', '7D'], ['30', '30D'], ['365', '1Y'], ['1826', '5Y'], ['all', 'All']];
  const preset = k => k === 'live' ? null : k === 'all' ? { a: M0, b: now() } : { a: now() - (+k) * DAY, b: now() };
  const segPre = () => { const s = document.createElement('div'); s.className = 'tx-seg'; s.innerHTML = PRE.map(([k, t]) => `<button data-k="${k}" aria-pressed="${k === 'live'}">${k === 'live' ? '<span class="tx-live">Live</span>' : t}</button>`).join('');
    s.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; play(false); setRange(preset(b.dataset.k)); s.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
    subs.push(r => { if (r) { const span = r.b - r.a; const m = PRE.find(([k]) => k !== 'live' && (k === 'all' ? r.a <= M0 + DAY && r.b >= now() - DAY : Math.abs(span - k * DAY) < DAY && r.b >= now() - DAY)); s.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(!!m && x.dataset.k === m[0]))); } else s.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.k === 'live'))); });
    return s; };

  // ---------- A · Ribbon ----------
  function buildA() {
    const el = document.createElement('section'); el.id = 'txA'; el.className = 'tx-box glass'; el.setAttribute('aria-label', 'Timeline');
    el.innerHTML = `<div class="hd"><span class="pl"></span><div class="rd"><span class="tx-k">Showing</span><b></b></div><span class="tx-c"></span><span class="sp"></span></div><div class="rb" role="slider" aria-label="Time window" tabindex="0"><canvas></canvas><div class="br"></div></div><div class="yl"></div>`;
    el.querySelector('.pl').replaceWith(playBtn()); el.querySelector('.hd').append(segPre()); document.body.append(el);
    const rb = el.querySelector('.rb'), cv = rb.querySelector('canvas'), br = rb.querySelector('.br'), rd = el.querySelector('.rd b'); counters.push(el.querySelector('.tx-c'));
    const t2x = t => (t - M0) / (now() - M0), x2t = f => M0 + f * (now() - M0);
    function draw() {
      const w = rb.clientWidth, h = rb.clientHeight, dp = devicePixelRatio || 1; cv.width = w * dp; cv.height = h * dp; const g = cv.getContext('2d'); g.scale(dp, dp); g.clearRect(0, 0, w, h);
      const n = MONTHS.length, bw = w / n; for (let i = 0; i < n; i++) { const [t, c] = MONTHS[i], x = t2x(t) * w, hh = Math.max(2, Math.log1p(c) / Math.log1p(MAXM) * (h - 4)), inW = cur && t + 15 * DAY >= cur.a && t <= cur.b;
        g.fillStyle = inW ? '#FF7A1A' : 'rgba(255,255,255,.3)'; g.fillRect(x, h - hh, Math.max(1, bw - (bw > 3 ? 1 : 0)), hh); }
      if (cur) { br.style.display = ''; br.style.left = (t2x(cur.a) * 100) + '%'; br.style.width = Math.max(.4, (t2x(cur.b) - t2x(cur.a)) * 100) + '%'; } else br.style.display = 'none';
      const yl = el.querySelector('.yl'), step = w < 500 ? 5 : w < 900 ? 4 : 2; let s = ''; for (let y = 2000; y <= Y(now()); y += step) if (y < Y(now()) - 1) s += `<span style="left:${t2x(Date.UTC(y, 0, 1)) * 100}%">${y}</span>`;
      yl.innerHTML = s + '<span class="nw" style="left:100%">Now</span>'; rd.textContent = label(cur);
    }
    subs.push(draw); addEventListener('resize', draw);
    let drag = null; const fx = e => { const r = rb.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
    rb.addEventListener('pointerdown', e => { rb.setPointerCapture(e.pointerId); play(false); const f = fx(e), t = x2t(f); const len = cur ? cur.b - cur.a : 30 * DAY;
      if (cur && t >= cur.a && t <= cur.b) drag = { off: t - cur.a, len }; else { drag = { off: len / 2, len }; setRange({ a: t - len / 2, b: t + len / 2 }); } });
    rb.addEventListener('pointermove', e => { if (!drag) return; let a = x2t(fx(e)) - drag.off; a = Math.max(M0, Math.min(now() - drag.len, a)); setRange({ a, b: a + drag.len }); });
    rb.addEventListener('pointerup', () => drag = null); rb.addEventListener('pointercancel', () => drag = null);
    rb.addEventListener('keydown', e => { if (!/Arrow(Left|Right)/.test(e.key)) return; e.preventDefault(); const r = cur || preset('30'), st = (r.b - r.a) * (e.key === 'ArrowLeft' ? -1 : 1); setRange({ a: r.a + st, b: r.b + st }); });
    draw();
  }

  // ---------- B · Steps ----------
  function buildB() {
    const U = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']]; let unit = 'month';
    const el = document.createElement('section'); el.id = 'txB'; el.className = 'tx-box glass'; el.setAttribute('aria-label', 'Timeline');
    const ar = dir => `<button class="ar" data-dir="${dir}" aria-label="${dir < 0 ? 'Earlier' : 'Later'}"><svg viewBox="0 0 24 24"><path d="${dir < 0 ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'}"/></svg></button>`;
    el.innerHTML = `<button class="lv tx-live" aria-pressed="true">Live</button>${ar(-1)}<button class="dt" aria-haspopup="dialog" aria-expanded="false"><b></b><span class="tx-c"></span></button>${ar(1)}<div class="tx-seg">${U.map(([k, t]) => `<button data-u="${k}" aria-pressed="${k === unit}">${t}</button>`).join('')}</div><span class="pl"></span>`;
    el.querySelector('.pl').replaceWith(playBtn()); document.body.append(el); counters.push(el.querySelector('.tx-c'));
    const gp = document.createElement('div'); gp.id = 'txBg'; gp.className = 'tx-box glass'; gp.hidden = true; gp.setAttribute('role', 'dialog'); gp.setAttribute('aria-label', 'Jump to a year or month'); document.body.append(gp);
    const span = (t, u) => { const x = d(t); if (u === 'day') { const a = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); return { a, b: a + DAY - 1 }; }
      if (u === 'week') { const a = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return { a, b: a + 7 * DAY - 1 }; }
      if (u === 'month') { const a = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1); return { a, b: Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 1) - 1 }; }
      const a = Date.UTC(x.getUTCFullYear(), 0, 1); return { a, b: Date.UTC(x.getUTCFullYear() + 1, 0, 1) - 1 }; };
    const at = () => cur ? cur.a + (Math.min(cur.b, now()) - cur.a) / 2 : now();
    const lab = r => { if (!r) return 'Live · last 2 days'; if (unit === 'month') return MONL[Mo(r.a)] + ' ' + Y(r.a); if (unit === 'year') return String(Y(r.a)); if (unit === 'week') return 'Week of ' + dd(r.a); return dd(r.a); };
    function step(dir) { play(false); const r = span(at(), unit), nx = span(dir < 0 ? r.a - 1 : r.b + 1, unit); if (nx.a > now() || nx.b < M0) return; setRange(nx); }
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.dir) step(+b.dataset.dir);
      else if (b.dataset.u) { unit = b.dataset.u; el.querySelectorAll('[data-u]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); if (cur) setRange(span(at(), unit)); else sync(); }
      else if (b.classList.contains('lv')) { play(false); setRange(null); gp.hidden = true; }
      else if (b.classList.contains('dt')) { gp.hidden = !gp.hidden; b.setAttribute('aria-expanded', String(!gp.hidden)); grid(); } };
    function grid() {
      const yr = cur ? Y(cur.a) : Y(now()), heat = (c, m) => `background:rgba(255,122,26,${(.06 + .6 * Math.sqrt(c / m)).toFixed(3)})`;
      const ys = Object.keys(YEARS).map(Number).sort((a, b) => a - b);
      gp.innerHTML = `<span class="tx-k">Year</span><div class="gy">${ys.map(y => `<button data-y="${y}" style="${heat(YEARS[y], MAXY)}" aria-pressed="${y === yr}">${y}<small>${fmtN(YEARS[y])}</small></button>`).join('')}</div><span class="tx-k">${yr} by month</span><div class="gm">${MON.map((m, i) => { const c = (MONTHS.find(([t]) => Y(t) === yr && Mo(t) === i) || [0, 0])[1], fut = Date.UTC(yr, i, 1) > now(); return `<button data-m="${i}" ${fut ? 'disabled style="opacity:.25"' : `style="${heat(c, MAXM)}"`} aria-pressed="${!!cur && unit === 'month' && Mo(cur.a) === i && Y(cur.a) === yr}">${m}<small>${fmtN(c)}</small></button>`; }).join('')}</div>`;
    }
    gp.onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; play(false); const yr = cur ? Y(cur.a) : Y(now());
      if (b.dataset.y) { unit = 'year'; setRange(span(Date.UTC(+b.dataset.y, 0, 2), 'year')); }
      else { unit = 'month'; setRange(span(Date.UTC(yr, +b.dataset.m, 2), 'month')); gp.hidden = true; }
      el.querySelectorAll('[data-u]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.u === unit))); grid(); };
    function sync() { el.querySelector('.dt b').textContent = lab(cur); el.querySelector('.lv').setAttribute('aria-pressed', String(!cur)); el.querySelector('[data-dir="1"]').disabled = !cur || cur.b >= now() - DAY; if (!gp.hidden) grid(); }
    subs.push(sync); sync();
  }

  // ---------- C · Year rail ----------
  function buildC() {
    const el = document.createElement('section'); el.id = 'txC'; el.className = 'tx-box glass'; el.setAttribute('aria-label', 'Timeline');
    const ys = Object.keys(YEARS).map(Number).sort((a, b) => b - a);
    el.innerHTML = `<div class="top"><button class="lv tx-live" aria-pressed="true">Live</button><span class="pl"></span></div><div class="ls">${ys.map(y => `<button class="yr" data-y="${y}" aria-pressed="false"><span>${y}</span><i style="width:${Math.max(6, Math.sqrt(YEARS[y] / MAXY) * 100)}%"></i></button>`).join('')}</div>`;
    el.querySelector('.pl').replaceWith(playBtn()); document.body.append(el);
    const mp = document.createElement('div'); mp.id = 'txCm'; mp.className = 'tx-box glass'; mp.hidden = true; document.body.append(mp);
    let yr = null;
    function months() {
      if (yr == null) { mp.hidden = true; return; } mp.hidden = false;
      const cs = MON.map((m, i) => (MONTHS.find(([t]) => Y(t) === yr && Mo(t) === i) || [0, 0])[1]), mx = Math.max(1, ...cs), whole = cur && cur.b - cur.a > 300 * DAY;
      mp.innerHTML = `<div class="rd"><span class="tx-k">Showing</span><b>${label(cur)}</b><span class="tx-c"></span></div><div class="ms">${MON.map((m, i) => { const fut = Date.UTC(yr, i, 1) > now(); return `<button data-m="${i}" ${fut ? 'disabled style="opacity:.25"' : ''} aria-pressed="${!!cur && !whole && Mo(cur.a) === i}"><i style="height:${4 + Math.sqrt(cs[i] / mx) * 30}px"></i>${m[0]}${phone() ? '' : m.slice(1)}</button>`; }).join('')}</div>`;
      counters.length = 0; counters.push(mp.querySelector('.tx-c'));
    }
    el.onclick = e => { const b = e.target.closest('button'); if (!b) return; play(false);
      if (b.classList.contains('lv')) { yr = null; setRange(null); }
      else if (b.dataset.y) { yr = +b.dataset.y; setRange({ a: Date.UTC(yr, 0, 1), b: Date.UTC(yr + 1, 0, 1) - 1 }); } };
    mp.onclick = e => { const b = e.target.closest('[data-m]'); if (!b || b.disabled) return; play(false); const m = +b.dataset.m; setRange({ a: Date.UTC(yr, m, 1), b: Date.UTC(yr, m + 1, 1) - 1 }); };
    subs.push(r => { if (r) yr = Y(r.a); el.querySelector('.lv').setAttribute('aria-pressed', String(!r)); el.querySelectorAll('.yr').forEach(x => x.setAttribute('aria-pressed', String(!!r && +x.dataset.y === yr))); months();
      const on = el.querySelector('.yr[aria-pressed=true]'); if (on && phone()) on.scrollIntoView({ inline: 'center', block: 'nearest' }); });
  }

  A.meta().then(m => {
    MONTHS = Object.entries(m.months).map(([k, c]) => [Date.UTC(+k.slice(0, 4), +k.slice(5) - 1, 1), c]).sort((a, b) => a[0] - b[0]); MAXM = Math.max(1, ...MONTHS.map(x => x[1]));
    YEARS = m.years; MAXY = Math.max(1, ...Object.values(YEARS));
    ({ a: buildA, b: buildB, c: buildC })[OPT]();
    // deep links for previews and sharing: ?from=YYYY-MM[-DD]&to=YYYY-MM[-DD]
    const p = s => s && /^\d{4}-\d{2}(-\d{2})?$/.test(s) ? Date.parse(s.length === 7 ? s + '-01' : s) : NaN, fa = p(qs.get('from')), ta = p(qs.get('to'));
    if (Number.isFinite(fa)) { const tb = Number.isFinite(ta) ? (qs.get('to').length === 7 ? Date.UTC(Y(ta), Mo(ta) + 1, 1) - 1 : ta + DAY - 1) : now(); setRange({ a: fa, b: tb }, true); }
  }).catch(() => {});
  window.InvGlobeTimeline = { setRange, play, get range() { return cur; } };
})();
