// Public-only smoke checks for separate, exact release candidate checkouts.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { launch, viewport } from './browser-support.mjs';

const candidates = JSON.parse(process.env.QA_CANDIDATES || '{}');
const output = resolve(process.env.QA_OUTPUT || 'qa/candidate-matrix');
const accessibility = process.env.QA_ACCESSIBILITY === '1';
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg',
  '.webp':'image/webp', '.woff2':'font/woff2' };
const journeys = {
  search: ['/index.html', async page => {
    await page.waitForFunction(() => Boolean(window.InvPeek?.search));
    await page.evaluate(() => window.InvPeek.search());
    const input = page.locator('.pk-in input');
    await input.fill('NVDA');
    const results = page.locator('.pk-r .pk-i');
    await results.first().waitFor();
    const top = await results.first().innerText();
    assert.match(top, /nvidia|nvda/i);
    await input.press('ArrowDown');
    assert.equal(await page.locator('.pk-r .pk-i[aria-selected=true]').count(), 1);
    return { top };
  }],
  history: ['/research.html', async page => {
    await page.locator('#rs h1').first().waitFor();
    const heading = await page.locator('#rs h1').first().innerText();
    assert.match(heading, /histor|research|world/i);
    const event = page.locator('#rs a[href*="event"]').first();
    assert.ok(await event.count(), 'public Historical Explorer has an event link');
    const href = await event.getAttribute('href');
    await event.click();
    await page.waitForFunction(initial => document.querySelector('#rs h1')?.textContent !== initial, heading);
    assert.ok(await page.locator('#rs h1').first().isVisible());
    const detail = await page.locator('#rs h1').first().innerText();
    await page.goto('/research.html#event/boe-november-2026-rate-decision', {waitUntil:'domcontentloaded'});
    await page.locator('#rs a[href*="bankofengland.co.uk"]').first().waitFor();
    return { heading, event: href, detail, primarySource: true };
  }],
  education: ['/education.html', async page => {
    await page.getByRole('heading', { name: /every course/i }).waitFor();
    const courses = await page.locator('#cat-n').innerText();
    assert.match(courses, /courses.*lessons.*terms/i);
    const link = page.locator('a[href^="lesson.html?"]').first();
    await link.waitFor();
    const href = await link.getAttribute('href');
    await link.click();
    await page.getByRole('heading', { level: 1 }).first().waitFor();
    const heading = await page.getByRole('heading', { level: 1 }).first().innerText();
    for (const module of ['central-banks-and-rates-final','energy-and-opec-final']) {
      await page.goto('/lesson.html?module='+module, {waitUntil:'domcontentloaded'});
      await page.getByText('Pass each lesson quiz to unlock the final assessment.').waitFor();
    }
    return { courses, lesson: href, heading, lockedAssessments: 2 };
  }],
  company: ['/companies.html', async page => {
    await page.getByRole('searchbox', { name: 'Search companies or tickers' }).fill('AAPL');
    const card = page.locator('#co-grid a').first();
    await card.waitFor();
    assert.match(await card.innerText(), /Apple|AAPL/);
    await card.click();
    await page.getByRole('heading', { name: /Apple/ }).first().waitFor();
    const copy = await page.locator('#co').innerText();
    assert.match(copy, /AAPL/);
    assert.match(copy, /Cupertino/);
    return { title: await page.title(), profile: new URL(page.url()).pathname };
  }],
};

async function serve(root) {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      let file = resolve(root, '.' + pathname);
      if (!file.startsWith(root + sep)) throw new Error('Outside candidate root');
      if (!extname(file)) file += '.html';
      const bytes = await readFile(file);
      res.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream' }).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, origin: 'http://127.0.0.1:' + server.address().port };
}

