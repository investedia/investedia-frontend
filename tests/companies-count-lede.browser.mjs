// /companies shows its company count on first render, before site-stats.json answers (COUNTS.md; review of #companies-speed).
// The count comes from the page itself (data-companies, written at build and deploy). site-stats.json is held back here;
// when it is released with a different number, only the number changes, in place, and nothing on the page shifts.
// Self-contained: serves this checkout on a loopback port. Run: node tests/companies-count-lede.browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { launch } from './browser-support.mjs';
const root = path.resolve(new URL('..', import.meta.url).pathname);
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname), f = path.join(root, p);
  if (!f.startsWith(root)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f = f + '.html';
  if (!fs.existsSync(f)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`, browser = await launch();
const stamped = +fs.readFileSync(path.join(root, 'companies.html'), 'utf8').match(/data-companies="(\d+)"/)[1];
assert.equal(stamped, JSON.parse(fs.readFileSync(path.join(root, 'assets/globe/site-stats.json'), 'utf8')).companies, 'companies.html and site-stats.json disagree');
try {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await context.route('https://**/*', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
    let release; const held = new Promise(r => { release = r; });
    await context.route('**/assets/globe/site-stats.json*', async r => { await held; await r.fulfill({ contentType: 'application/json', body: JSON.stringify({ companies: stamped + 5, company_profiles: { directory: 1, registry: stamped + 4 } }) }); });
    await context.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    const p = await context.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
    await p.goto(base + '/companies'); await p.locator('#co-grid .co-card').first().waitFor();
    assert.equal(await p.locator('.cog-head .lede').innerText(), `The businesses behind the stocks, by sector and by place. ${stamped.toLocaleString('en-US')} companies so far.`);
    const before = await p.locator('#cog-box').boundingBox(), cls0 = await p.evaluate(() => window.__cls);
    release(); await p.waitForFunction(n => document.querySelector('#co-total-n')?.textContent === n, (stamped + 5).toLocaleString('en-US'));
    await p.waitForTimeout(300);
    assert.deepEqual(await p.locator('#cog-box').boundingBox(), before, 'the globe moved when the count was corrected');
    assert.equal(await p.evaluate(() => window.__cls), cls0, 'correcting the count shifted the layout');
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}: count on first render (${stamped}), corrected in place without shift`);
    await context.close();
  }
} finally { await browser.close(); server.close(); }
