import { assetJson, escape, publicRecord, renderPage } from './seo-page.js';

export const COMPANY_ID = /^(?:lei:[A-Z0-9]{20}|q:Q\d+|cik:\d{1,10})$/;

export async function renderRegistry(context, url, id, unavailable) {
  const root = '/assets/companies-intel/';
  const index = await assetJson(context.env, url, root + 'index.json');
  if (index?.schema !== 'investedia.companies-intel-bundle/v1' || !index.buckets) return unavailable(404);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(id)));
  const key = (bytes[0] >> 1).toString(16).padStart(2, '0');
  const file = index.buckets[key];
  if (!file) return unavailable(404);
  if (!/^b\/[0-7][0-9a-f]-[0-9a-f]{10}\.json$/.test(file)) return unavailable(503);
  const bucket = await assetJson(context.env, url, root + file);
  if (!bucket) return unavailable(503);
  const company = bucket[id];
  if (company?.published !== true || company.id !== id || !publicRecord(company)
      || !index.batches.some(batch => batch.id === company.batch)) return unavailable(404);
  const inventory = await assetJson(context.env, url, '/assets/seo-registry.json');
  const entry = inventory?.[id];
  const path = '/company?id=' + encodeURIComponent(id);
  const name = company.name || company.legal_name;
  if (!name) return unavailable(404);
  const [authority, identifier] = id.split(':');
  const sources = {
    lei: ['GLEIF', 'https://search.gleif.org/#/record/'],
    q: ['Wikidata', 'https://www.wikidata.org/wiki/'],
    cik: ['SEC EDGAR', 'https://www.sec.gov/edgar/browse/?CIK='],
  };
  const [sourceName, sourceRoot] = sources[authority];
  const citation = sourceRoot + identifier;
  const details = [company.legal_name, company.country, typeof company.industry === 'string' ? company.industry : ''].filter(Boolean);
  const facts = [...new Set(details)].join(' · ');
  const description = String(company.description?.text || [name, company.country, sourceName + ' identifier ' + identifier].filter(Boolean).join(' · ')).slice(0, 160);
  const page = await context.next();
  if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) return page;
  const body = '<div class="page-head"><h1>' + escape(name) + '</h1><p>' + escape(facts) + '</p></div>' +
    (company.description?.text ? '<p>' + escape(company.description.text) + '</p>' : '') +
    '<p>Corporate identifier: <a href="' + citation + '">' + escape(sourceName + ' ' + identifier) + '</a></p>' +
    '<p><a href="/companies">All companies</a> · Not investment advice.</p>';
  const related = [entry?.country, ...(entry?.history || [])].filter(Boolean);
  const after = related.length ? '<section class="sec"><h2>Related reading</h2><ul>' + related.map(([href, label]) =>
    '<li><a href="' + escape(href) + '">' + escape(label) + '</a></li>').join('') + '</ul></section>' : '';
  return renderPage(page, url, {path: entry?.canonical || path, title: name + ' company profile · Investedia',
    description, selector: '#co', body, after, index: Boolean(entry),
    schema: {'@type': 'Organization', name, legalName: company.legal_name || undefined,
      description, identifier, sameAs: [citation], url: 'https://www.investedia.com' + (entry?.canonical || path)}});
}
