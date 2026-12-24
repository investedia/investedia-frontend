// Rules for dated prices: no old line may appear as today's, and every plotted day is a real trading day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const box = { window: {} }; vm.runInNewContext(readFileSync(new URL('../assets/js/price-series.js', import.meta.url), 'utf8'), box);
const S = box.window.InvSeries, sec = s => Date.parse(s) / 1000, plain = x => JSON.parse(JSON.stringify(x));
const bars = day => ({ d1: { t: ['14:30', '15:00', '18:00', '21:00'].map(h => sec(`${day}T${h}:00Z`)), c: [100, 101, 102, 103] } });
const US = { s: 'TSLA', t: 'stocks', lo: -74 };

test('intraday bars from an old session are dropped, the entry stays', () => {
  const r = S.intra({ s: { TSLA: { ...bars('2026-11-06'), x: 1 } } }, Date.parse('2026-12-23T22:00:00Z'));
  assert.deepEqual(plain(r), { TSLA: { x: 1 } });
});
test('Friday bars are still the latest session on Monday morning, not on Wednesday', () => {
  assert.ok(S.intra({ s: { TSLA: bars('2026-12-18') } }, Date.parse('2026-12-21T08:00:00Z')).TSLA.d1);
  assert.ok(!S.intra({ s: { TSLA: bars('2026-12-18') } }, Date.parse('2026-12-23T08:00:00Z')).TSLA.d1);
});
test('crypto trades at weekends, so two-day-old bars are old', () => {
  assert.ok(!S.intra({ s: { 'BTC-USD': bars('2026-12-18') } }, Date.parse('2026-12-21T08:00:00Z'))['BTC-USD'].d1);
});
test('1D is refused when its line does not contain the price', () => {
  const a = { ...US, p: 394.02, sp: [390, 391, 394.02] }, asof = Date.parse('2026-12-23T21:44:00Z');
  assert.equal(S.periods(a, { d1: bars('2026-12-23').d1, asof }).d, null);
  assert.equal(S.periods({ ...a, p: 102.5 }, { d1: bars('2026-12-23').d1, asof }).d.length, 4);
});
test('without a history file days are counted back over weekdays and marked as approximate', () => {
  const r = S.periods({ ...US, p: 5, sp: [1, 2, 3, 4, 5] }, { asof: Date.parse('2026-12-22T21:44:00Z') });
  assert.deepEqual(plain(r.m.map(p => p.d)), ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22']);
  assert.deepEqual(plain(r.m.map(p => !!p.about)), [true, true, true, true, false]);
  assert.ok(!r.q && !r.y && !r.f);
});
test('after midnight UTC a New York price still belongs to the New York day', () => {
  assert.equal(S.lastSession(US, Date.parse('2026-12-24T00:25:00Z')), '2026-12-23');
  assert.equal(S.lastSession({ t: 'stocks', lo: 139 }, Date.parse('2026-12-24T00:25:00Z')), '2026-12-24');
});
test('history is dated, continued with newer closes, and an outdated history file is not joined to today', () => {
  const day = (d, c) => [sec(`${d}T14:30:00Z`), c, c, c, c, 9], asof = Date.parse('2026-12-23T21:44:00Z');
  const a = { ...US, p: 13, sp: [10, 11, 12, 13] };
  const r = S.periods(a, { hist: { daily: [day('2026-12-18', 10), day('2026-12-21', 11)] }, asof });
  assert.deepEqual(plain(r.m.map(p => [p.d, p.v])), [['2026-12-18', 10], ['2026-12-21', 11], ['2026-12-22', 12], ['2026-12-23', 13]]);
  assert.ok(r.m.every(p => !p.about));
  const old = S.periods(a, { hist: { daily: [day('2026-11-04', 40), day('2026-11-05', 41)] }, asof });
  assert.equal(old.m.length, 4); assert.ok(old.m.every(p => p.v < 20));
});
test('a last bar saved in the middle of a session is replaced by the real close', () => {
  const day = (d, c) => [sec(`${d}T14:30:00Z`), c, c, c, c, 9];
  const r = S.periods({ ...US, p: 13, sp: [10, 11, 12, 13] }, { hist: { daily: [day('2026-12-18', 10), day('2026-12-21', 11), day('2026-12-22', 11.6)] }, asof: Date.parse('2026-12-23T21:44:00Z') });
  assert.deepEqual(plain(r.m.map(p => [p.d, p.v])), [['2026-12-18', 10], ['2026-12-21', 11], ['2026-12-22', 12], ['2026-12-23', 13]]);
});
test('a history file of another listing (different prices) is not used', () => {
  const day = (d, c) => [sec(`${d}T14:30:00Z`), c, c, c, c, 9];
  const r = S.periods({ ...US, p: 13, sp: [11, 12, 13] }, { hist: { daily: [day('2026-12-21', 150), day('2026-12-22', 151)] }, asof: Date.parse('2026-12-23T21:44:00Z') });
  assert.ok(r.m.every(p => p.v < 20));
});
test('history that already includes the latest close gets no second point', () => {
  const day = (d, c) => [sec(`${d}T14:30:00Z`), c, c, c, c, 9];
  const r = S.periods({ ...US, p: 13, sp: [11, 12, 13] }, { hist: { daily: [day('2026-12-22', 12), day('2026-12-23', 13)] }, asof: Date.parse('2026-12-24T00:25:00Z') });
  assert.deepEqual(plain(r.m.map(p => p.d)), ['2026-12-22', '2026-12-23']);
});
test('weekend articles sit on the next trading day; older ones are left out', () => {
  const pts = ['2026-12-18', '2026-12-21', '2026-12-22'].map(d => ({ d }));
  const by = S.place([{ at: '2026-12-20T03:00:00Z' }, { at: '2026-12-22T09:00:00Z' }, { at: '2026-12-01T09:00:00Z' }], pts);
  assert.deepEqual(Object.keys(by), ['1', '2']);
});
