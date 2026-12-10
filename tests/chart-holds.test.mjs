import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { create } = createRequire(import.meta.url)('../assets/history-app/chart-holds.js');

const rate = { kind: 'policy-rate', points: [[1, 2]] };
const macro = { kind: 'macro-annual', points: [[1, 2]] };
const ok = body => async () => ({ ok: true, json: async () => body });

test('with a valid list: held ids are left out, others are drawn', async () => {
  const h = create(ok({ ids: ['h1'] }), 'x');
  await h.ready;
  assert.equal(h.loaded, true);
  assert.equal(h.omit('h1', rate), true);
  assert.equal(h.omit('h2', rate), false);
  assert.equal(h.omit('h2', macro), false);
});

test('a chart with no points is never drawn', async () => {
  const h = create(ok({ ids: [] }), 'x');
  await h.ready;
  for (const c of [null, undefined, {}, { points: [] }]) assert.equal(h.omit('h2', c), true);
});

// Fail-closed: every way the list can fail leaves out ALL policy-rate charts and none of the others.
const failures = {
  'HTTP 404': async () => ({ ok: false, status: 404, json: async () => ({}) }),
  'HTTP 500': async () => ({ ok: false, status: 500, json: async () => ({}) }),
  'network error': async () => { throw new TypeError('Failed to fetch'); },
  'bad JSON': async () => ({ ok: true, json: async () => { throw new SyntaxError('Unexpected token <'); } }),
  'JSON null': ok(null),
  'no ids': ok({}),
  'ids not an array': ok({ ids: 'h1' }),
  'ids not strings': ok({ ids: [1, 2] }),
  'no response': async () => undefined,
};
for (const [name, fetchFn] of Object.entries(failures)) {
  test('fail-closed: ' + name, async () => {
    const h = create(fetchFn, 'x');
    await h.ready; // never rejects
    assert.equal(h.loaded, false);
    assert.equal(h.omit('h2', rate), true, 'unverified policy-rate chart must not be drawn');
    assert.equal(h.omit('h1', rate), true);
    assert.equal(h.omit('h2', macro), false, 'other charts still show');
  });
}

test('fail-closed: a list that never answers times out', async () => {
  const hang = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
  const h = create(hang, 'x', 20);
  await h.ready;
  assert.equal(h.loaded, false);
  assert.equal(h.omit('h2', rate), true);
  assert.equal(h.omit('h2', macro), false);
});

test('a partly read list is discarded on failure (no half-open state)', async () => {
  const h = create(async () => ({ ok: true, json: async () => ({ ids: ['h1', 5] }) }), 'x');
  await h.ready;
  assert.equal(h.loaded, false);
  assert.equal(h.omit('h2', rate), true);
});
