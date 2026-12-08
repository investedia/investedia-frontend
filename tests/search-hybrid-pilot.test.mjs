import test from 'node:test';
import assert from 'node:assert/strict';
import { embeddingKey, fuse } from '../tools/search/hybrid-pilot.mjs';

test('fuses by stable ID, retains canonical metadata, and degrades to lexical rank', () => {
  const a = { id: 'a', url: '/story?id=a' };
  const b = { id: 'b', url: '/story?id=b' };
  const c = { id: 'c', url: '/story?id=c' };
  assert.deepEqual(fuse([a,b], []).map(x => x.id), ['a','b']);
  const result = fuse([a,a,b], [c,{ ...b, url: 'old' }]);
  assert.deepEqual(result.map(x => x.id), ['b','a','c']);
  assert.equal(result[0].url, b.url);
  assert.deepEqual(result[0].ranks, { lexical: 2, semantic: 2 });
});

test('embedding key changes on source edit, revision or dimension changes', () => {
  const key = embeddingKey('a','title','model-v1',256);
  assert.equal(embeddingKey('a','title','model-v1',256), key);
  assert.notEqual(embeddingKey('a','fixed','model-v1',256), key);
  assert.notEqual(embeddingKey('a','title','model-v2',256), key);
  assert.notEqual(embeddingKey('a','title','model-v1',512), key);
});
