import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Checks the historical research data and the measurement rule (owner-approved methodology, 30 Nov 2026).
const read = p => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const { window: W, events } = read('assets/research/events.json');
const idx = read('assets/research/index.json');
// Market returns (unlicensed Yahoo Finance closes) are never in the public file. The price-study checks run only where
// the internal preview data exists (assets/research/private/, git-ignored; tools/research/prepare_private.py).
const PRIV = new URL('../assets/research/private/reaction.json', import.meta.url);
const R = fs.existsSync(PRIV) ? JSON.parse(fs.readFileSync(PRIV, 'utf8')).events : null;
const studied = R ? events.map(e => ({ ...e, reaction: R[e.id].reaction })) : [];
const priv = { skip: R ? false : 'internal preview data not present (assets/research/private/)' };

test('public research data carries no market prices or returns', () => {
  const banned = /"(reaction|ret|z|base|event_week|pts|daily)"\s*:/;
  for (const f of ['events.json', 'verified-events.json', 'index.json', 'companies.json'])
    assert.doesNotMatch(fs.readFileSync(new URL('../assets/research/' + f, import.meta.url), 'utf8'), banned, f);
});
const DAY = 864e5, d = s => Date.parse(s + 'T00:00:00Z');
const monday = t => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY;

test('every event uses the same window: 4 weeks before to 8 after', priv, () => {
  assert.deepEqual([W.before, W.after], [4, 8]);
  for (const e of studied) for (const r of e.reaction) {
    const offs = r.pts.map(p => p[0]);
    assert.equal(offs[0], -4, e.id + ' ' + r.s);
    assert.ok(offs.includes(0) && offs.at(-1) <= 8, e.id + ' ' + r.s);
  }
});

test('event week contains the event; weekend events move to the next week', priv, () => {
  for (const e of studied) {
    const ev = d(e.date), wd = new Date(ev).getUTCDay(), weekend = wd === 0 || wd === 6;
    const target = monday(ev) + (weekend ? 7 * DAY : 0);
    for (const r of e.reaction) {
      assert.equal(monday(d(r.event_week)), target, `${e.id} ${r.s}: event week ${r.event_week}`);
      assert.equal(d(r.event_week) - d(r.base), 7 * DAY, `${e.id} ${r.s}: base is the week before`);
    }
  }
});

test('known checks against the public record', priv, () => {
  const spx = id => studied.find(e => e.id === id).reaction.find(r => r.s === 'SPX');
  const at = (r, w) => r.pts.find(p => p[0] === w)[2];
  assert.equal(spx('liberation-day-2025').event_week, '2025-04-04');
  assert.ok(Math.abs(at(spx('liberation-day-2025'), 0) - -9.08) < .05);
  assert.equal(spx('deepseek-2025').event_week, '2025-01-31');
  assert.equal(spx('oct7-attack-2023').event_week, '2023-10-13');
});

test('coverage numbers are consistent and per-1,000 shares match raw counts', () => {
  for (const e of events) {
    assert.ok(e.n_articles <= e.n_window, e.id);
    assert.ok(Math.abs(e.per1k - (e.n_window ? e.n_articles / e.n_window * 1000 : 0)) < .1, e.id);
  }
  assert.equal(idx.months.length, idx.tot.length);
  for (const t of idx.terms) assert.ok(fs.existsSync(new URL(`../assets/research/terms/${t.f}.json`, import.meta.url)), t.f);
});
