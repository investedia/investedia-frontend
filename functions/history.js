import { withSecurityHeaders } from './_lib/security-headers.js';
import { assetJson, escape, publicRecord, renderPage } from './_lib/seo-page.js';
import { backgroundSection } from './_lib/background.js';

const ARTICLE_ID = /^h[0-9a-f]{10}$/;
const ARTICLE_SHARD = /^articles\/\d{4}-\d+-[0-9a-f]{10}\.json$/;

function unavailable(status) {
  return new Response(status === 404 ? 'Historical article not found.' : 'Historical article temporarily unavailable.', {
    status,
    headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'},
  });
}

function sourceURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function handleGet(context) {
  const url = new URL(context.request.url);
  const ids = url.searchParams.getAll('id');
  if (!ids.length) return context.next();
  const [id] = ids;
  if (ids.length !== 1 || !ARTICLE_ID.test(id)) return unavailable(404);

  try {
    const entries = await assetJson(context.env, url, '/assets/seo-history/' + (parseInt(id.slice(1, 3), 16) >> 2).toString(16).padStart(2, '0') + '.json');
    const entry = entries?.[id];
    if (!entry) return unavailable(404);
    if (!ARTICLE_SHARD.test(entry.file)) return unavailable(503);
    const shard = await assetJson(context.env, url, '/assets/history/' + entry.file);
    const article = shard?.rows?.find(row => row.id === id);
    if (!article) return unavailable(503);
    if (article.published !== true || article.editorial_status !== 'published' || !publicRecord(article)) {
      return unavailable(404);
    }
    const sources = article.sources.filter(source => source.name && sourceURL(source.url));
    if (!sources.length) return unavailable(503);
    const page = await context.next();
    if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) return page;

    const path = '/history?id=' + id;
    const headline = article.headline;
    const description = String(article.summary || article.body[0]).replace(/\s+/g, ' ').trim().slice(0, 160);
    let body = '<article class="det"><p class="k">Event date <time datetime="' + escape(article.date) + '">' +
      escape(article.date) + '</time></p><h2>' + escape(headline) + '</h2>';
    body += article.body.map(paragraph => '<p>' + escape(paragraph) + '</p>').join('');
    if (article.context?.text) body += '<h3>Why it matters</h3><p>' + escape(article.context.text) + '</p>';
    body += backgroundSection(article.background);
    body += '<div class="src"><h3>Sources</h3><ul>' + sources.map(source =>
      '<li><a href="' + escape(source.url) + '">' + escape(source.name) + '</a></li>').join('') + '</ul>';
    body += '<p>' + escape(article.attribution) + '</p>';
    if (article.ai_written) {
      body += '<p>' + escape(article.disclosure || 'Prepared with AI assistance using cited source data.') + '</p>';
    }
    body += '</div></article>';
    body += '<nav class="det" data-history-id="' + id + '" aria-label="Related reading"><h3>Related reading</h3><ul>' +
      entry.links.map(([href, label]) => '<li><a href="' + escape(href) + '">' + escape(label) + '</a></li>').join('') +
      '</ul></nav>';
    const response = renderPage(page, url, {
      path, title: headline + ' · Investedia', description, type: 'article', selector: '#side', body,
      schema: {
        '@type': 'Article', headline, description, inLanguage: 'en',
        mainEntityOfPage: 'https://www.investedia.com' + path,
        publisher: {'@id': 'https://www.investedia.com/#org'},
        citation: sources.map(source => source.url),
        // The archive stores event dates, not the dates these articles were published.
        about: {'@type': 'Event', name: headline, startDate: article.date},
      },
    });
    response.headers.set('Cache-Control', 'no-cache');
    return response;
  } catch {
    return unavailable(503);
  }
}

async function handleHead(context) {
  const request = new Request(context.request, {method: 'GET'});
  const response = await onRequestGet({...context, request, next: () => context.next(request)});
  await response.body?.cancel();
  return new Response(null, {status: response.status, headers: response.headers});
}

export const onRequestGet = withSecurityHeaders(handleGet);

export const onRequestHead = withSecurityHeaders(handleHead);
