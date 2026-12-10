import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const src = await readFile(new URL('../assets/js/ui.js', import.meta.url), 'utf8');
// Evaluate just the three helpers from ui.js (the rest needs a browser).
const grab = name => src.match(new RegExp('^\\s*const ' + name + ' = .*$', 'm'))[0];
const UI = new Function('location', grab('escHtml') + grab('safeUrl') + grab('nhref') + 'return { nhref, esc: escHtml };')({ href: 'https://www.investedia.com/' });

test('nhref drops non-http(s) URLs and escapes the attribute', () => {
  assert.equal(UI.nhref({ url: 'javascript:alert(1)' }), 'href="article.html"');
  assert.equal(UI.nhref({ url: 'data:text/html,x' }), 'href="article.html"');
  assert.match(UI.nhref({ url: 'https://a.com/x?a=1&b=2' }), /^href="https:\/\/a\.com\/x\?a=1&amp;b=2" target="_blank" rel="noopener"$/);
  assert.doesNotMatch(UI.nhref({ url: 'https://a.com/"><script>' }), /"><script>/);
});

test('esc escapes headline text', () => {
  assert.equal(UI.esc('<img src=x onerror=1> & "q"'), '&lt;img src=x onerror=1&gt; &amp; &quot;q&quot;');
});

test('source never interpolates a raw feed URL or headline', async () => {
  assert.doesNotMatch(src, /href="\$\{n\.url\}"/);
  for (const f of ['../assets/js/ui.js', '../src/pages/account/dashboard.html', '../src/pages/news/article.html'])
    assert.doesNotMatch(await readFile(new URL(f, import.meta.url), 'utf8'), /\$\{n\.t\}/, f);
});
