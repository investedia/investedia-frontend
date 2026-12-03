import { assetJson, escape, publicRecord, renderPage } from './_lib/seo-page.js';

function unavailable(status) {
  return new Response(status === 404 ? 'Company not found.' : 'Company profile temporarily unavailable.', {
    status,
    headers: {'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'},
  });
}

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const slugs = url.searchParams.getAll('c');
  if (slugs.length === 0) return Response.redirect(new URL('/companies', url), 301);
  const [slug] = slugs;
  if (slugs.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return unavailable(404);
  try {
    const profile = new URL('/companies/' + slug, url);
    const response = await context.env.ASSETS.fetch(new Request(profile, {method:'HEAD'}));
    if (response.ok) return Response.redirect(profile, 301);
    if (response.status !== 404) return unavailable(503);
    const key = /^[a-z]/.test(slug) ? slug[0] : '_';
    const [manifest, bucket] = await Promise.all([
      assetJson(context.env, url, '/assets/seo-companies/' + key + '.json'),
      assetJson(context.env, url, '/data/companies-more/' + key + '.json'),
    ]);
    const company = bucket?.[slug];
    if (!company || !publicRecord(company)) return unavailable(404);
    const page = await context.next();
    // Existing expanded profiles remain available to readers even when they fail SEO eligibility.
    if (!manifest || !Object.hasOwn(manifest, slug)) {
      const headers = new Headers(page.headers);
      headers.set('X-Robots-Tag','noindex');
      return new Response(page.body,{status:page.status,headers});
    }
    const path = '/company?c=' + slug;
    const title = company.name + ' company profile · Investedia';
    const description = String(company.description || '').replace(/\s+/g,' ').slice(0,160);
    const entry = manifest[slug];
    let body = '<div class="page-head"><h1>' + escape(company.name) + '</h1><p>' + escape(company.description) + '</p></div>';
    body += '<p>' + escape([company.hq,company.sector].filter(Boolean).join(' · ')) + '</p>';
    for (const source of company.sources || []) {
      if (/^https?:\/\//.test(source.url || '')) body += '<p>Source: <a href="' + escape(source.url) + '">' + escape(source.name) + '</a></p>';
    }
    if (/^\/countries\/[a-z]{2}$/.test(entry.country?.path || '')) {
      body += '<p><a href="' + entry.country.path + '">' + escape(entry.country.label) + '</a></p>';
    }
    body += '<p><a href="/companies">All companies</a> · Not investment advice.</p>';
    return renderPage(page,url,{path,title,description,selector:'#co',body,
      schema:{'@type':'Organization','@id':'https://www.investedia.com' + path + '#company',
        name:company.name,description:company.description,url:'https://www.investedia.com' + path}});
  } catch { return unavailable(503); }
}
