import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { archiveStore } from '../tools/r2-proof/archive.mjs';
import { memoryRange, packObjects, readMember } from '../tools/r2-proof/packs.mjs';
import { onRequestGet as story } from '../functions/story.js';
import { onRequestGet as company } from '../functions/company.js';
import { onRequestGet as lesson } from '../functions/lesson.js';
import { onRequestGet as education } from '../functions/education.js';

const article = {
  id: 'public-article', headline: 'Rates & markets', summary: 'A source-backed Investedia summary.',
  why: 'Market context goes here. </script><script>unexpected()</script>',
  source: { name: 'Official publisher', url: 'https://example.com/report' },
  published_at: '2026-11-25T10:00:00Z', ai_summary: true,
};

function context(path, entries, origin = 'https://www.investedia.com') {
  return {
    request: new Request(origin + path),
    env: { ASSETS: { fetch: async request => {
      const match = entries[new URL(request.url).pathname];
      return match instanceof Response ? match : match ? Response.json(match) : new Response('', { status: 404 });
    } } },
    next: async () => new Response('<html><head></head><body></body></html>', {
      headers: { 'Content-Type': 'text/html', 'Content-Length': '37', ETag: '"base"' },
    }),
  };
}

function rewriter(t) {
  const events = {};
  class Recorder {
    handlers = new Map();
    on(selector, handler) { this.handlers.set(selector, handler); return this; }
    transform(response) {
      for (const [selector, handler] of this.handlers) {
        const recording = {};
        handler.element({
          setInnerContent: value => { recording.inner = value; },
          setAttribute: (name, value) => { recording[name] = value; },
          remove: () => { recording.removed = true; },
          append: value => { recording.append = value; },
          after: value => { recording.after = value; },
        });
        events[selector] = recording;
      }
      return response;
    }
  }
  const original = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = Recorder;
  t.after(() => { globalThis.HTMLRewriter = original; });
  return events;
}

// Cloudflare provides this global in production.
globalThis.HTMLRewriter = class {};

const pilot = { [article.id]: { country: 'us', country_name: 'United States' } };
const assets = {
  ['/assets/globe/library/' + article.id + '.json']: article,
  '/assets/seo-articles.json': pilot,
};

test('a selected article has matching social and canonical URLs and visible source-backed HTML', async t => {
  const events = rewriter(t);
  const response = await story(context('/story?id=public-article&utm_source=example', assets));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-robots-tag'), null);
  assert.equal(response.headers.get('etag'), null);
  assert.equal(events['link[rel="canonical"]'].href, 'https://www.investedia.com/story?id=public-article');
  assert.equal(events['meta[property="og:url"]'].content, events['link[rel="canonical"]'].href);
  assert.equal(events['meta[name="robots"]'].removed, true);
  assert.match(events['#sp'].inner, /<h1>Rates &amp; markets<\/h1>/);
  assert.match(events['#sp'].inner, /<a href="https:\/\/example\.com\/report">Official publisher<\/a>/);
  assert.match(events['#sp'].inner, /&lt;\/script&gt;/);
  assert.match(events['#sp'].after, /href="\/countries\/us"/);
  const json = JSON.parse(events.head.append.match(/<script[^>]+>(.*)<\/script>/)[1]);
  assert.equal(json['@type'], 'NewsArticle');
  assert.equal(json.datePublished, article.published_at);
  assert.equal(json.headline, article.headline);
  assert.equal(json.author, undefined);
});

test('public archive articles and preview pages remain accessible with noindex', async t => {
  const events = rewriter(t);
  const file = '/assets/globe/library/' + article.id + '.json';
  const date = '2026-11-25';
  const rolled = {
    '/assets/globe/library-days/ids.json': { [article.id]: date },
    ['/assets/globe/library-days/' + date + '.json']: { [article.id]: article },
    '/assets/seo-articles.json': {},
  };
  const ctx = context('/story?id=public-article', rolled);
  const response = await story(ctx);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex');
  assert.equal(events.head.append, undefined);
  const preview = await story(context('/story?id=public-article',
    { [file]: article, '/assets/seo-articles.json': pilot }, 'https://branch.example.pages.dev'));
  assert.equal(preview.headers.get('x-robots-tag'), 'noindex');
});

