import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../assets/js/companies.js', import.meta.url), 'utf8');
const directory = JSON.parse(readFileSync(new URL('../data/companies.json', import.meta.url), 'utf8'));

async function companyIndex(companies = directory.companies) {
  const context = {
    window: {},
    document: { readyState: 'loading', addEventListener() {} },
    fetch: async path => ({ ok: path === 'data/companies.json', json: async () => ({ companies }) }),
  };
  vm.runInNewContext(source, context);
  await context.window.InvCompany.load();
  return context.window.InvCompany;
}

test('qualified tickers distinguish local equity and depositary shares without changing chart keys', async () => {
  const index = await companyIndex();
  const hdfc = index.of('XNSE:HDFCBANK');
  assert.equal(hdfc.slug, 'hdfc-bank');
  assert.equal(index.of('XNYS:HDB'), hdfc);
  assert.equal(index.of('HDB'), hdfc);
  assert.equal(index.of('XNAS:HDB'), null);
  assert.equal(hdfc.listings.find(l => l.s === 'HDB').cur, 'INR');
  const ads = hdfc.listings.find(l => l.s === 'XNYS:HDB');
  assert.equal(ads.cur, 'USD');
  assert.equal(ads.tracked, false);
});

test('numeric symbols require an exchange for a ticker match', async () => {
  const index = await companyIndex();
  const listing = index.of('XTKS:6758').listings.find(l => l.s === 'SONY');
  assert.equal(index.matchesTicker(listing, 'xtks:6758'), true);
  assert.equal(index.matchesTicker(listing, 'xnys:6758'), false);
  assert.equal(index.matchesTicker(listing, '6758'), false);
});

test('an ambiguous exchange-symbol pair never resolves to an arbitrary issuer', async () => {
  const companies = [{ slug: 'first', listings: [{ s: 'A.US', official_symbol: 'A', mic: 'XNYS' }] },
    { slug: 'second', listings: [{ s: 'B.US', official_symbol: 'A', mic: 'XNYS' }] }];
  const index = await companyIndex(companies);
  assert.equal(index.of('XNYS:A'), null);
  assert.equal(index.of('A.US').slug, 'first');
});
