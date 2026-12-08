import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { copyFile, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { runInNewContext } from 'node:vm';
import { launch, viewport } from './browser-support.mjs';

const site = resolve(process.env.QA_SITE_ROOT);
const full = await readFile(process.env.QA_FULL_CONNECTIONS);
const recent = await readFile(process.env.QA_RECENT_CONNECTIONS);
const sandbox = { window: {} };
runInNewContext(await readFile(join(site, 'assets/connections-source.js'), 'utf8'), sandbox);
const { validate } = sandbox.window.InvConnectionsSource;
function checked(bytes) {
  const parsed = JSON.parse(bytes);
  const validated = validate(parsed);
  assert.ok(validated.connections.length);
  assert.equal(validated.connections.length, parsed.connections.length, 'No duplicate evidence IDs');
  return validated;
}
const candidate = checked(full);
const compact = checked(recent);
const previous = JSON.parse(await readFile(join(site, 'assets/globe/connections.json')));
assert.ok(Date.parse(candidate.generated_at) > Date.parse(previous.generated_at));
assert.equal(compact.generated_at, candidate.generated_at);
assert.equal(compact.meta.window, '48h');
const ids = new Set(candidate.connections.map(row => row.id));
assert.ok(compact.connections.every(row => ids.has(row.id)));
const digest = value => createHash('sha256').update(value).digest('hex');
const checksum = digest(full);

const dir = await mkdtemp(join(tmpdir(), 'investedia-globe-staging-'));
const backup = join(dir, 'retained.json');
const published = join(dir, 'published.json');
await writeFile(backup, full);
await writeFile(published, '{}');
const restore = async file => {
  const bytes = await readFile(file);
  if (digest(bytes) !== checksum) throw new Error('Snapshot checksum mismatch');
  checked(bytes);
  const temp = published + '.tmp';
  await copyFile(file, temp);
  await rename(temp, published);
};
await assert.rejects(restore(published), /checksum/);
await restore(backup);
assert.equal(digest(await readFile(published)), checksum);

let outage = false;
let origin;
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json',
  '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp', '.woff2':'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'GET') return res.writeHead(405, {Allow:'GET'}).end();
    const url = new URL(req.url, origin);
    const send = (body, type) => res.writeHead(200, {
      'Content-Type':type, 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'
    }).end(body);
    if (url.pathname === '/v1/connections') {
      if (!['', '?window=48h'].includes(url.search)) return res.writeHead(400).end();
      if (outage) return res.writeHead(503).end();
      return send(url.search ? recent : await readFile(published), 'application/json');
    }
    if (url.pathname === '/assets/globe/connections.json') return send(await readFile(published), 'application/json');
    if (['/assets/runtime-config.js','/assets/live-config.js'].includes(url.pathname)) {
      return send('window.INV_CONFIG=' + JSON.stringify({
        apiBaseUrl:origin, dataMode:'worker', accountsEnabled:false, analyticsEnabled:false,
        supabase:{url:'',publishableKey:''}
      }), 'text/javascript');
    }
    const path = resolve(site, '.' + decodeURIComponent(url.pathname));
    if (!path.startsWith(site + sep)) return res.writeHead(403).end();
    send(await readFile(path), mime[extname(path)] || 'application/octet-stream');
  } catch { res.writeHead(404).end(); }
});
let browser;
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(origin + '/v1/connections', {method:'POST'})).status, 405);
  assert.equal((await fetch(origin + '/v1/connections?unexpected=1')).status, 400);
  browser = await launch();
  for (const width of [1440,390]) {
    const context = await browser.newContext({viewport:viewport(width), isMobile:width===390,
      hasTouch:width===390, serviceWorkers:'block'});
    try {
      await context.route('**/*', route =>
        route.request().method() === 'GET' && new URL(route.request().url()).origin === origin
          ? route.continue() : route.abort());
      const page = await context.newPage();
      for (const source of ['api', 'static']) {
        outage = source === 'static';
        await page.goto(origin + '/assets/globe/news.html', {waitUntil:'domcontentloaded'});
        const status = page.locator('#connections-freshness[data-source="' + source + '"]');
        await status.waitFor({state:'attached',timeout:15000});
        assert.equal(await status.getAttribute('data-generated-at'), candidate.generated_at);
        console.log(JSON.stringify({width,source,generatedAt:candidate.generated_at}));
      }
    } finally { await context.close(); }
  }
  console.log(JSON.stringify({old:previous.generated_at, fresh:candidate.generated_at,
    full:candidate.connections.length, recent:compact.connections.length, sha256:checksum}));
} finally {
  await browser?.close();
  if (server.listening) await new Promise(resolve => server.close(resolve));
  await Promise.all([rm(published, {force:true}), rm(backup, {force:true})]);
}
