import test from 'node:test';
import assert from 'node:assert/strict';
import { packObjects, readMember, memoryRange } from '../tools/r2-proof/packs.mjs';

test('packs are deterministic and fetch only verified member ranges', async () => {
  const input = { a: Buffer.from('1234'), b: Buffer.from('56'), c: Buffer.from('789') };
  const layout = await packObjects(['c', 'a', 'b'], key => input[key], 6);
  assert.deepEqual(layout, await packObjects(['b', 'c', 'a'], key => input[key], 6));
  assert.equal(layout.packs.size, 2);
  const range = memoryRange(layout.packs);
  assert.deepEqual(await readMember(layout.entries, 'b', (key, offset, length) => {
    assert.equal(offset, 4);
    assert.equal(length, 2);
    return range(key, offset, length);
  }), input.b);
  assert.equal(await readMember(layout.entries, 'withdrawn', assert.fail), null);
  await assert.rejects(readMember(layout.entries, 'b', () => Buffer.from('00')), /integrity/);
  await assert.rejects(readMember(layout.entries, 'b', () => Buffer.from('5')), /integrity/);
  await assert.rejects(packObjects(['a'], key => input[key], 3), /Invalid pack member/);
});
