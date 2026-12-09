import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/js/search-intent.js';

const { understand, bestMatch, periodFor } = globalThis.InvSearchIntent;
const countries = ['Nigeria', 'Japan', 'South Africa', 'United States of America', 'Brazil', 'Germany'];

test('a year becomes a removable time token and leaves the words', () => {
  const r = understand('Nigeria inflation 2016', { countries });
  assert.equal(r.query, 'nigeria inflation');
  assert.deepEqual(r.options, { from: '2016-01-01', to: '2016-12-31', category: '' });
  assert.deepEqual(r.tokens.map(t => t.id), ['time:2016', 'country:Nigeria']);
});

test('removing the time token searches all years', () => {
  const r = understand('Nigeria inflation 2016', { countries, removed: ['time:2016'] });
  assert.equal(r.options.from, '');
  assert.equal(r.query, 'nigeria inflation');
  assert.deepEqual(r.removed, ['time:2016']);
  assert.equal(r.tokens.find(t => t.id === 'time:2016').off, true);
});

test('ranges, since, before and decades', () => {
  assert.deepEqual(understand('oil 2014 to 2016').options, { from: '2014-01-01', to: '2016-12-31', category: '' });
  assert.deepEqual(understand('rate cuts since 2019').options, { from: '2019-01-01', to: '', category: '' });
  assert.equal(understand('rate cuts since 2019').query, 'rate cuts');
  assert.deepEqual(understand('banks before 2008').options, { from: '', to: '2007-12-31', category: '' });
  const d = understand('japan in the 1990s', { countries });
  assert.equal(d.options.from, '1990-01-01'); assert.equal(d.options.to, '1999-12-31'); assert.equal(d.query, 'japan');
});

test('a named period adds its dates and keeps its words', () => {
  const r = understand('banks during the financial crisis');
  assert.equal(r.tokens[0].id, 'period:gfc');
  assert.deepEqual(r.options, { from: '2007-08-01', to: '2009-12-31', category: '' });
  assert.match(r.query, /financial crisis/);
  assert.equal(periodFor(r).id, 'gfc');
});

test('a typed year beats the period dates', () => {
  const r = understand('covid 2021');
  assert.deepEqual([r.options.from, r.options.to], ['2021-01-01', '2021-12-31']);
  assert.equal(periodFor(r).id, 'pandemic');
});

test('type words filter; a lone type word stays a word', () => {
  const r = understand('nvidia news');
  assert.equal(r.options.category, 'articles'); assert.equal(r.query, 'nvidia');
  assert.equal(understand('company').options.category, '');
});

test('switching the country off searches without its words', () => {
  const r = understand('nigeria naira 2024', { countries, removed: ['country:Nigeria'] });
  assert.equal(r.query, 'naira');
});

test('a country searched on its own is a name, not a removable token', () => {
  const r = understand('japan', { countries });
  assert.deepEqual(r.tokens, []); assert.equal(r.query, 'japan');
  assert.equal(understand('japan 2024', { countries }).tokens.length, 2);
});

test('a country with other words keeps its Country token, whatever is cut first', () => {
  for (const q of ['japan 2024', 'japan in 2024', 'japan companies']) {
    const r = understand(q, { countries });
    assert.ok(r.tokens.some(t => t.kind === 'country' && t.country === 'Japan'), q + ': Country token kept');
  }
});

test('demonyms and multiword countries', () => {
  assert.equal(understand('south african mining', { countries }).tokens[0].country, 'South Africa');
  assert.equal(understand('american banks', { countries }).tokens[0].label, 'United States');
});

test('tickers, numbers and plain names are left alone', () => {
  for (const q of ['AAPL', 'apple', '2020.HK', 'bp']) {
    const r = understand(q, { countries });
    assert.equal(r.options.category, ''); assert.equal(r.options.to, '');
  }
  assert.deepEqual(understand('', { countries }).tokens, []);
});

test('best match prefers the understood country, then an exact entity name', () => {
  const results = [{ category: 'articles', title: 'Nigeria raises rates' }, { category: 'countries', title: 'Nigeria' }];
  assert.equal(bestMatch(results, understand('nigeria rates', { countries })).title, 'Nigeria');
  const co = [{ category: 'companies', title: 'Nvidia' }, { category: 'articles', title: 'Nvidia results' }];
  assert.equal(bestMatch(co, understand('nvidia')).title, 'Nvidia');
  assert.equal(bestMatch([{ category: 'articles', title: 'Nvidia results' }], understand('nvidia')), null);
});
