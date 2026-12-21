# Site counts: one definition each

Private note (root `*.md` files are not deployed). Every page that shows an article or company total uses these numbers and
nothing else. Agreed 17 Dec 2026.

## Articles

**Unique published articles**: distinct article ids across the news library (`assets/globe/library-index/all-*.json`)
and the published history library (`assets/history/library/all-*.json`), minus exact duplicates (same source, headline,
day and place; `assets/globe/archive/duplicates.json` maps each left-out id to the one kept).

- Computed by: `tools/globe-news/build_globe_archive.py`, written to `assets/globe/archive/meta.json` as `"articles"`
  (with a `"counts"` breakdown: `library_rows`, `unique_ids`, `duplicates`, `without_place`). `"total"` stays the number of
  rows on the Globe; today both are equal because every article has a place.
- Published as: `assets/globe/site-stats.json` `"articles"` (`tools/site_stats.py`, run by `build.py`).
- Live: the Cloudflare Function `functions/assets/globe/site-stats.js` reads the same archive `"articles"`. The live library
  total only updates `"news"` and `"sources"`; it is never added to the article count.
- Homepage: reads `site-stats.json` only; the live news service's own totals are ignored for articles and companies.
- Not the same number: the Articles page list total (`assets/js/articles-lib.js`) counts list rows for paging, including
  the duplicate rows and live articles not yet in the archive.

## Companies

**Distinct indexable company profiles**: the company profiles the companies sitemap lists, each once:
directory profiles that can be indexed (`/companies/<slug>`, from `data/companies.json`, with description, sources and a
listing; canonical duplicates excluded) plus company registry profiles that have their own page (`/company?id=...`). The
registry's browse pages (`/companies/registry-N`) are not profiles and are not counted.

- Computed by: `tools/seo.py` `company_profile_routes()`, the same code that writes the sitemap, run read-only.
- Published as: `assets/globe/site-stats.json` `"companies"` and `"company_profiles"` (`directory`, `registry`). At deploy,
  `tools/seo.py` writes the count of the sitemap it just generated into the collected site's `site-stats.json`.
- Also written into the `/companies` page itself (`<div id="co" data-view="list" data-companies="N" data-registry="M">` in
  `companies.html` and `companies/index.html`) by `tools/site_stats.py` at build and `tools/seo.py` at deploy, so the page
  shows its count on first paint; `site-stats.json` only corrects the number in place if it differs.
- Used by: homepage, `/companies` ("N companies so far" and the registry button's count), the Function (passes it through).

Numbers on 17 Dec 2026: 18,222 = 576 directory + 17,646 registry. The sitemap's 18,258 company URLs add
the 36 registry browse pages. The registry file lists 17,794 rows: 148 of them are the same company as a directory profile
and point there. `data/companies.json` has 884 entries; 308 have no indexable page yet (no description or sources, or a
duplicate listing). The former homepage figure, 10,269, was the Wikidata list used to tag news (`assets/globe/companies-wd.json`),
not pages.

Tests: `tests/test_site_counts.py`, `tests/article-index-r2-reader.test.mjs`, `tests/companies-count-lede.browser.mjs`.
