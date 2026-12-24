// nav.js finalUrl() must resolve links against the page's <base href="/">, not the page address.
// From 8 to 24 Dec 2026 it used location.href, so on /companies/* pages header links became
// /companies/news?... and "Open AAPL chart" /companies/asset?s=AAPL (404).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../assets/nav/nav.js', import.meta.url), 'utf8');
const start = src.indexOf('function finalUrl(href)');
const end = src.indexOf('\n  function fix(a)', start);
assert.ok(start > 0 && end > start, 'finalUrl() not found in nav.js');
const fn = src.slice(start, end);

function finalUrlOn(pageUrl, baseUrl, redirects = {}) {
  const page = new URL(pageUrl);
  const ctx = {
    URL, ORIGIN: page.origin,
    location: { href: page.href, origin: page.origin },
    document: { baseURI: baseUrl },
    window: { __invRedir: redirects },
  };
  vm.createContext(ctx);
  vm.runInContext(fn + '\nthis.finalUrl = finalUrl;', ctx);
  return href => ctx.finalUrl(href) ?? new URL(href, baseUrl).pathname + new URL(href, baseUrl).search;
}

test('links on a /companies/ page resolve against <base href="/">', () => {
  const f = finalUrlOn('https://investedia.com/companies/apple', 'https://investedia.com/');
  assert.equal(f('news.html?asset=stocks'), '/news?asset=stocks');
  assert.equal(f('asset.html?s=AAPL'), '/asset?s=AAPL');
  assert.equal(f('about.html'), '/about');
  assert.ok(!f('news.html').startsWith('/companies/'));
});

test('pages without a base still resolve relative to themselves', () => {
  const f = finalUrlOn('https://investedia.com/guides/index.html', 'https://investedia.com/guides/index.html');
  assert.equal(f('intro.html'), '/guides/intro');
});

test('nav.js resolves against document.baseURI', () => {
  assert.match(fn, /new URL\(href, document\.baseURI\)/);
  assert.doesNotMatch(fn, /new URL\(href, location\.href\)/);
});
