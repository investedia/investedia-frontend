const SITE = 'https://www.investedia.com';
export const escape = value => String(value ?? '').replace(/[&<>"']/g, ch =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[ch]);

// Cache only fully-read immutable public JSON. Never retain a request, response or pending I/O.
const snapshots = new Map();
export async function assetJson(env, origin, path) {
  const key = new URL(path,origin).href;
  if (snapshots.has(key)) return snapshots.get(key);
  const response = await env.ASSETS.fetch(new Request(new URL(path, origin)));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Public content unavailable');
  const data = await response.json();
  if (snapshots.size >= 32) snapshots.delete(snapshots.keys().next().value);
  snapshots.set(key,data);
  return data;
}

export function publicRecord(record) {
  return record && !['demo','draft','private','restricted','deleted','noindex'].some(key => record[key])
    && (!Object.hasOwn(record, 'status') || record.status === 'published')
    && (!Object.hasOwn(record, 'visibility') || record.visibility === 'public') && record.published !== false;
}

export function renderPage(page, url, {path, title, description, selector, body, after, schema, type, index = true}) {
  const canonical = SITE + path;
  const eligible = index && url.hostname === 'www.investedia.com';
  const set = value => ({element(e) { e.setAttribute('content', value); }});
  const rewriter = new HTMLRewriter()
    .on('title', {element(e) { e.setInnerContent(title); }})
    .on('meta[name="description"]', set(description))
    .on('meta[property="og:title"], meta[name="twitter:title"]', set(title))
    .on('meta[property="og:description"], meta[name="twitter:description"]', set(description))
    .on('meta[property="og:url"]', set(canonical))
    .on('link[rel="canonical"]', {element(e) { e.setAttribute('href', canonical); }})
    .on('meta[name="robots"]', {element(e) { if (eligible) e.remove(); }})
    .on('head', {element(e) {
      e.append('<script type="application/ld+json">' + JSON.stringify({'@context':'https://schema.org',...schema}).replace(/</g,'\\u003c') + '</script>', {html:true});
    }});
  if (type) {
    rewriter.on('meta[property="og:type"]', set(type));
    rewriter.on('#seo-schema', {element(e) { e.remove(); }});
  }
  if (selector && body) rewriter.on(selector, {element(e) {
    e.setInnerContent(body, {html:true});
    if (after) e.after(after,{html:true});
  }});
  const response = rewriter.transform(page);
  const headers = new Headers(response.headers);
  headers.delete('Content-Length');
  headers.delete('ETag');
  headers.set('Cache-Control', 'public, max-age=300');
  if (!eligible) headers.set('X-Robots-Tag','noindex');
  return new Response(response.body,{status:response.status,headers});
}
