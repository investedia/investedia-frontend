import { withSecurityHeaders } from './_lib/security-headers.js';
import { assetJson, renderPage } from './_lib/seo-page.js';

// Keep the interactive lesson URL while declaring the full public reading page canonical.
async function handleGet(context) {
  const url = new URL(context.request.url);
  const page = await context.next();
  if (!page.ok) return page;
  try {
    const manifest = await assetJson(context.env,url,'/assets/seo-education.json');
    const modules = url.searchParams.getAll('module');
    const courses = url.searchParams.getAll('c');
    const indices = url.searchParams.getAll('l');
    let entry;
    if (modules.length === 1 && courses.length === 0) entry = manifest?.modules?.[modules[0]];
    if (modules.length === 0 && courses.length === 1 && indices.length <= 1) {
      entry = manifest?.legacy?.[courses[0] + ':' + (indices[0] || '0')];
    }
    if (!entry || !/^\/education\/lessons\/[a-z0-9-]+$/.test(entry.path)) return page;
    return renderPage(page,url,{...entry,title:entry.title + ' · Investedia',
      schema:{'@type':'LearningResource',name:entry.title,url:'https://www.investedia.com' + entry.path}});
  } catch {
    const headers = new Headers(page.headers);
    headers.set('X-Robots-Tag','noindex');
    headers.set('Cache-Control','no-store');
    return new Response(page.body,{status:page.status,headers});
  }
}

export const onRequestGet = withSecurityHeaders(handleGet);
