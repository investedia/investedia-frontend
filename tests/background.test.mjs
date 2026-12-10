import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { render } = createRequire(import.meta.url)('../assets/history-app/background.js');

test('empty or missing text renders nothing', () => {
  assert.equal(render(null), '');
  assert.equal(render({ text: '  ' }), '');
});
test('legacy record: Background heading and the general-background note', () => {
  const h = render({ text: 'Old text' });
  assert.match(h, /<h3>Background<\/h3>/);
  assert.match(h, /General background by Investedia, not from the cited source\./);
});
test('kind decides the label; sourced kinds carry no legacy note', () => {
  assert.match(render({ text: 'x', kind: 'prior' }), /<h3>Background<\/h3>/);
  assert.match(render({ text: 'x', kind: 'outcome' }), /<h3>What happened next<\/h3>/);
  assert.match(render({ text: 'x', kind: 'mixed' }), /<h3>Background and what happened next<\/h3>/);
  assert.doesNotMatch(render({ text: 'x', kind: 'outcome' }), /General background by Investedia/);
});
test('note replaces the legacy note and is escaped', () => {
  const h = render({ text: 'x', kind: 'prior', note: 'From <b>IATI</b>' });
  assert.match(h, /<i>From &lt;b&gt;IATI&lt;\/b&gt;<\/i>/);
});
test('text is escaped', () => {
  assert.doesNotMatch(render({ text: '<script>alert(1)</script>' }), /<script>/);
});
test('source links: http(s) only, no credentials, escaped, plain text otherwise', () => {
  const h = render({ text: 'x', kind: 'prior', sources: [
    { url: 'https://example.org/a?b=1&c=2', publisher: 'Pub', title: 'T"', published: '2009-12-31' },
    { url: 'javascript:alert(1)', publisher: 'Bad' },
    { url: 'https://u:p@example.org/', publisher: 'Cred' },
    { url: 'https://example.org/', publisher: '', title: '' },
  ] });
  assert.match(h, /<a href="https:\/\/example\.org\/a\?b=1&amp;c=2"[^>]*>Pub, T&quot;<\/a> \(2009-12-31\)/);
  assert.doesNotMatch(h, /href="javascript/);
  assert.doesNotMatch(h, /u:p@/);
  assert.match(h, /Bad(?![^<]*<\/a>)/);
  assert.match(h, />example\.org<\/a>/);
});
test('inherited property names are not treated as a kind', () => {
  assert.match(render({ text: 'x', kind: 'toString' }), /<h3>Background<\/h3>/);
  assert.match(render({ text: 'x', kind: 'constructor' }), /General background by Investedia/);
});
