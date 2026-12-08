import { withSecurityHeaders } from './_lib/security-headers.js';
// Server-render the existing article summary and sharing metadata on the stable reader URL.
import { pickTopicPhoto } from './_lib/topic-photo.js';
import { onRequest as publicArticle } from './assets/globe/library/[[path]].js';

const SITE = 'https://www.investedia.com';
const ID = /^[A-Za-z0-9_-]{4,80}$/;
const clip = (s, n) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
};
const escape = s => String(s ?? '').replace(/[&<>"']/g, ch =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export function isPublicArticle(s, id) {
  return s?.id === id && typeof s.headline === 'string' && s.headline.trim()
    && !['demo', 'draft', 'private', 'restricted', 'deleted'].some(key => s[key])
    && (!Object.hasOwn(s, 'status') || s.status === 'published')
    && (!Object.hasOwn(s, 'visibility') || s.visibility === 'public') && s.published !== false;
}

function httpUrl(value) {
  try {
    const url = new URL(value);
    return /^(https?):$/.test(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function reader(context, url) {
  let failed = false;
  const get = async (path, articleId) => {
    try {
      const request = new Request(new URL(path, url.origin));
      const asset = () => context.env.ASSETS.fetch(request);
      const response = articleId ? await publicArticle({
        request, env: context.env, params: { path: articleId + '.json' }, next: asset,
      }) : await asset();
      if (response.ok) return await response.json();
      if (response.status !== 404) failed = true;
    } catch { failed = true; }
    return null;
  };
  return {
    get,
    get failed() { return failed; },
    async find(id) {
      // The public endpoint preserves the existing static and R2 resolution rules.
      const single = await get('/assets/globe/library/' + id + '.json', id);
      if (single) return single;
      const ids = await get('/assets/globe/library-days/ids.json');
      const day = ids?.[id];
      if (/^\d{4}-\d{2}-\d{2}$/.test(day || '')) {
        const bundle = await get('/assets/globe/library-days/' + day + '.json');
        if (bundle?.[id]) return bundle[id];
      }
      for (const path of ['/assets/globe/news-live.json', '/assets/globe/news-48h.json']) {
        const feed = await get(path);
        const match = feed?.stories?.find(s => s?.id === id);
        if (match) return match;
      }
      return null;
    }
  };
}

export function articleMarkup(s, url, image) {
  const summary = String(s.summary || '').trim();
  const context = String(s.why_moved || s.why || '').trim();
  const source = httpUrl(s.source?.url);
  const published = s.published_at;
  const hasDate = typeof published === 'string' && Number.isFinite(Date.parse(published));
  const markup = '<article><h1>' + escape(s.headline) + '</h1>'
    + (hasDate ? '<p><time datetime="' + escape(published) + '">' + escape(published.slice(0, 10)) + '</time></p>' : '')
    + (summary ? '<p>' + escape(summary) + '</p>' : '')
    + (context ? '<h2>Market context</h2><p>' + escape(context) + '</p>' : '')
    + (source && s.source.name ? '<p>Source: <a href="' + escape(source) + '">' + escape(s.source.name) + '</a></p>' : '')
    + (s.ai_summary ? '<p>AI-assisted summary of the linked reporting.</p>' : '')
    + '<p><a href="/articles">All articles</a> · Not investment advice.</p></article>';
  const schema = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', mainEntityOfPage: url, url,
    headline: s.headline, description: summary, publisher: { '@id': SITE + '/#org' },
    ...(hasDate && { datePublished: published }),
    ...(source && { citation: source }),
    ...(image && { image }),
  };
  const author = typeof s.author === 'string' && s.author.trim();
  if (author) schema.author = { '@type': 'Person', name: author };
  return { markup, schema };
}

function unavailable(page, status) {
  const headers = new Headers(page.headers);
  headers.delete('Content-Length');
  headers.delete('ETag');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex');
  const message = status === 503 ? 'This article is temporarily unavailable.' : 'Article not found.';
  const transformed = new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(message + ' · Investedia'); } })
    .on('#sp', { element(e) { e.setInnerContent('<h1>' + message + '</h1><p><a href="/articles">All articles</a></p>', { html: true }); } })
    .transform(page);
  return new Response(transformed.body, { status, headers });
}

