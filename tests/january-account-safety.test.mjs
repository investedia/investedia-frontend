import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../assets/js/ui.js', import.meta.url), 'utf8');
const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));

test('optional analytics requires consent and sends only bounded fields', () => {
  const sent = [];
  let allowed = false;
  const window = { INV_CONFIG: { analyticsEnabled: true }, InvConsent: { allows: () => allowed },
    addEventListener() {} };
  runInNewContext(slice('  const measuredEvents', '  const gIcon'), {
    window, authOn: true, location: { hostname: 'www.investedia.com' }, page: 'watchlist',
    document: { addEventListener() {} }, navigator: { userAgent: 'Browser' },
    innerWidth: 390, store: () => null, SB_URL: 'https://staging.example.test', SB_KEY: 'public-fixture',
    fetch: async (_, request) => sent.push(JSON.parse(request.body))
  });
  window.invTrack('watch', 'private input');
  assert.equal(sent.length, 0);
  allowed = true;
  window.invTrack('signup', 'private input');
  window.invTrack('watch', 'private input');
  assert.deepEqual(sent, [{ type: 'watch', path: '/watchlist', device: 'phone' }]);
});

test('password recovery distinguishes provider errors, rate limits and generic success', async () => {
  const control = new Map();
  const target = {
    getAttribute: name => control.get(name),
    setAttribute: (name, value) => control.set(name, value),
    removeAttribute: name => control.delete(name)
  };
  const feedback = [];
  let response = { error: null };
  let calls = 0;
  runInNewContext(slice("  au.querySelector('.auth-forgot').onclick", "  au.querySelector('.auth-f').onsubmit"), {
    au: { querySelector: selector => selector === '.auth-forgot' ? target : { value: 'sample@example.test' } },
    authOn: true, location: { origin: 'https://staging.example.test' },
    auMsg: (text, success) => feedback.push([text, success]),
    sbLoad: async () => ({ auth: { resetPasswordForEmail: async (_, options) => {
      calls++;
      assert.equal(options.redirectTo, 'https://staging.example.test/profile.html');
      if (response instanceof Error) throw response;
      return response;
    } } })
  });
  const event = { preventDefault() {}, currentTarget: target };
  for (const [result, expected] of [
    [{ error: null }, /If this email/],
    [{ error: { status: 404 } }, /If this email/],
    [{ error: { status: 429 } }, /Too many requests/],
    [{ error: { status: 500 } }, /Could not request/],
    [new Error('offline'), /Could not request/]
  ]) {
    response = result;
    await target.onclick(event);
    assert.match(feedback.at(-1)[0], expected);
    assert.equal(control.has('aria-busy'), false);
  }
  assert.equal(calls, 5);
});

test('a late read from the previous account cannot paint or save the new account', async () => {
  const reads = new Map();
  const writes = [];
  const feedback = [];
  const window = {};
  runInNewContext(slice('  var INVWATCH =', '  const paintStars'), {
    window, accountNotice: message => feedback.push(message),
    sb: { from: () => ({
      select: () => ({ eq: (_, id) => ({ maybeSingle: () => new Promise(resolve => reads.set(id, resolve)) }) }),
      upsert: async row => { writes.push(row); return { error: new Error('offline') }; }
    }) }
  });
  const watch = window.INVWATCH;
  const a = watch.login({ id: 'a' });
  const b = watch.login({ id: 'b' });
  assert.equal(watch.all().length, 0);
  reads.get('b')({ data: { items: { a: [{ s: 'B' }] } }, error: null });
  await b;
  reads.get('a')({ data: { items: { a: [{ s: 'A' }] } }, error: null });
  await a;
  assert.equal(watch.all().map(row => row.s).join(), 'B');
  assert.equal(writes.length, 0);
  watch.toggle({ kind: 'asset', s: 'B2' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes[0].user_id, 'b');
  assert.equal(watch.all().map(row => row.s).join(), 'B');
  assert.match(feedback.at(-1), /could not be saved/);
  await watch.login(null);
  assert.equal(watch.all().length, 0);
});
