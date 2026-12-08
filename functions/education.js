import { withSecurityHeaders } from './_lib/security-headers.js';
import { assetJson, renderPage } from './_lib/seo-page.js';

// Term detail links keep their existing interface and consolidate onto the full glossary group.
async function handleGet(context) {
  const url = new URL(context.request.url);
  const page = await context.next();
  const requested = url.searchParams.getAll('term');
  if (requested.length !== 1 || !page.ok) return page;
  try {
    const manifest = await assetJson(context.env,url,'/assets/seo-education.json');
    const term = manifest?.terms?.[requested[0]];
    if (!term || !/^\/education\/glossary\/[a-z0-9]#[a-z0-9-]+$/.test(term.path)) {
      const headers = new Headers(page.headers);
      headers.set('X-Robots-Tag','noindex');
      return new Response(page.body,{status:page.status,headers});
    }
    return renderPage(page,url,{path:term.path.split('#')[0],title:term.label + ' · Investedia glossary',
      description:term.description.slice(0,160),schema:{'@type':'DefinedTerm',name:term.label,
        description:term.description,url:'https://www.investedia.com' + term.path}});
  } catch {
    const headers = new Headers(page.headers);
    headers.set('X-Robots-Tag','noindex');
    headers.set('Cache-Control','no-store');
    return new Response(page.body,{status:page.status,headers});
  }
}

export const onRequestGet = withSecurityHeaders(handleGet);