test('moving a story bundle preserves the public URL, canonical and source-backed body', async t => {
  const events = rewriter(t);
  const root = await mkdtemp(join(tmpdir(), 'investedia-r2-seo-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const site = join(root, 'site');
  const store = archiveStore(join(root, 'bucket'));
  const base = '/assets/globe/library-days/';
  const date = '2026-11-25';
  const bundled = {
    [base + 'ids.json']: { [article.id]: date },
    [base + date + '.json']: { [article.id]: article },
  };
  for (const [path, value] of Object.entries(bundled)) {
    const file = join(site, path.slice(1));
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value));
  }
  await store.stage(site, 'baseline', Object.keys(bundled));
  await store.promote('baseline', null);
  const packs = await packObjects(Object.keys(bundled), path => readFile(join(site, path.slice(1))));
  await rm(site, { recursive: true });
  const readPacked = async request => {
    const bytes = await readMember(packs.entries, new URL(request.url).pathname, memoryRange(packs.packs));
    return bytes ? new Response(bytes) : null;
  };
  for (const load of [store.serve, readPacked]) {
    const ctx = context('/story?id=public-article', { '/assets/seo-articles.json': pilot });
    const staticFetch = ctx.env.ASSETS.fetch;
    ctx.env.ASSETS.fetch = async request => (await load(request)) ?? staticFetch(request);
    const response = await story(ctx);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-robots-tag'), null);
    assert.equal(events['link[rel="canonical"]'].href, 'https://www.investedia.com/story?id=public-article');
    assert.match(events['#sp'].inner, /Official publisher/);
  }
});

test('malformed, missing and restricted articles are excluded with the correct status', async t => {
  rewriter(t);
  for (const path of ['/story', '/story?id=public-article&id=other', '/story?id=missing']) {
    assert.equal((await story(context(path, assets))).status, 404);
  }
  for (const restriction of [{ draft: true }, { demo: true }, { visibility: 'restricted' }, { published: false }]) {
    const file = '/assets/globe/library/' + article.id + '.json';
    const response = await story(context('/story?id=public-article', { ...assets, [file]: { ...article, ...restriction } }));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    assert.doesNotMatch(await response.text(), /Investedia summary/);
  }
  const failed = await story(context('/story?id=missing', {
    '/assets/globe/library/missing.json': new Response('', { status: 503 }),
  }));
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get('cache-control'), 'no-store');
});

test('legacy company links redirect only to existing canonical paths', async () => {
  const landing = await company(context('/company', {}));
  assert.equal(landing.status, 301);
  assert.equal(landing.headers.get('location'), 'https://www.investedia.com/companies');
  const profile = await company(context('/company?c=apple&ref=example', {
    '/companies/apple': new Response('', { status: 200 }),
  }));
  assert.equal(profile.status, 301);
  assert.equal(profile.headers.get('location'), 'https://www.investedia.com/companies/apple');
  for (const path of ['/company?c=missing', '/company?c=..%2Fadmin', '/company?c=apple&c=admin']) {
    assert.equal((await company(context(path, {}))).status, 404);
  }
});


test('expanded companies render source-backed content without per-company HTML files', async t => {
  const events = rewriter(t);
  const record = {name:'Example Company',description:'Source-backed descriptive text.',sources:[{name:'Fixture',url:'https://example.test/record'}]};
  const ctx = context('/company?c=example-company',{
    '/assets/seo-companies/e.json':{'example-company':{path:'/company?c=example-company',label:'Example Company',record,country:{path:'/countries/be',label:'Belgium economic indicators'}}},
    '/data/companies-more/e.json':{'example-company':record},
  });
  const response = await company(ctx);
  assert.equal(response.status,200);
  assert.equal(events['link[rel="canonical"]'].href,'https://www.investedia.com/company?c=example-company');
  assert.match(events['#co'].inner, /Source-backed descriptive text/);
  assert.match(events['#co'].after, /href="\/countries\/be"/);
  assert.match(events.head.append, /Organization/);
  const hidden = await company(context('/company?c=example-company',{
    '/data/companies-more/e.json':{'example-company':{...record,private:true}},
  },'https://www.investedia.com:8443'));
  assert.equal(hidden.status,404);
});

test('interactive lesson and glossary URLs retain their interfaces with reading-page canonicals', async t => {
  const events = rewriter(t);
  const manifest={modules:{'rates':{path:'/education/lessons/rates',title:'Reading rates',description:'A completed lesson.'}},
    terms:{inflation:{path:'/education/glossary/i#inflation',label:'Inflation',description:'A sustained increase in the general price level.'}}};
  const entries={'/assets/seo-education.json':manifest};
  assert.equal((await lesson(context('/lesson?module=rates',entries))).status,200);
  assert.equal(events['link[rel="canonical"]'].href,'https://www.investedia.com/education/lessons/rates');
  assert.equal((await education(context('/education?term=inflation',entries))).status,200);
  assert.equal(events['link[rel="canonical"]'].href,'https://www.investedia.com/education/glossary/i');
  assert.equal((await education(context('/education?term=private',entries))).headers.get('X-Robots-Tag'),'noindex');
});
