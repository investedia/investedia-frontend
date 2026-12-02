import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const routes = ['admin', 'dashboard', 'profile', 'watchlist'];
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

for (const prefix of ['', 'docs/']) {
  test(`account routes stay out of search indexes (${prefix || 'site root'})`, () => {
    const sitemap = read(prefix + 'sitemap.xml');
    const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => new URL(url).pathname);
    for (const route of routes) {
      assert.match(read(prefix + route + '.html'), /<meta name="robots" content="noindex">/);
      assert.ok(!urls.includes('/' + route) && !urls.includes('/' + route + '.html'), route);
    }
    assert.ok(urls.includes('/privacy'));
  });
}

test('watchlist container styles do not target the shared wordmark letters', () => {
  const source = read('assets/css/watchlist-feed.css');
  assert.match(source, /#wf-root\{[^}]*max-width:1320px/);
  assert.doesNotMatch(source, /\.wl(?=[\s{])/);
  assert.equal(read('assets/watchlist-feed.css'), source);
  assert.equal(read('docs/assets/watchlist-feed.css'), source);
});
