"""Deterministic, dependency-free search export. Never reads private drafts or price files."""
import base64, collections, hashlib, json, pathlib, re, subprocess, unicodedata
from functools import lru_cache
from urllib.parse import quote, urlsplit

if __package__:
    from .. import dataset_build
else:
    import sys
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
    from tools import dataset_build
ROOT = pathlib.Path(__file__).resolve().parents[2]
SCHEMA = 1
URL_TEMPLATES = ['story?id={k}', 'history?id={k}', 'https://www.wikidata.org/wiki/{k}', 'assets/globe/app?mode=projects&project={k}', 'companies/{k}', 'asset.html?s={k}']

def normalize(s):
    return normalize_text(str(s))

@lru_cache(maxsize=16384)
def normalize_text(s):
    s = ''.join(c for c in unicodedata.normalize('NFKD', s.lower()) if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[^\W_]+', s, re.UNICODE))

def tokens(s):
    return set(normalize(s).split())

def read(path, default=None):
    p = ROOT / path
    return json.loads(p.read_text(encoding='utf-8-sig')) if p.exists() else default

def safe_url(url):
    u = urlsplit(url)
    return not u.username and not u.password and ((not u.scheme and not u.netloc and not url.startswith(('/', '.'))) or u.scheme == 'https')

def collect():
    rows = {}
    def add(id, category, title, url, text='', aliases=(), date='', topic=''):
        if not title or not url or not safe_url(url): raise ValueError(f'Invalid search record: {id}')
        rows[id] = {'id': id, 'category': category, 'title': title, 'url': url, 'summary': str(text)[:180], 'date': date or '', 'topic': topic, '_text': str(text)[:600], '_aliases': [str(a) for a in aliases if a]}
    companies = read('data/companies.json', {}).get('companies', [])
    aliases = collections.defaultdict(set)
    for c in companies:
        names = [c['name'], c.get('legal_name', '')]
        syms = [l['s'] for l in c.get('listings', [])]
        for sym in syms:
            # Exact exchange-qualified listing only; do not strip suffixes or conflate ticker collisions.
            aliases[normalize(sym)].add(normalize(c['name']))
        add('company:' + c['slug'], 'companies', c['name'], 'companies/' + c['slug'],
            ' · '.join(filter(None, [c.get('sector'), c.get('country'), c.get('hq')])), names + syms)
    known_qids = {s.get('url','').rstrip('/').split('/')[-1] for c in companies for s in c.get('sources', [])}
    known_names = {normalize(v) for c in companies for v in [c.get('name',''), c.get('legal_name','')] if v}
    for c in read('assets/globe/companies-wd.json', {}).get('companies', []):
        if not re.fullmatch(r'Q[0-9]+', c.get('q','')) or not c.get('n') or c['q'] in known_qids or normalize(c['n']) in known_names: continue
        add('wd-company:'+c['q'], 'companies', c['n'], 'https://www.wikidata.org/wiki/'+c['q'],
            ' · '.join(filter(None, [c.get('s'), c.get('city'), c.get('c'), 'Public Globe company · Wikidata CC0'])))
    for a in read('assets/globe/markets.json', {}).get('assets', []):
        category = a.get('t', '')
        if category == 'stocks':
            if a.get('g') == 'Index': category = 'idx'
            elif a.get('g') == 'Country ETF': category = 'funds'
            else: continue
        if category not in {'crypto','idx','cmd','fx','funds'}: continue
        add('asset:' + a['s'], category, a['n'], 'asset.html?s=' + quote(a['s']), a.get('g', ''), [a['s']])
    countries = read('assets/globe/iso.json', {})
    iso_names = {iso.upper(): country for country, iso in countries.items()}
    for mic, e in read('data/exchanges.json', {}).items():
        country = iso_names.get(e.get('country','').upper(), '')
        if not country or not e.get('name'): continue
        add('exchange:'+mic, 'exchanges', e.get('short') or e['name'],
            'assets/globe/app?country='+quote(country),
            ' · '.join(filter(None,[e.get('name'), e.get('city'), country])), [mic,e['name']])
    for country, iso in countries.items():
        add('country:' + iso, 'countries', country, 'assets/globe/app?country=' + quote(country), aliases=[iso, country.removesuffix(' of America')])
    for name, lat, lon, *_ in read('assets/globe/earth/cities.json', []):
        add(f'city:{name}:{lat}:{lon}', 'cities', name, 'news?q=' + quote(name) + '#all', 'City')
    meta = read('assets/globe/library-index/meta.json', {})
    for part in range(1, meta.get('all_parts', 0) + 1):
        for r in read(f'assets/globe/library-index/all-{part}.json', []):
            add('article:' + r['id'], 'articles', r['h'], 'story?id=' + quote(r['id']),
                ' · '.join(filter(None, [r.get('s'), r.get('n')])), date=r.get('t', ''), topic=r.get('c', ''))
    # Recent feeds supplement the stored archive; source publication dates stay unchanged.
    for f in ['news-archive.json', 'news-live.json']:
        for r in read('assets/globe/' + f, {}).get('stories', []):
            add('article:' + r['id'], 'articles', r['headline'], 'story?id=' + quote(r['id']),
                ' '.join(filter(None, [r.get('summary'), r.get('location', {}).get('country')])),
                [e.get('name', '') for e in r.get('entities', [])] + [e.get('ticker', '') for e in r.get('impacts', [])], r.get('published_at', ''), r.get('category', ''))
    extracted = json.loads(subprocess.check_output(['node', str(ROOT/'tools/search/extract-catalogues.cjs'), str(ROOT)], text=True, encoding='utf-8'))
    for p in extracted['projects'] + extracted['datacenters']:
        if not p.get('verified'): continue
        add('project:' + p['id'], 'projects', p['name'], 'assets/globe/app?mode=projects&project=' + quote(p['name']),  # owner 3 Dec 2026: projects open in the Globe app
            ' · '.join(filter(None, [p.get('country'), p.get('location'), p.get('sector'), p.get('type'), p.get('stage')])),
            [e.get('ticker', '') for e in p.get('invest', {}).get('exposures', [])])
    for p in read('assets/globe/projects.json', {}).get('projects', []):
        if p.get('validation_status') != 'verified' or not re.fullmatch(r'Q[0-9]+', p.get('k','')): continue
        if not any(s.get('licence') == 'CC0 1.0' for s in p.get('src', [])): continue
        kind = p.get('t', '')
        add('wd-project:'+p['k'], 'projects', p['n'], 'assets/globe/app?mode=projects&project='+p['k'],
            ' · '.join(filter(None, [p.get('c'), kind, 'Published project · no verified investment exposure'])),
            p.get('aliases', []), topic=kind)
    learn = extracted['learn']
    for c in learn['courses']:
        available = [(i, l) for i, l in enumerate(c['lessons']) if l.get('body')]
        if not available: continue
        add('course:' + c['id'], 'courses', c['t'], 'lesson?c=' + quote(c['id']), c['d'])
        for i, l in available:
            add(f'lesson:{c["id"]}:{i}', 'lessons', l['t'], f'lesson?c={quote(c["id"])}&l={i}', ' '.join(l['body']))
    for t, d in learn['glossary']:
        add('glossary:' + normalize(t), 'glossary', t, 'education#glossary', d)
    for i, t in enumerate(learn.get('tutorials', [])):
        add(f'resource:{i}', 'resources', t[0], 'education#tutorials', t[3])
        rows[f'resource:{i}']['catalogue'] = 'Investedia Education'
    # Explicit public catalogue only. Never read arbitrary branches or draft paths.
    for r in read('data/search-resources.json', []):
        if r.get('published') is True and r.get('status', 'published') == 'published' and r['category'] in {'events', 'resources', 'courses', 'lessons', 'glossary'}:
            add(r['id'], r['category'], r['title'], r['url'], r.get('summary', ''), r.get('aliases', []), r.get('date', ''), r.get('topic', ''))
            rows[r['id']].update({k:r[k] for k in ['catalogue','anchor','source'] if k in r})
    # Release 2b: published company profiles (assets/companies-intel, ledger-published batches only); names already
    # covered by the curated company pages above are skipped, so each company appears once.
    cidx = read('assets/companies-intel/index.json', {}) or {}
    for f in (cidx.get('directory') or {}).get('files', []):
        for cid, _slug, name, country, _cn, _sec, ind, *_ in (read('assets/companies-intel/' + f, {}) or {}).get('rows', []):
            if not name or normalize(name) in known_names or cid.split(':', 1)[-1] in known_qids: continue
            known_names.add(normalize(name))
            add('intel:' + cid, 'companies', name, 'company.html?id=' + quote(cid, safe=''), ' · '.join(filter(None, [ind, country])), [country] if country else [])
    # Release 2 (owner, 3 Dec 2026): historical articles from the PUBLIC history bundle only (assets/history, built by
    # tools/bundle_history.py from ledger-published batches). Rows not marked published are skipped.
    hidx = read('assets/history/index.json', {}) or {}
    for sh in hidx.get('search', []):
        for r in (read('assets/history/' + sh['file'], {}) or {}).get('rows', []):
            if r.get('published') is not True: continue
            # owner 4 Dec 2026: one article collection in Search; historical articles are listed under Articles with their
            # original date and source attribution (the id prefix keeps the backend distinction)
            add('history:' + r['id'], 'articles', r['title'], 'history?id=' + quote(r['id']), r.get('summary', ''),
                list(r.get('company_names') or []) + list(r.get('countries') or []) + ([r['place']] if r.get('place') else []),
                r.get('date', ''), r.get('category', ''))
            rows['history:' + r['id']].update({'source': r.get('attribution', '')})
    return sorted(rows.values(), key=lambda r: r['id']), {k: list(v)[0] for k, v in sorted(aliases.items()) if len(v) == 1 and k != next(iter(v))}

def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()

def search_inputs():
    paths = [
        'tools/search/build_index.py', 'tools/search/extract-catalogues.cjs',
        'data/companies.json', 'data/exchanges.json', 'data/search-resources.json',
        'assets/js/learn.js', 'assets/js/projects-data.js',
        'assets/globe/companies-wd.json', 'assets/globe/markets.json',
        'assets/globe/iso.json', 'assets/globe/earth/cities.json',
        'assets/globe/news-archive.json', 'assets/globe/news-live.json',
        'assets/globe/projects.json', 'assets/globe/projects-invest.json',
        'assets/globe/projects-datacenters.json', 'assets/globe/library-index/meta.json',
        'assets/companies-intel/index.json', 'assets/history/index.json',
    ]
    catalogue = read('assets/globe/library-index/meta.json', {})
    paths.extend(f'assets/globe/library-index/all-{part}.json'
                 for part in range(1, catalogue.get('all_parts', 0) + 1))
    companies = read('assets/companies-intel/index.json', {}) or {}
    paths.extend('assets/companies-intel/' + name
                 for name in (companies.get('directory') or {}).get('files', []))
    history = read('assets/history/index.json', {}) or {}
    paths.extend('assets/history/' + shard['file'] for shard in history.get('search', []))
    return [ROOT / path for path in paths]


def build(output=None, *, incremental=False):
    if not incremental or output is not None:
        return build_rows(*collect(), output=output)
    out = ROOT / 'assets/search'
    dataset_build.run(ROOT, 'search', search_inputs, lambda: out.glob('*.json'),
                      lambda: build_rows(*collect(), output=out),
                      runtime=subprocess.check_output(['node', '--version'], text=True).strip())
    return json.loads((out / 'manifest.json').read_bytes())

def build_rows(docs, aliases, output=None):
    out = pathlib.Path(output) if output else ROOT/'assets/search'
    document_shard_size = 80  # Codex #386: fewer Search files within the 19,000-file site budget
    postings = collections.defaultdict(dict)
    for i, r in enumerate(docs):
        for field, weight in [(' '.join(r['_aliases']), 10), (r['title'], 8), (r['_text'] + ' ' + r['topic'], 2)]:
            for t in tokens(field):
                postings[t].setdefault(i, weight)
    category_keys = sorted({r['category'] for r in docs})
    topic_keys = sorted({r['topic'] for r in docs})
    categories = {key: i for i, key in enumerate(category_keys)}
    topics = {key: i for i, key in enumerate(topic_keys)}
    shards = collections.defaultdict(dict)
    def doc_tuple(r):
        # tuple-v2: URL replaced by a template index when it is derivable from the id; trailing empty fields dropped.
        key = r['id'].split(':', 1)[1] if ':' in r['id'] else None
        url = r['url']
        for n, tpl in enumerate(URL_TEMPLATES):
            if key is not None and url == tpl.replace('{k}', key): url = n; break
        row = [r['id'],r['title'],url,r['summary'],r['date'],categories[r['category']],topics[r['topic']],r.get('status',''),r.get('catalogue',''),r.get('anchor',''),r.get('source','')]
        while row and row[-1] == '': row.pop()
        return row
    terms = {}
    for t, hits in postings.items():
        bucket = hashlib.sha256(t.encode()).hexdigest()[:2]
        terms[t] = [bucket, len(hits)]
        packed = bytearray(); previous = 0
        # Document IDs are inserted in ascending order in the loop above.
        for doc_id, weight in hits.items():
            value = (doc_id - previous) * 16 + weight; previous = doc_id
            while value >= 128:
                packed.append((value & 127) | 128); value >>= 7
            packed.append(value)
        shards[bucket][t] = base64.b64encode(packed).decode('ascii')
    files = {f'p-{k}.json': encode(v) for k, v in shards.items()}
    for start in range(0, len(docs), document_shard_size):
        files[f'd-{start//document_shard_size}.json'] = encode([doc_tuple(r) for r in docs[start:start+document_shard_size]])
    descriptors = {}
    for name, data in files.items():
        digest = hashlib.sha256(data).hexdigest()[:16]
        descriptors[name] = name.replace('.json', f'-{digest}.json')
    exact_entities = collections.defaultdict(list)
    for i, r in enumerate(docs):
        if r['category'] in {'companies','countries','cities','crypto','idx','cmd','fx','funds','glossary','exchanges'}:
            for name in set([r['title']] + r['_aliases']):
                normalized = normalize(name)
                if normalized:
                    exact_entities[normalized].append(i)
    manifest = {'documentFormat': 'tuple-v2', 'urlTemplates': URL_TEMPLATES, 'postingFormat': 'delta-varint-v1', 'entities': dict(exact_entities), 'categoryKeys': category_keys, 'topicKeys': topic_keys, 'schema': SCHEMA, 'count': len(docs), 'categories': dict(collections.Counter(r['category'] for r in docs)),
                'aliases': aliases, 'terms': terms, 'files': descriptors, 'documentShardSize': document_shard_size, 'facets': [[categories[r['category']], int(r['date'][:10].replace('-', '')) if r['date'] else 0, topics[r['topic']]] for r in docs],
                'missingSources': ['Historical event catalogue: use reviewed published data/search-resources.json', 'Additional courses/glossary from open PRs remain outside main index']}
    manifest['version'] = hashlib.sha256(encode(manifest)).hexdigest()[:16]
    out.mkdir(parents=True, exist_ok=True)
    staging = dataset_build.staging_directory(ROOT) if out == ROOT / 'assets/search' else None
    for name, data in files.items():
        dataset_build.write_if_changed(out / descriptors[name], data, staging=staging)
    # Small public entity catalogue for immediate suggestions; no article bodies or private data.
    suggestions = [[r['id'],r['title'],r['url'],r['category'],r['summary'],r['_aliases'],r['topic']]
                   for r in docs if r['category'] not in {'articles','events'}]
    for name, subset in [
        ('suggestions.json', suggestions),
        ('suggestions-hot.json', [r for r in suggestions if r[3] not in {'cities','projects'} and not r[0].startswith('wd-company:')]),
        ('suggestions-projects.json', [r for r in suggestions if r[3]=='projects']),
    ]:
        dataset_build.write_if_changed(out / name, encode({'version': manifest['version'], 'rows': subset}),
                                       staging=staging)
    dataset_build.write_if_changed(out / 'manifest.json', encode(manifest), staging=staging)
    current_shards = set(descriptors.values())
    # Remove stale generated search shards only after the new manifest and shards exist.
    for p in out.glob('*.json'):
        if p.name not in {'manifest.json','suggestions.json','suggestions-hot.json','suggestions-projects.json'} and p.name not in current_shards: p.unlink()
    return manifest
if __name__ == '__main__':
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument('--output')
    p.add_argument('--incremental', action='store_true')
    a = p.parse_args()
    m = build(a.output, incremental=a.incremental)
    print(json.dumps({k:m[k] for k in ['version', 'count', 'categories', 'missingSources']}))
