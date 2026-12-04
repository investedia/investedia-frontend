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
  if (slugs.length === 0) {
    // Release 2b registry profiles open as company?id=<lei|cik|...>; the page renders them client-side and stays out of the index.
    const id = url.searchParams.get('id') || '';
    if (/^[a-z-]+:[A-Za-z0-9._-]{1,64}$/.test(id)) {
      const page = await context.next();
      const headers = new Headers(page.headers);
      headers.set('X-Robots-Tag', 'noindex');
      return new Response(page.body, {status: page.status, headers});
    }
    return Response.redirect(new URL('/companies', url), 301);
  }
  const [slug] = slugs;
  if (slugs.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return unavailable(404);
  try {
    const key = /^[a-z]/.test(slug) ? slug[0] : '_';
    const manifest = await assetJson(context.env, url, '/assets/seo-companies/' + key + '.json');
    const entry = manifest?.[slug];
    if (/^\/companies\/[a-z0-9-]+$/.test(entry?.redirect || '')) {
      return Response.redirect(new URL(entry.redirect, url),301);
    }
    let company = entry?.record;
    if (!company) {
      // Support the pre-SEO build and unselected expanded records without promoting them.
      const profile = new URL('/companies/' + slug,url);
      const staticPage = await context.env.ASSETS.fetch(new Request(profile,{method:'HEAD'}));
      if (staticPage.ok) return Response.redirect(profile,301);
      if (staticPage.status !== 404) return unavailable(503);
      const bucket = await assetJson(context.env,url,'/data/companies-more/' + key + '.json');
      company = bucket?.[slug];
      if (!publicRecord(company)) return unavailable(404);
      const page = await context.next();
      const headers = new Headers(page.headers);
      headers.set('X-Robots-Tag','noindex');
      return new Response(page.body,{status:page.status,headers});
    }
    if (!publicRecord(company)) return unavailable(404);
    const page = await context.next();
    if (!page.ok || !(page.headers.get('Content-Type') || '').includes('text/html')) return page;
    const path = '/company?c=' + slug;
    const title = company.name + ' company profile · Investedia';
    const description = String(company.description || '').replace(/\s+/g,' ').slice(0,160);
    let body = '<div class="page-head"><h1>' + escape(company.name) + '</h1><p>' + escape(company.description) + '</p></div>';
    body += '<p>' + escape([company.hq,company.sector].filter(Boolean).join(' · ')) + '</p>';
    for (const source of company.sources || []) {
      if (/^https?:\/\//.test(source.url || '')) body += '<p>Source: <a href="' + escape(source.url) + '">' + escape(source.name) + '</a></p>';
    }
    const after = /^\/countries\/[a-z]{2}$/.test(entry.country?.path || '')
      ? '<p><a href="' + entry.country.path + '">' + escape(entry.country.label) + '</a></p>' : '';
    body += '<p><a href="/companies">All companies</a> · Not investment advice.</p>';
    return renderPage(page,url,{path,title,description,selector:'#co',body,after,
      schema:{'@type':'Organization','@id':'https://www.investedia.com' + path + '#company',
        name:company.name,description:company.description,url:'https://www.investedia.com' + path}});
  } catch { return unavailable(503); }
}
