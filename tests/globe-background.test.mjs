// The Globe card shows Background like the History page: kind-aware label, note and source links (QA finding, 18 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets/globe/archive.js'), 'utf8');
const { render } = createRequire(import.meta.url)('../assets/history-app/background.js');
const BG = { text: 'Financing came from IDA.', kind: 'mixed', note: 'Built from the IATI record.', sources: [{ url: 'https://d-portal.org/x', publisher: 'IATI', title: 'X', published: '2020-01-02' }] };
const SHARD = { rows: [
  { id: 'haaaaaaaaaa', summary: 's', body: [], background: BG },
  { id: 'hbbbbbbbbbb', summary: 's', body: [], background: { text: 'Old text.', note: 'General background by Investedia.' } },
  { id: 'hcccccccccc', summary: 's', body: [] }] };

function open(id) {
  const json = (v) => ({ ok: true, status: 200, json: async () => v });
  const fetch = async (u) => { u = String(u);
    if (u.endsWith('archive/chart-holds.json')) return json({ ids: [] });
    if (u.endsWith('history/index.json')) return json({ articles: [{ file: 'articles/2008.json', key: '2008' }] });
    if (u.endsWith('history/articles/2008.json')) return json(SHARD);
    return { ok: false, status: 404, json: async () => null }; };
  const ctx = { fetch, URL, Map, Set, Promise, Date, JSON, Math, Number, String, Array, Object, Error, TypeError, AbortController, clearTimeout, setTimeout,
    location: { href: 'http://site.test/assets/globe/app.html' }, document: { currentScript: { src: 'http://site.test/assets/globe/archive.js' } } };
  ctx.window = ctx; vm.runInNewContext(SRC, ctx);
  return ctx.InvArchive.detail({ id, historical: true, full: 'h0', published_at: '2008-03-05T00:00:00Z' });
}

test('the card gets the whole background record, not only its text', async () => {
  const d = await open('haaaaaaaaaa');
  assert.equal(d.background, BG.text);
  assert.deepEqual(JSON.parse(JSON.stringify(d.backgroundRec)), BG);
  assert.match(render(d.backgroundRec), /<h3>Background and what happened next<\/h3>/);
  assert.match(render(d.backgroundRec), /d-portal\.org/);
  assert.equal((await open('hcccccccccc')).backgroundRec, null);
});

test('legacy background keeps its stored note', async () => {
  const d = await open('hbbbbbbbbbb');
  assert.match(render(d.backgroundRec), /General background by Investedia\./);
});

test('the Globe page loads the shared module before archive.js and renders through it', () => {
  const html = fs.readFileSync(path.join(ROOT, 'assets/globe/app.html'), 'utf8');
  assert.ok(html.indexOf('../history-app/background.js') > 0 && html.indexOf('../history-app/background.js') < html.indexOf('src="archive.js"'));
  assert.match(html, /InvBackground\.view\(d\.backgroundRec/);  // same contract as the reader and edge (view), compact markup
});
