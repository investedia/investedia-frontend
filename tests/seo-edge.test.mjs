import assert from 'node:assert/strict';
import test from 'node:test';
import { onRequestGet as history } from '../functions/history.js';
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

test('the production registry URL stays routable and malformed IDs fall back to the directory', async () => {
  const page = await company(context('/company?id=lei:00000000000000000000', {}));
  assert.equal(page.status, 404);
  assert.equal(page.headers.get('x-robots-tag'), 'noindex');
  for (const path of ['/company?id=..%2Fadmin', '/company?id=', '/company?id=lei:']) {
    const r = await company(context(path, {}));
    assert.equal(r.status, 301);
    assert.equal(r.headers.get('location'), 'https://www.investedia.com/companies');
  }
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

const historyId = 'h547fbcb923';
const historyFile = 'articles/2000-0-46a78f31ba.json';
const historyArticle = {
  id: historyId, headline: 'Historic & sourced event', date: '2000-01-13',
  body: ['The cited source documents the event.', '<script>unexpected()</script>'],
  sources: [{name: 'Primary source', url: 'https://example.com/archive#record'}],
  attribution: 'Source attribution', published: true, editorial_status: 'published',
};
const historyAssets = {
  '/assets/seo-history/15.json': {[historyId]: {file: historyFile, links: [['/countries/bj', 'Benin economic indicators']]}},
  ['/assets/history/' + historyFile]: {rows: [historyArticle]},
};

test('historical articles expose the known canonical, event date, sourced body and related links', async t => {
  const events = rewriter(t);
  const response = await history(context('/history?id=' + historyId + '&utm_source=example', historyAssets));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-robots-tag'), null);
  assert.equal(response.headers.get('cache-control'), 'no-cache');
  const canonical = 'https://www.investedia.com/history?id=' + historyId;
  assert.equal(events['link[rel="canonical"]'].href, canonical);
  assert.equal(events['meta[property="og:url"]'].content, canonical);
  assert.equal(events['meta[property="og:type"]'].content, 'article');
  assert.match(events['#side'].inner, /Historic &amp; sourced event/);
  assert.match(events['#side'].inner, /&lt;script&gt;unexpected\(\)&lt;\/script&gt;/);
  assert.match(events['#side'].inner, /href="\/countries\/bj"/);
  const schema = JSON.parse(events.head.append.match(/<script[^>]+>(.*)<\/script>/)[1]);
  assert.equal(schema.mainEntityOfPage, canonical);
  assert.equal(schema.about.startDate, '2000-01-13');
  assert.equal(schema.datePublished, undefined);
  assert.deepEqual(schema.citation, ['https://example.com/archive#record']);
});

test('a historical article shows a Background section only when its record carries one', async t => {
  // Separate ids, index files and shard files: the edge function caches them by URL for the life of the isolate.
  const cases = [
    ['h1000000001', 'articles/2000-1-46a78f31bb.json', 4, {text: 'Specific, sourced background for this event.'}, true],
    ['h2000000001', 'articles/2000-2-46a78f31bc.json', 8, null, false],
  ];
  for (const [id, file, indexShard, background, expected] of cases) {
    const events = rewriter(t);
    const assets = {
      ['/assets/seo-history/' + String(indexShard).padStart(2, '0') + '.json']: {[id]: {file, links: []}},
      ['/assets/history/' + file]: {rows: [{...historyArticle, id, background}]},
    };
    const response = await history(context('/history?id=' + id, assets));
    assert.equal(response.status, 200);
    assert.equal(/<h3>Background<\/h3>/.test(events['#side'].inner), expected, id);
    assert.match(events['#side'].inner, /The cited source documents the event\./);
  }
});

test('a historical article labels Background by kind and links its sources, next to Why it matters', async t => {
  const id = 'h3000000001', file = 'articles/2000-3-46a78f31bd.json';
  const events = rewriter(t);
  const background = {text: 'Financing came from IDA.', kind: 'mixed', note: 'Built from the IATI record, retrieved 10 December 2026.',
    sources: [{url: 'https://d-portal.org/ctrack.html#view=act&aid=X-1', publisher: 'IATI', title: 'Activity X-1', published: '2020-01-02'}]};
  const assets = {
    '/assets/seo-history/0c.json': {[id]: {file, links: []}},
    ['/assets/history/' + file]: {rows: [{...historyArticle, id, context: {text: 'Computed context.'}, background}]},
  };
  const response = await history(context('/history?id=' + id, assets));
  assert.equal(response.status, 200);
  const html = events['#side'].inner;
  assert.match(html, /<h3>Why it matters<\/h3><p>Computed context\.<\/p><h3>Background and what happened next<\/h3>/);
  assert.match(html, /Built from the IATI record, retrieved 10 December 2026\./);
  assert.match(html, /<a href="https:\/\/d-portal\.org\/ctrack\.html#view=act&amp;aid=X-1"[^>]*>IATI, Activity X-1<\/a> \(2020-01-02\)/);
  assert.doesNotMatch(html, /General background by Investedia/);
});

test('unknown, repeated and unpublished historical IDs cannot render an article', async t => {
  rewriter(t);
  for (const [path, assets, origin] of [
    ['/history?id=h5000000000', historyAssets],
    ['/history?id=' + historyId + '&id=' + historyId, historyAssets],
    ['/history?id=' + historyId,
      {...historyAssets, ['/assets/history/' + historyFile]: {rows: [{...historyArticle, editorial_status: 'draft'}]}},
      'https://preview.example.pages.dev'],
  ]) {
    const response = await history(context(path, assets, origin));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex');
  }
});

test('registered company IDs serve source-backed profiles and consolidate verified aliases', async t => {
  const events = rewriter(t);
  const id = 'lei:5493005KY5ANOTGMLS28';
  const page = '/company?id=' + encodeURIComponent(id);
  const identity = {id, name: 'Westmoreland Coal', country: 'United States', published: true, batch: 'company/release-test'};
  const byte = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(id)))[0];
  const key = (byte >> 1).toString(16).padStart(2, '0');
  const bucket = 'b/' + key + '-a123456789.json';
  const assets = {
    '/assets/companies-intel/index.json': {
      schema: 'investedia.companies-intel-bundle/v1', buckets: {[key]: bucket},
      batches: [{id: identity.batch}],
    },
    ['/assets/companies-intel/' + bucket]: {[id]: identity},
    '/assets/seo-registry.json': {[id]: {canonical: '/companies/westmoreland-coal'}},
  };
  const response = await company(context(page, assets));
  assert.equal(response.status, 200);
  assert.equal(events['link[rel="canonical"]'].href, 'https://www.investedia.com/companies/westmoreland-coal');
  assert.match(events['#co'].inner, /Westmoreland Coal/);
  assert.match(events['#co'].inner, /https:\/\/search.gleif.org\/#\/record\/5493005KY5ANOTGMLS28/);
  assert.equal((await company(context(page + '&c=westmoreland-coal', assets))).status, 404);
  const preview = await company(context(page, assets, 'https://registry.example.pages.dev'));
  assert.equal(preview.headers.get('x-robots-tag'), 'noindex');
});
