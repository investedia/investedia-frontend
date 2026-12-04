import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { cellAt } from './layouts.mjs';
import { gzipSync } from 'node:zlib';
import { packObjects, readMember, memoryRange } from './packs.mjs';

const site = resolve(process.argv[2] || '.local/r2b-collected-verify');
const output = resolve(process.argv[3] || '.local/r2-proof');
await mkdir(output, { recursive: true });
assert.ok(process.env.QA_CHROME, 'Set QA_CHROME to the Chrome or Chromium executable');
const raw = path => readFile(join(site, path));
const root = '/assets/search/';
const facility = '/assets/facilities/';
const manifest = JSON.parse(await raw(root + 'manifest.json'));
const index = JSON.parse(await raw(facility + 'index.json'));
const clusterRows = await Promise.all(Object.values(index.clusters).map(async name =>
  JSON.parse(await raw(facility + name)).rows));
const density = new Map();
for (const [lat, lon, n] of clusterRows[2]) {
  const cell = cellAt(lat, lon);
  density.set(cell, (density.get(cell) || 0) + n);
}
const [denseCell] = [...density].sort((a,b) => b[1] - a[1])[0];
const [denseLat, denseLon] = denseCell.split('_').map((value, dimension) => Number(value)*2 + 1 - (dimension ? 180 : 90));
const layout = await packObjects(Object.values(manifest.files).map(name => root + name), raw, 16 * 1024 * 1024);
const range = memoryRange(layout.packs);
const mime = { '.json':'application/json', '.js':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.svg':'image/svg+xml', '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg' };
let packed = false, workload = index.points;
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!resolve(site, '.'+path).startsWith(site + sep)) return res.writeHead(404).end();
    let bytes;
    if (path === '/qa-bench.html') {
      bytes = Buffer.from('<script src="/assets/search-core.js"></script>');
    } else if (packed && layout.entries.has(path)) {
      bytes = await readMember(layout.entries, path, range);
    } else if (workload !== index.points && path === facility + 'index.json') {
      bytes = Buffer.from(JSON.stringify({ ...index, points: workload }));
    } else if (workload !== index.points && Object.values(index.clusters).some(file => path === facility + file)) {
      const { rows } = JSON.parse(await raw(path));
      const total = rows.reduce((sum, row) => sum + row[2], 0);
      let sum = 0, assigned = 0;
      const scaled = rows.map(([lat, lon, n, k]) => {
        sum += n;
        const next = Math.round(sum * workload / total);
        const row = [lat, lon, next - assigned, k];
        assigned = next;
        return row;
      });
      assert.equal(assigned, workload);
      bytes = Buffer.from(JSON.stringify({ rows: scaled }));
    } else {
      bytes = await raw(path);
    }
    const gzip = path.startsWith(root);
    res.writeHead(200, {
      'Content-Type': mime[extname(path)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "connect-src 'self'; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; frame-src 'self'",
      ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
    }).end(gzip ? gzipSync(bytes) : bytes);
  } catch { res.writeHead(404).end(); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const profile = await mkdtemp(join(output, 'chrome-'));
const chrome = spawn(process.env.QA_CHROME, ['--headless=new','--remote-debugging-port=0',
  '--user-data-dir='+profile,'--enable-unsafe-swiftshader','--no-first-run','--disable-background-networking',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','about:blank'], { windowsHide: true, stdio: 'ignore' });
let ws;
try {
  let port;
  for (let i=0; i<100 && !port; i++) {
    try { port = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split(/\s/)[0]; }
    catch { await wait(100); }
  }
  assert.ok(port, 'Chrome debugging endpoint did not start');
  const [target] = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await once(ws, 'open');
  let id = 0;
  const pending = new Map();
  ws.onmessage = ({ data }) => {
    const result = JSON.parse(data);
    pending.get(result.id)?.(result);
  };
  const send = async (method, params = {}) => {
    const key = ++id;
    const result = await new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('Chrome command timeout: ' + method)), 45000);
      pending.set(key, response => { clearTimeout(deadline); resolve(response); });
      ws.send(JSON.stringify({ id: key, method, params }));
    });
    pending.delete(key);
    if (result.error) throw new Error(JSON.stringify(result.error));
    return result.result;
  };
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const navigate = async (path, condition) => {
    await send('Page.navigate', { url: origin + path });
    for (let i=0; i<120; i++) {
      await wait(150);
      try { if (await evaluate(condition)) return; } catch {}
    }
    throw new Error('Timed out loading '+path);
  };
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:2, mobile:true });
  await send('Emulation.setTouchEmulationEnabled', { enabled:true });
  await send('Emulation.setCPUThrottlingRate', { rate:4 });
  await send('Network.emulateNetworkConditions', { offline:false, latency:80,
    downloadThroughput:200000, uploadThroughput:80000 });
  const queries = ['NVDA', 'Bank of England', 'inflation'];
  const measurements = [];
  for (const candidate of [false, true, true, false]) {
    packed = candidate;
    for (const query of queries) {
      await navigate('/qa-bench.html', '!!window.InvSearchCore');
      const result = await evaluate(`(async () => {
        const start = performance.now();
        const get = async name => {
          const res = await fetch('/assets/search/' + name);
          if (!res.ok) throw Error(res.status + ' ' + name);
          return res.json();
        };
        const manifest = await get('manifest.json');
        const engine = InvSearchCore.create(manifest, get);
        const response = await engine.search(${JSON.stringify(query)}, { limit:10 });
        const coldMs = performance.now() - start;
        const warm = performance.now();
        await engine.search(${JSON.stringify(query)}, { limit:10 });
        const warmMs = performance.now() - warm;
        return { coldMs, warmMs, ids:response.results.map(x=>x.id) };
      })()`);
      measurements.push({ packed, query, ...result });
      console.error(JSON.stringify({ packed, query, coldMs: result.coldMs, warmMs: result.warmMs }));
      assert.deepEqual(result.ids, measurements.find(row => row.query === query).ids);
    }
  }
  await send('Emulation.setCPUThrottlingRate', { rate:1 });
  await send('Network.emulateNetworkConditions', { offline:false, latency:0, downloadThroughput:-1, uploadThroughput:-1 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.facilityDraws = [];
    for (const type of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      const original = type.prototype.drawArrays;
      type.prototype.drawArrays = function(mode, first, count) {
        if (mode === this.POINTS && window.facilityDraws.length < 2000) window.facilityDraws.push(count);
        return original.call(this, mode, first, count);
      };
    }` });
  const rendered = [];
  for (workload of [index.points, 200000, 500000]) {
    await navigate('/assets/globe/news.html?layer=facilities&qa='+workload, '!!window.EarthGL?.ready');
    const counts = clusterRows.map(rows => rows.length);
    const result = await evaluate(`(async () => {
      const ctx = document.createElement('canvas').getContext('2d');
      const levels = [];
      for (const [level, radius] of [300, 1000, 3000].entries()) {
        window.facilityDraws.length = 0;
        const start = performance.now();
        let frameStart;
        const intervals = [];
        for (let frame=0; frame<90; frame++) {
          const t = await new Promise(requestAnimationFrame);
          if (!EarthGL.draw(ctx,390,700,195,350,radius,${denseLon}+frame/40,${denseLat},0,true)) throw Error('Globe draw failed');
          if (window.facilityDraws.includes(${JSON.stringify(counts)}[level])) {
            if (frameStart !== undefined) intervals.push(t - frameStart);
            frameStart = t;
          }
          if (intervals.length >= 25) break;
        }
        levels.push({ radius, clusterPoints:${JSON.stringify(counts)}[level], frames:intervals.length,
          elapsedMs:performance.now()-start, p95FrameMs:intervals.sort((a,b)=>a-b)[Math.floor(intervals.length*.95)] });
      }
      return { renderer: EarthGL.renderer, software: EarthGL.soft, levels };
    })()`);
    assert.ok(result.levels.every(level => level.frames >= 10), JSON.stringify(result));
    rendered.push({ workload, ...result });
  }
  const report = { mobile: measurements, facilityRendering: rendered, denseCell };
  await writeFile(join(output, 'browser-benchmark.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  ws?.close();
  chrome.kill();
  server.close();
  await rm(profile, { recursive:true, force:true, maxRetries:10, retryDelay:300 }).catch(() => {});
}
