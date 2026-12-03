import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat, mkdir, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium, viewport } from './browser-support.mjs';

const site = resolve(process.env.QA_SITE_ROOT || process.cwd());
const types = {'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css',
  '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = resolve(site, '.' + (pathname === '/story' ? '/story.html' : pathname));
    if (!file.startsWith(site + sep) || !(await stat(file)).isFile()) return res.writeHead(404).end();
    res.writeHead(200, {'content-type':types[extname(file)] || 'application/octet-stream'});
    createReadStream(file).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const full = process.env.QA_NO_WEBGL !== '1';
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  args: full ? ['--enable-unsafe-swiftshader'] : ['--disable-webgl']
});

let failures = 0;
const results = [];
const output = resolve(process.env.QA_OUTPUT || 'qa/globe-integration');
await mkdir(output, {recursive:true});
async function journey(width, name, test) {
  const context = await browser.newContext({
    viewport:viewport(width), isMobile:width===390, hasTouch:width===390, serviceWorkers:'block'
  });
  const errors = [];
  const timings = [];
  let attempts = 0;
  let mode = '503';
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/v1/connections') {
      attempts++;
      if (mode === 'ok') {
        assert.equal(url.searchParams.get('window'), '48h');
        return route.fulfill({ json:{schema:'investedia.connections.v1',
          generated_at:new Date().toISOString(), connections:[]}, headers:{'access-control-allow-origin':'*'} });
      }
      return route.fulfill({status:503, headers:{'access-control-allow-origin':'*'}});
    }
    return route.request().url().startsWith(base) ? route.continue() : route.abort();
  });
  await context.addInitScript(() => {
    for (const key of ['inv-auth-seen','inv-pop','inv-app-x']) localStorage.setItem(key,'1');
    window.qaLongTasks = [];
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      new PerformanceObserver(list => {
        window.qaLongTasks.push(...list.getEntries().map(entry => entry.duration));
      }).observe({type:'longtask', buffered:true});
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(16000);
  page.on('pageerror', error => errors.push(error.message));
  async function load(name, reload = false) {
    if (reload) await page.reload({waitUntil:'domcontentloaded'});
    else await page.goto(base + '/' + name, {waitUntil:'domcontentloaded'});
    const accept = page.getByRole('button',{name:'Accept essential',exact:true});
    if (await accept.isVisible()) await accept.click();
  }
  try {
    await test({page, load, timings, attempts:() => attempts, api:() => {mode = 'ok';}});
    assert.deepEqual(errors, [], 'uncaught browser errors (including skipped transitions)');
    results.push({width,name,status:'pass',attempts,timings,errors});
    console.log(JSON.stringify(results.at(-1)));
  } catch (error) {
    failures++;
    results.push({width,name,status:'fail',attempts,timings,errors,detail:error.message});
    console.log(JSON.stringify(results.at(-1)));
  } finally {
    const row=results.at(-1);
    row.screenshot=`${width}-${name.replace(/[^a-z0-9]+/gi,'-')}.png`;
    await page.evaluate(label=>{const el=document.createElement('div');el.textContent=label;el.style.cssText='position:fixed;bottom:2px;left:2px;z-index:2147483647;background:#111;color:#fff;padding:5px;border:1px solid #ff7a1a;font:12px sans-serif';document.body.append(el);},`QA fixture · ${width}px · WebGL ${full?'on':'off'} · ${row.status}`).catch(()=>{});
    await page.screenshot({path:resolve(output,row.screenshot)}).catch(e=>{row.captureError=e.message;});
    await context.close();
  }
}

try {
  for (const width of [1440,390]) {
    await journey(width,'home globe poster and first frame',async ({page,load,timings}) => {
      for (const reload of [false,true]) {
        await load('index.html',reload);
        const frame = page.frameLocator('#hnGlobe');
        await page.locator('#hnGlobe.ready').waitFor();
        const canvas = frame.locator('#cv');
        await canvas.waitFor();
        const report = await canvas.evaluate(() => ({
          ...window.__globeDrawn,
          observedFrameMs:Math.round(performance.now()),
          frameLongTaskMaxMs:Math.max(0,...window.qaLongTasks)
        }));
        assert.ok(report.renderer, 'reveal requires a drawn frame');
        if (!full) assert.equal(report.renderer,'2d');
        const parent = await page.evaluate(() => ({
          observedReadyMs:Math.round(performance.now()),
          parentLongTaskMaxMs:Math.max(0,...window.qaLongTasks),
          posterDismissed:!document.querySelector('#hnPoster:not(.gone)')
        }));
        assert.ok(parent.posterDismissed, 'first frame dismisses the poster');
        timings.push({reload,...report,...parent});
      }
    });
    await journey(width,'full globe: outage fallback and successful 48-hour API',async ({page,load,attempts,api,timings}) => {
      await load('globe.html');
      const globe = page.frameLocator('#globe-frame');
      const status = globe.locator('#connections-freshness');
      await globe.locator('#connections-freshness[data-source="static"]').waitFor({state:'attached'});
      assert.equal(attempts(),2);
      timings.push({fallbackGeneratedAt:await status.getAttribute('data-generated-at'),
        fallbackStatus:await status.textContent()});
      await globe.locator(width===390?'#dock':'.top').waitFor();
      await globe.locator('#cv').waitFor();
      const canvas = globe.locator('#cv');
      const box = await canvas.boundingBox();
      const touch = width === 390;
      const iframeStart = await canvas.evaluate(() => {
        const [longitude, latitude] = window.InvGlobeView();
        const [x,y] = window.InvGlobeXY(latitude,longitude);
        return {longitude,x,y};
      });
      const x = Math.round(box.x + iframeStart.x);
      const y = Math.round(box.y + iframeStart.y);
      if (touch) {
        const session = await page.context().newCDPSession(page);
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
        for (const step of [15,30,45]) await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+step,y}]});
        await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await session.detach();
      } else {
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x+55,y,{steps:5});
        await page.mouse.up();
      }
      const longitude = await canvas.evaluate(() => window.InvGlobeView()[0]);
      assert.ok(Math.abs(longitude-iframeStart.longitude)>1,'drag changes the displayed globe view');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      api();
      await load('globe.html',true);
      await globe.locator('#connections-freshness[data-source="api"]').waitFor({state:'attached'});
      assert.equal(attempts(),3);
    });
    await journey(width,'article and Education catalog entry points',async ({page,load}) => {
      await load('articles.html');
      const first = page.locator('#al-list a[href^="story?id="]').first();
      await first.waitFor({state:'attached'});
      const articleHref = await first.getAttribute('href');
      assert.match(articleHref,/^story\?id=/);
      await load(articleHref);
      await page.locator('#main-content').getByRole('heading',{level:1}).first().waitFor();
      await load('articles.html?q=qa-no-hit-zqyvx');
      await page.getByText('No articles match these filters.').waitFor();
      await load('education.html');
      const lesson = page.locator('a[href^="lesson.html?"]').first();
      const href = await lesson.getAttribute('href');
      assert.ok(href);
      await load(href);
      const lessonTitle = page.locator('#l-title');
      await lessonTitle.waitFor();
      assert.ok((await lessonTitle.textContent()).trim());
    });
  }
} finally {
  await browser.close();
  await writeFile(resolve(output,'results.json'),JSON.stringify({site,webgl:full,results},null,2));
  await new Promise(resolve => server.close(resolve));
}
process.exitCode = failures ? 1 : 0;
