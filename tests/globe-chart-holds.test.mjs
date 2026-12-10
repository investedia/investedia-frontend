// Owner rule (9 Dec 2026): held policy-rate charts stay hidden if the hold list can't be loaded (fail closed).
// Loads the real assets/globe/archive.js in a sandbox with a fake fetch and opens a held, a not-held and an FX chart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/globe/archive.js'), 'utf8');
const rate = (id) => ({ id, summary: 's', body: [], chart: { kind: 'policy-rate', url: 'https://data.bis.org/series/BIS,WS_CBPOL,1.0/M.AU', event_month: '2008-03', points: [['2007-12', 6.75], ['2008-02', 7], ['2008-03', 7.25]] } });
const SHARD = { rows: [rate('haaaaaaaaaa'), rate('hbbbbbbbbbb'), { id: 'hcccccccccc', summary: 's', body: [], chart: { kind: 'fx', points: [['2008-01', 1], ['2008-02', 2]] } }] };

function load(holds) {  // holds: object | 'bad-json' | 404 | 'network' | 'hang'
  const json = (v) => ({ ok: true, status: 200, json: async () => v });
  const fetch = async (u, opts = {}) => {
    u = String(u);
    if (u.endsWith('archive/chart-holds.json')) {
      if (holds === 404) return { ok: false, status: 404, json: async () => null };
      if (holds === 'network') throw new TypeError('Failed to fetch');
      if (holds === 'hang') return new Promise((_, no) => opts.signal && opts.signal.addEventListener('abort', () => no(new Error('aborted'))));
      if (holds === 'bad-json') return { ok: true, status: 200, json: async () => JSON.parse('{"ids": [') };
      return json(holds);
    }
    if (u.endsWith('history/index.json')) return json({ articles: [{ file: 'articles/2008.json', key: '2008' }] });
    if (u.endsWith('history/articles/2008.json')) return json(SHARD);
    return { ok: false, status: 404, json: async () => null };
  };
  const ctx = { fetch, URL, Map, Set, Promise, Date, JSON, Math, Number, String, Array, Object, Error, TypeError, AbortController, clearTimeout, setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 20)), console,
    location: { href: 'http://site.test/assets/globe/app.html' }, document: { currentScript: { src: 'http://site.test/assets/globe/archive.js' } } };
  ctx.window = ctx;
  vm.runInNewContext(SRC, ctx);
  const A = ctx.InvArchive;
  const open = (id) => A.detail({ id, historical: true, full: 'h0', published_at: '2008-03-05T00:00:00Z' });
  return { open };
}

test('hold list loaded: the held chart is hidden, others are drawn', async () => {
  const { open } = load({ schema: 'investedia.globe-chart-holds/v1', ids: ['haaaaaaaaaa'] });
  assert.equal((await open('haaaaaaaaaa')).chart, null);
  assert.ok((await open('hbbbbbbbbbb')).chart);
  assert.ok((await open('hcccccccccc')).chart);
});

for (const failure of [404, 'network', 'bad-json', 'hang', { schema: 'x' }, { ids: [1, 2] }, { ids: 'haaaaaaaaaa' }]) {
  test(`hold list fails (${JSON.stringify(failure)}): no policy-rate chart is drawn, other charts still are`, async () => {
    const { open } = load(failure);
    assert.equal((await open('haaaaaaaaaa')).chart, null);
    assert.equal((await open('hbbbbbbbbbb')).chart, null);
    assert.ok((await open('hcccccccccc')).chart, 'non-policy charts are not affected');
  });
}