async function handleGet(context) {
  const url = new URL(context.request.url);
  const id = url.searchParams.get('id') || '';
  const page = await context.next();
  if (!page.ok || !(page.headers.get('Content-Type') || '').includes('text/html')) return page;
  if (!ID.test(id) || url.searchParams.getAll('id').length !== 1) return unavailable(page, 404);

  const lookup = reader(context, url);
  const [s, pilot] = await Promise.all([
    lookup.find(id), lookup.get('/assets/seo-articles.json'),
  ]);
  if (!s) return unavailable(page, lookup.failed ? 503 : 404);
  if (!isPublicArticle(s, id)) {
    // The browser reader would otherwise attempt to fetch and render the same unlisted object.
    return new Response('Article not found.', { status: 404, headers: {
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex',
    } });
  }
  const eligible = url.hostname === new URL(SITE).hostname && pilot && Object.hasOwn(pilot, id) && !s.noindex;
  const title = clip(s.headline, 110) + ' · Investedia';
  const desc = clip(s.summary || s.why || '', 160) || 'What happened, why it matters, and which markets it moves.';
  const photo = s.image?.file || pickTopicPhoto(s.id, [s.headline, s.summary].join(' '), s.category)?.file;
  const clean = typeof photo === 'string' && /^[a-zA-Z0-9_/-]+\.[a-zA-Z0-9]+$/.test(photo) ? photo.replace(/^\/+/, '') : '';
  const image = !clean ? SITE + '/assets/og-default.png'
    : /^photos\/[^/]+$/.test(clean) ? SITE + '/og/' + clean.slice(7) : SITE + '/assets/globe/' + clean;
  const link = SITE + '/story?id=' + encodeURIComponent(id);
  const { markup, schema } = articleMarkup(s, link, clean ? image : null);
  const country = pilot?.[id];
  const countryLink = eligible && /^[a-z]{2}$/.test(country?.country || '')
    ? '<p><a href="/countries/' + country.country + '">' + escape(country.country_name) + ' economic indicators</a></p>'
    : '';
  const relatedLinks = eligible && Array.isArray(country?.links)
    ? country.links.filter(item => /^\/(?:companies\/|countries\/|projects\/|education\/)[a-z0-9/#-]+$/.test(item.path || ''))
      .slice(0,8).map(item => '<li><a href="' + escape(item.path) + '">' + escape(item.label) + '</a></li>').join('')
    : '';
  const related = countryLink + (relatedLinks ? '<nav aria-label="Related content"><ul>' + relatedLinks + '</ul></nav>' : '');
  const set = v => ({ element(e) { e.setAttribute('content', v); } });
  const result = new HTMLRewriter()
    .on('title', { element(e) { e.setInnerContent(title); } })
    .on('meta[name="description"]', set(desc))
    .on('meta[property="og:title"]', set(title)).on('meta[name="twitter:title"]', set(title))
    .on('meta[property="og:description"]', set(desc)).on('meta[name="twitter:description"]', set(desc))
    .on('meta[property="og:image"]', set(image)).on('meta[name="twitter:image"]', set(image))
    .on('meta[property="og:image:alt"]', set(title))
    .on('meta[property="og:image:width"], meta[property="og:image:height"]', { element(e) { if (clean) e.remove(); } })
    .on('meta[property="og:type"]', set('article'))
    .on('meta[property="og:url"]', set(link))
    .on('link[rel="canonical"]', { element(e) { e.setAttribute('href', link); } })
    .on('meta[name="robots"]', { element(e) { if (eligible) e.remove(); } })
    .on('head', { element(e) {
      if (eligible) e.append('<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g, '\\u003c') + '</script>', { html: true });
    } })
    .on('#sp', { element(e) {
      e.setInnerContent(markup, { html: true });
      if (related) e.after(related, { html: true });
    } })
    .transform(page);
  const headers = new Headers(result.headers);
  headers.delete('Content-Length');
  headers.delete('ETag');
  headers.set('Cache-Control', pilot ? 'public, max-age=300' : 'no-store');
  if (!eligible) headers.set('X-Robots-Tag', 'noindex');
  return new Response(result.body, { status: result.status, headers });
}

export const onRequestGet = withSecurityHeaders(handleGet);
