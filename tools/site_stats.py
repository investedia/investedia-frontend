"""Homepage numbers: the site's one article count and one company count (definitions in COUNTS.md), the news sources
behind the articles, and the projects on the globe. Written to assets/globe/site-stats.json (and the docs mirror) on every site build."""
import json, pathlib
ROOT = pathlib.Path(__file__).resolve().parents[1]

def write():
    arts, sources = 0, set()
    for f in (ROOT / 'assets/globe/library').glob('*.json'):
        try: d = json.loads(f.read_text(encoding='utf-8'))
        except Exception: continue
        if d.get('demo'): continue
        arts += 1
        name = (d.get('source') or {}).get('name')
        if name: sources.add(name.strip().lower())
    # owner 27 Nov 2026: count the whole news library (library-index/meta.json, published by the backend, ~100K articles back to 2016),
    # not only the recent article files above; keep the larger of the two
    try:
        meta = json.loads((ROOT / 'assets/globe/library-index/meta.json').read_text(encoding='utf-8'))
        if int(meta.get('total') or 0) > arts: arts = int(meta['total'])
        if int(meta.get('sources') or 0) > len(sources): sources = set(range(int(meta['sources'])))
    except Exception: pass
    # News and historical parts, kept for information only; neither is shown as "articles" and they are never summed for it.
    news = arts; hist = 0
    try:
        hi = json.loads((ROOT / 'assets/history/index.json').read_text(encoding='utf-8'))
        hist = sum(b.get('articles', 0) for b in hi.get('batches', []))
    except Exception: pass
    # The one article count (COUNTS.md, 17 Dec 2026): unique published articles, exact duplicates excluded, exactly as the
    # Globe archive build publishes it (tools/globe-news/build_globe_archive.py -> assets/globe/archive/meta.json "articles").
    arts = None
    try:
        n = json.loads((ROOT / 'assets/globe/archive/meta.json').read_text(encoding='utf-8')).get('articles')
        if isinstance(n, int) and n > 0: arts = n
    except Exception: pass
    try: projects = len(json.loads((ROOT / 'assets/globe/projects.json').read_text())['projects'])
    except Exception: projects = None
    # The one company count (COUNTS.md): distinct company profiles listed in the companies sitemap (directory profiles that
    # can be indexed plus registry profiles with their own page), computed by the same code that writes the sitemap.
    companies, parts = None, None
    try:
        import sys
        sys.path.insert(0, str(ROOT))
        from tools import seo
        routes = seo.company_profile_routes(ROOT)
        companies = len(routes)
        parts = {'directory': sum(r.startswith('/companies/') for r in routes), 'registry': sum(not r.startswith('/companies/') for r in routes)}
    except Exception as e:
        print('site_stats: company count unavailable:', e)
    out = json.dumps({'articles': arts, 'news': news, 'historical': hist, 'sources': len(sources), 'projects': projects, 'companies': companies,
                      'company_profiles': parts}, separators=(',', ':'))
    # The /companies page carries the same count in its HTML (first paint, no wait for this file); tools/seo.py does the same at deploy.
    if companies is not None:
        try:
            for site in (ROOT, ROOT / 'docs'):
                if (site / 'companies.html').is_file(): seo.stamp_company_count(site, companies, parts['registry'])
        except Exception as e:
            print('site_stats: company count not written into companies.html:', e)
    for d in ('assets/globe', 'docs/assets/globe'):
        p = ROOT / d / 'site-stats.json'
        if p.parent.is_dir() and (not p.exists() or p.read_text() != out): p.write_text(out)
    return out

if __name__ == '__main__': print(write())
