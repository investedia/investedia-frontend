import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveConnections } from '../tools/january-hosted/functions/v1/connections.js';

const origin = 'https://preview-globe.investedia.pages.dev';
const env = {INV_STAGE_PROXY:'on', INV_STAGE_PUBLIC_ORIGIN:origin};
const now = Date.parse('2026-12-03T00:00:00Z');
const fixture = {schema:'investedia.connections.v1', generated_at:'2026-12-02T23:00:00Z',
  connections:[{id:'fixture'}], meta:{window:'48h'}};
const api = dataset => Response.json(dataset);
const request = (query = '', options) => new Request(origin + '/v1/connections' + query, options);

test('stage overlay supports a preview branch and fails closed for account credentials', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'investedia-overlay-test-'));
  const out = join(tmp, 'overlay');
  const command = fileURLToPath(new URL('../tools/january-hosted/build-stage-config.mjs', import.meta.url));
  const env = {
    INV_STAGE_PUBLIC_ORIGIN:'https://qa.investedia-january-staging.pages.dev',
    INV_STAGE_ACCOUNT_UI:'on', INV_STAGE_ACCESS_CONFIRMED:'yes',
    INV_STAGE_APPROVED_ORIGIN:'https://lfjyoeusblhfpmgwbrhj.supabase.co',
    INV_STAGE_PUBLIC_KEY:'sb_publishable_fake'
  };
  const run = overrides => spawnSync(process.execPath,[command,out],{env:{...env,...overrides}});
  try {
    assert.notEqual(run({}).status,0);
    assert.notEqual(run({INV_STAGE_APPROVED_ORIGIN:'https://stagingref.supabase.co',
      INV_STAGE_ACCESS_CONFIRMED:''}).status,0);
    assert.equal(run({INV_STAGE_ACCOUNT_UI:''}).status,0);
    const config = await readFile(join(out,'assets','runtime-config.js'),'utf8');
    assert.match(config, /"accountsEnabled":false/);
    assert.doesNotMatch(config, /sb_publishable|supabase\.co/);
    assert.notEqual(run({INV_STAGE_ACCOUNT_UI:''}).status,0);
  } finally {
    await rm(join(out,'assets','runtime-config.js'),{force:true});
    await rm(join(out,'_routes.json'),{force:true});
    for (const dir of [join(out,'assets'),out,tmp]) {
      await rmdir(dir).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  }
});

test('only staging can use the fixed first-party GET routes', async () => {
  const calls = [];
  const reader = async (url, options) => {
    calls.push(url);
    assert.deepEqual(options.headers, {Accept:'application/json'});
    assert.equal(options.redirect, 'error');
    return api(fixture);
  };
  for (const [req, settings, status] of [
    [request(), {}, 404],
    [new Request('https://www.investedia.com/v1/connections'), {...env,INV_STAGE_PUBLIC_ORIGIN:'https://www.investedia.com'}, 404],
    [request('', {method:'POST'}), env, 405],
    [request('?window=48h&extra=true'), env, 400]
  ]) assert.equal((await serveConnections(req, settings, reader, () => now)).status,status);
  assert.deepEqual(calls, []);
  const result = await serveConnections(request('?window=48h',{headers:{authorization:'Bearer fixture'}}),env,reader,() => now);
  assert.equal(result.status, 200);
  assert.deepEqual(calls, ['https://api.investedia.com/v1/connections?window=48h']);
  assert.deepEqual(await result.json(),fixture);
});

test('stale, invalid, oversized and unavailable upstream can fall back', async () => {
  for (const [reader, status] of [
    [() => api({...fixture,generated_at:'2026-11-08T00:00:00Z'}), 503],
    [() => api({...fixture,meta:{window:'full'}}), 503],
    [() => api({...fixture,connections:[]}), 503],
    [() => new Response('bad', {headers:{'content-type':'application/json'}}),502],
    [() => new Response('large', {headers:{'content-type':'application/json','content-length':'8388609'}}),502],
    [() => new Response('', {status:500}),502]
  ]) assert.equal((await serveConnections(request('?window=48h'),env,reader,() => now)).status,status);
});