await mkdir(output, { recursive:true });
const rows = [];
const browser = await launch();
try {
  for (const [name, path] of Object.entries(candidates)) {
    assert.ok(journeys[name], 'Unknown candidate ' + name);
    const [entry, check] = journeys[name];
    const { server, origin } = await serve(resolve(path));
    try {
      for (const width of [1440,390]) {
        const label = `${name}-${width}`;
        const context = await browser.newContext({ baseURL:origin, viewport:viewport(width), isMobile:width===390,
          hasTouch:width===390, serviceWorkers:'block', reducedMotion:'reduce' });
        const row = { name, width, status:'fail', errors:[], localFailures:[] };
        try {
          await context.route('**/*', route => {
            const request = route.request();
            return ['GET','HEAD'].includes(request.method()) && new URL(request.url()).origin === origin
              ? route.continue() : route.abort();
          });
          await context.addInitScript(() => {
            for (const key of ['inv-auth-seen','inv-pop','inv-app-x']) localStorage.setItem(key,'1');
            localStorage.setItem('inv-consent', JSON.stringify({version:1,date:new Date().toISOString(),
              preferences:true,images:false,analytics:false,live:false}));
          });
          await context.tracing.start({ screenshots:true, snapshots:true, sources:false });
          const page = await context.newPage();
          page.setDefaultTimeout(10000);
          page.on('pageerror', error => row.errors.push(error.message));
          page.on('response', response => {
            const url = new URL(response.url());
            if (url.origin === origin && response.status() >= 400) row.localFailures.push([url.pathname,response.status()]);
          });
          try {
            const response = await page.goto(origin+entry, { waitUntil:'domcontentloaded' });
            assert.ok(response?.ok(), 'entry HTTP ' + response?.status());
            row.details = await check(page);
            row.layout = await page.evaluate(() => ({ width:innerWidth, scroll:document.documentElement.scrollWidth,
              title:document.title, unnamedButtons:[...document.querySelectorAll('button')].filter(el =>
                el.getClientRects().length && !el.innerText.trim() && !el.getAttribute('aria-label') &&
                !el.getAttribute('aria-labelledby') && !el.title).length }));
            if (accessibility) {
              const snapshot = await page.locator('body').ariaSnapshot();
              await writeFile(resolve(output,label+'.aria.yml'),snapshot+'\n');
              row.accessibility = await page.evaluate(() => {
                const doc = document.documentElement;
                const smallControls = [...document.querySelectorAll('button,[role=button],input,select')].filter(el => {
                  const b=el.getBoundingClientRect();
                  return b.width>0 && b.height>0 && b.top>=0 && b.left>=0 && b.bottom<=innerHeight &&
                    b.right<=innerWidth && getComputedStyle(el).visibility==='visible' && !el.closest('[inert]');
                }).filter(el=>el.offsetWidth<24 || el.offsetHeight<24).map(el=>el.id||el.className.toString());
                const previous=doc.style.fontSize;
                doc.style.fontSize='200%';
                const textResizeOverflow=doc.scrollWidth>doc.clientWidth+1;
                doc.style.fontSize=previous;
                return {smallControls,textResizeOverflow};
              });
              row.accessibility.unnamedButtons = (snapshot.match(/^\s*- button(?:\s*\[[^\]]+\])?:?\s*$/gm)||[]).length;
            }
            assert.ok(row.layout.scroll <= width+1, 'horizontal overflow at ' + width);
            assert.deepEqual(row.errors, [], 'uncaught browser errors');
            row.status = 'pass';
          } catch (error) { row.detail = error.message; }
          await page.evaluate(text => {
            const badge = document.createElement('div');
            badge.textContent = text;
            badge.style.cssText = 'position:fixed;bottom:2px;left:2px;z-index:2147483647;background:#111;color:#fff;padding:6px;border:1px solid #ff7a1a;font:13px sans-serif';
            document.body.append(badge);
          }, `QA · ${width===390?'Phone 390':'PC 1440'} · ${name} · ${row.status}`);
          try {
            await page.screenshot({path:resolve(output,label+'.png'),animations:'disabled',timeout:30000});
          } catch (error) {
            row.captureError = error.message;
          }
        } finally {
          await context.tracing.stop({path:resolve(output,label+'.zip')});
          await context.close();
        }
        rows.push(row);
        console.log(JSON.stringify(row));
      }
    } finally { await new Promise(resolve => server.close(resolve)); }
  }
} finally { await browser.close(); }
await writeFile(resolve(output,'results.json'),JSON.stringify(rows,null,2)+'\n');
if (rows.some(row => row.status !== 'pass')) process.exitCode = 1;
