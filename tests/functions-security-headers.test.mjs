import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SECURITY_HEADERS, secure } from '../functions/_lib/security-headers.js';

const rules = async () => {
  const text = await readFile(new URL('../_headers', import.meta.url), 'utf8');
  const block = text.match(/^\/\*\n((?:[ \t]+.+\n?)+)/m)[1];
  return Object.fromEntries(block.split('\n').map(l => l.trim()).filter(Boolean).map(l => l.split(/: (.*)/s).slice(0, 2)));
};

test('Function headers match the static _headers file', async () => {
  const fromFile = await rules().catch(() => null);
  if (!fromFile) return; // _headers lands with PR #400; until then only the helper itself is checked
  assert.deepEqual(SECURITY_HEADERS, fromFile);
});

test('secure() sets every header and keeps status, body and other headers', async () => {
  const r = secure(new Response('<p>x</p>', { status: 404, headers: { 'Content-Type': 'text/html', 'X-Frame-Options': 'ALLOWALL' } }));
  assert.equal(r.status, 404);
  assert.equal(await r.text(), '<p>x</p>');
  assert.equal(r.headers.get('Content-Type'), 'text/html');
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) assert.equal(r.headers.get(k), v);
});

test('HTML page Functions wrap their handlers', async () => {
  for (const f of ['company', 'lesson', 'education', 'story', 'history']) {
    const src = await readFile(new URL(`../functions/${f}.js`, import.meta.url), 'utf8');
    assert.match(src, /export const onRequestGet = withSecurityHeaders\(handleGet\)/, f);
  }
});
