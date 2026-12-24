import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { backgroundSection, backgroundView } from '../functions/_lib/background.js';
const { render } = createRequire(import.meta.url)('../assets/history-app/background.js');

// The reader (browser) and the edge page (SEO) must show the same label, text, note and source links.
const norm = html => html.replace(/ class="t-sm"| target="_blank"/g, '').replace(/&#39;/g, "'");
const cases = [
  { text: 'Old text' },
  { text: 'x', kind: 'prior', note: 'From IATI' },
  { text: 'x', kind: 'outcome' },
  { text: 'x', kind: 'mixed', note: 'n', sources: [{ url: 'https://example.org/a?b=1&c=2', publisher: 'Pub', title: 'T"', published: '2009-12-31' }] },
  { text: 'x', kind: 'toString' },
  { text: '<b>x</b>', kind: 'prior', sources: [{ url: 'javascript:alert(1)', publisher: 'Bad' }, { url: 'https://u:p@example.org/', publisher: 'Cred' }, { url: 'https://example.org/' }] },
  { text: '   ' }, null,
];
test('reader and edge render the same Background block', () => {
  for (const bg of cases) assert.equal(norm(backgroundSection(bg)), norm(render(bg)), JSON.stringify(bg));
});
test('edge never links an unsafe URL', () => {
  const h = backgroundSection(cases[5]);
  assert.doesNotMatch(h, /href="javascript/);
  assert.doesNotMatch(h, /u:p@/);
});
test('reader, edge and Globe share one data contract (view)', () => {
  const { view } = createRequire(import.meta.url)('../assets/history-app/background.js');
  for (const bg of cases) assert.deepEqual(backgroundView(bg), view(bg), JSON.stringify(bg));
  assert.equal(view({ text: 'x', kind: 'outcome' }).label, 'What happened next');
  assert.equal(view({ text: 'x', kind: 'mixed' }).label, 'Background and what happened next');
  assert.equal(view({ text: 'x' }).note, 'General background by Investedia, not from the cited source.');
});
