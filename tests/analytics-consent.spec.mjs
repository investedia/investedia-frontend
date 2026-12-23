// Run: node tests/analytics-consent.spec.mjs  (no server needed; serves docs/ as https://www.investedia.com)
// Usage events may reach Supabase only when analytics is enabled in the runtime config AND the visitor
// opted in to analytics. Checked at 1440 and 390 for: no choice, essential only, accept all, withdrawal,
// config off, and owner browsers. The Supabase endpoint is a local stub; nothing leaves the machine.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {launch, viewport, widths} from './browser-support.mjs';

const root = path.resolve('docs'), site = 'https://www.investedia.com', sb = 'https://sb.example.test';
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
const config = enabled => `window.INV_CONFIG={apiBaseUrl:'',dataMode:'static',analyticsEnabled:${enabled},localSnapshot:false,supabase:{url:'${sb}',publishableKey:'sb_publishable_test'}};`;

async function visit(browser, w, {enabled = true, consent, owner = false, pages = ['/', '/dashboard']} = {}) {
  // The real browser UA (HeadlessChrome) is filtered as a bot by ui.js, so present an ordinary Chrome UA.
  const c = await browser.newContext({viewport: viewport(w), isMobile: w === 390, hasTouch: w === 390, serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'});
  const events = [];
  await c.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin === sb) {
      if (u.pathname === '/rest/v1/events' && route.request().method() === 'POST') events.push(JSON.parse(route.request().postData()));
      return route.fulfill({status: 201, body: ''});
    }
    if (u.origin !== site) return route.fulfill({status: 204, body: ''});
    if (u.pathname.endsWith('/runtime-config.js')) return route.fulfill({contentType: 'text/javascript', body: config(enabled)});
    let f = path.join(root, decodeURIComponent(u.pathname));
    if (!f.startsWith(root)) return route.abort();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    else if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
    if (!fs.existsSync(f)) return route.fulfill({status: 404, body: ''});
    route.fulfill({contentType: types[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f)});
  });
  await c.addInitScript(({consent, owner}) => {
    Object.defineProperty(navigator, 'webdriver', {get: () => false});
    for (const k of ['inv-auth-seen', 'inv-pop', 'inv-app-x']) localStorage.setItem(k, '1');
    if (consent && !localStorage.getItem('inv-consent')) localStorage.setItem('inv-consent', JSON.stringify({version: 1, date: new Date().toISOString(), preferences: consent === 'all', images: consent === 'all', analytics: consent === 'all', live: consent === 'all'}));
    if (owner) localStorage.setItem('inv-owner', '1');
  }, {consent, owner});
  const p = await c.newPage();
  for (const pg of pages) { await p.goto(site + pg, {waitUntil: 'load'}); await p.waitForTimeout(900); }
  return {c, p, events};
}

const browser = await launch(); let failed = 0;
try {
  for (const w of widths) {
    const cases = [
      ['no choice yet', {}, 0],
      ['essential only', {consent: 'essential'}, 0],
      ['accept all', {consent: 'all'}, 2],
      ['accept all, analytics off in config', {consent: 'all', enabled: false}, 0],
      ['accept all, owner browser', {consent: 'all', owner: true}, 0],
    ];
    for (const [name, opts, expected] of cases) {
      const {c, events} = await visit(browser, w, opts);
      try {
        assert.equal(events.length, expected, `${events.length} events sent`);
        for (const e of events) {
          assert.deepEqual(Object.keys(e).sort(), ['device', 'path', 'type']);
          assert.equal(e.type, 'pageview');
          assert.match(e.path, /^\/([a-z][a-z-]{0,40})?$/);
          assert.equal(e.device, w === 390 ? 'phone' : 'desktop');
        }
        console.log(w, name, 'PASS');
      } catch (err) { failed++; console.log(w, name, 'FAIL', err.message); }
      await c.close();
    }
    // withdrawal through the banner: accept, then choose essential -> no further events
    const {c, p, events} = await visit(browser, w, {consent: 'all', pages: ['/']});
    try {
      assert.equal(events.length, 1);
      await p.evaluate(() => InvConsent.open());
      await p.locator('#inv-consent-panel [data-consent=essential]').click();
      await p.goto(site + '/dashboard', {waitUntil: 'load'}); await p.waitForTimeout(900);
      assert.equal(events.length, 1, 'event sent after withdrawal');
      assert.equal(await p.evaluate(() => localStorage.getItem('inv-analytics-last-day')), null);
      console.log(w, 'withdraw', 'PASS');
    } catch (err) { failed++; console.log(w, 'withdraw', 'FAIL', err.message); }
    await c.close();
  }
} finally { await browser.close(); }
if (failed) { console.error(failed + ' failing'); process.exitCode = 1; }
