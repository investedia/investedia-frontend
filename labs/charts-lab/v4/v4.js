/* Charts lab v4 "Signal" shell: header, site theme (dark/light from the site's own tokens), engine theme, helpers. Prototype only. */
(function () {
  const q = new URLSearchParams(location.search);
  let theme = q.get('theme'); try { theme = theme || localStorage.getItem('v4-theme'); } catch (e) {}
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark';
  const page = location.pathname.split('/').pop().replace('.html', '') || 'index';
  const top = document.createElement('header'); top.className = 'top';
  top.innerHTML = `<a class="wm" href="index.html">Invested<i>ı<b></b></i>a</a><span class="proto">Prototype</span>
    <nav class="nav">${[['company', 'Company'], ['economy', 'Economy']].map(([p, l]) => `<a href="${p}.html${location.hash && p === page ? location.hash : ''}" class="${p === page ? 'on' : ''}">${l}</a>`).join('')}</nav>
    <button class="theme" type="button" id="themeBtn">${document.documentElement.dataset.theme === 'light' ? 'Dark' : 'Light'} mode</button>`;
  document.body.prepend(top);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // engine theme from the site's tokens: style is Signal's, colours are Investedia's
  const theme_ = () => ({ bg: css('--bg-2'), grid: css('--line-soft'), gridX: 'rgba(0,0,0,0)', zero: css('--line'), axis: css('--fg-3'), axisStrong: css('--fg-2'), cross: css('--fg-3'),
    accent: css('--accent'), labelHi: css('--fg'), guide: css('--line'), chip: css('--fg'), chipInk: css('--bg'), pillBg: css('--card-hi'), endInk: css('--bg'),
    font: 'Inter, system-ui, sans-serif', fs: 11.5, lw: 1.8, area: true, areaA: .13, axisSide: 'right', xTicks: 'none', yChip: true, crossH: true, gridGap: 60,
    marker: 'pin', pillBg: css('--card-hi'), noteHi: css('--accent'), noteInk: '#0a0a0b', noteRing: css('--line'), navFill: css('--fg-3'), ...(q.get('t') ? JSON.parse(q.get('t')) : {}) }); /* ?t={...}: preview variants */
  const C = () => ({ fg: css('--fg'), fg2: css('--fg-2'), fg3: css('--fg-3'), acc: css('--accent'), line: css('--line'), soft: css('--line-soft') });
  const PEER = ['#8E9BB0', '#C9B38C', '#A1A1AA', '#B39DDB'];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fd = x => { const d = new Date(x); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const fm = x => { const d = new Date(x); return MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const badge = v => v == null || !isFinite(v) ? '' : `<i class="ab ${v >= 0 ? 'up' : 'dn'}">${v >= 0 ? '↑' : '↓'}</i>${Math.abs(v).toFixed(1)}%`;
  const cache = new Map(); const load = p => { if (!cache.has(p)) cache.set(p, fetch('../data/' + p).then(r => { if (!r.ok) throw new Error(p); return r.json(); })); return cache.get(p); };
  let rebuild = null;
  document.getElementById('themeBtn').addEventListener('click', () => { const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = t; try { localStorage.setItem('v4-theme', t); } catch (e) {} document.getElementById('themeBtn').textContent = (t === 'light' ? 'Dark' : 'Light') + ' mode'; rebuild && rebuild(); });
  const hud = document.createElement('div'); hud.className = 'perf' + (q.get('fps') ? ' on' : ''); document.body.append(hud);
  if (q.get('fps')) { let last = performance.now(), n = 0, acc = 0; const tick = t => { n++; acc += t - last; last = t; if (acc > 500) { hud.textContent = (1000 / (acc / n)).toFixed(0) + ' fps'; n = 0; acc = 0; } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  window.Sig = { theme: theme_, C, PEER, esc, fd, fm, badge, load, DAY: 864e5, narrow: () => innerWidth < 760, onTheme: f => rebuild = f };
})();
