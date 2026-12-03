"""Deterministic, dependency-free search export. Never reads private drafts or price files."""
import base64, collections, hashlib, json, pathlib, re, subprocess, unicodedata
from urllib.parse import quote, urlsplit
ROOT = pathlib.Path(__file__).resolve().parents[2]
SCHEMA = 1

def normalize(s):
    s = ''.join(c for c in unicodedata.normalize('NFKD', str(s).lower()) if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[^\W_]+', s, re.UNICODE))

def tokens(s):
    return set(normalize(s).split())

def read(path, default=None):
    p = ROOT / path
    return json.loads(p.read_text(encoding='utf-8-sig')) if p.exists() else default

def safe_url(url):
    u = urlsplit(url)
    return not u.username and not u.password and ((not u.scheme and not u.netloc and not url.startswith(('/', '.'))) or u.scheme == 'https')

def collect(catalogue=None, include_drafts=False):
    rows = {}
    def add(id, category, title, url, text='', aliases=(), date='', topic=''):
        if not title or not url or not safe_url(url): raise ValueError(f'Invalid search record: {id}')
        rows[id] = {'id': id, 'category': category, 'title': title, 'url': url, 'summary': str(text)[:180], 'date': date or '', 'topic': topic, '_text': str(text)[:600], '_aliases': [str(a) for a in aliases if a]}
    companies = read('data/companies.json', {}).get('companies', [])
    aliases = collections.defaultdict(set)
    for c in companies:
        names = [c['name'], c.get('legal_name', '')]
        syms = [l['s'] for l in c.get('listings', [])]
        names.extend(n for key in ('aliases', 'alternative_names', 'local_names') for n in (c.get(key) or []) if isinstance(n, str))
        # Search identifiers for the Euronext Amsterdam ordinary share, distinct from NASDAQ.
        # https://live.euronext.com/en/product/equities/NL0010273215-XAMS
        if c['slug'] == 'asml' and 'ASML' in syms:
            syms.extend(['ASML.AS', 'XAMS:ASML', 'NL0010273215'])
        for sym in syms:
            # Exact exchange-qualified listing only; do not strip suffixes or conflate ticker collisions.
            aliases[normalize(sym)].add(normalize(c['name']))
        add('company:' + c['slug'], 'companies', c['name'], 'companies/' + c['slug'],
            ' · '.join(filter(None, [c.get('sector'), c.get('country'), c.get('hq')])), names + syms)
        logo = c.get('logo') or ''
        if re.fullmatch(r'assets/logos/[A-Za-z0-9_./-]+', logo) and '..' not in logo:
            rows['company:' + c['slug']]['icon'] = logo
    for a in read('assets/globe/markets.json', {}).get('assets', []):
        category = a.get('t', '')
        if category == 'stocks':
            if a.get('g') == 'Index': category = 'idx'
            elif a.get('g') == 'Country ETF': category = 'funds'
            else: continue
        if category not in {'crypto','idx','cmd','fx','funds'}: continue
        add('asset:' + a['s'], category, a['n'], 'asset.html?s=' + quote(a['s']), a.get('g', ''), [a['s']])
    countries = {v: k for k, v in read('assets/globe/iso.json', {}).items()}
    for mic, exchange in read('data/exchanges.json', {}).items():
        sources = exchange.get('sources', [])
        if not re.fullmatch('[A-Z0-9]{4}', mic) or not any('iso20022.org/sites/default/files/ISO10383_MIC/' in source for source in sources):
            continue
        country = countries.get(exchange.get('country'))
        if country:
            add('exchange:' + mic, 'exchanges', exchange['name'],
                'assets/globe/news.html?mode=markets&country=' + quote(country) + '&exchange=' + mic,
                ' · '.join(filter(None, [mic, exchange.get('city'), country])), [mic, exchange.get('short')])
    for country, iso in read('assets/globe/iso.json', {}).items():
        add('country:' + iso, 'countries', country, 'assets/globe/news.html?country=' + quote(country), aliases=[iso, country.removesuffix(' of America')])
        if re.fullmatch('[a-zA-Z]{2}', iso): rows['country:' + iso]['icon'] = 'assets/globe/flags/' + iso.lower() + '.svg'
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
        add('project:' + p['id'], 'projects', p['name'], p['sources'][0]['url'],
            ' · '.join(filter(None, [p.get('country'), p.get('location'), p.get('sector'), p.get('type'), p.get('stage')])),
            [e.get('ticker', '') for e in p.get('invest', {}).get('exposures', [])])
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
    for e in read('assets/research/events.json', {}).get('events', []):
        add('event:' + e['id'], 'events', e['title'], 'research#event/' + quote(e['id']), e.get('desc', ''), e.get('geo', []) + e.get('terms', []), e['date'], e.get('type', ''))
    # Optional reviewed catalogue contract for other branches / future sources. No draft discovery.
    for r in read('data/search-resources.json', []) + (json.loads(pathlib.Path(catalogue).read_text(encoding='utf-8')) if catalogue else []):
        if (r.get('published') is True or (include_drafts and r.get('status') == 'draft')) and r['category'] in {'events', 'resources', 'courses', 'lessons', 'glossary'}:
            add(r['id'], r['category'], r['title'], r['url'], r.get('summary', ''), r.get('aliases', []), r.get('date', ''), r.get('topic', ''))
            rows[r['id']].update({k:r[k] for k in ['status','catalogue','anchor','source'] if k in r})
    return sorted(rows.values(), key=lambda r: r['id']), {k: list(v)[0] for k, v in sorted(aliases.items()) if len(v) == 1 and k != next(iter(v))}

def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()

def build(output=None, catalogue=None, include_drafts=False):
    out = pathlib.Path(output) if output else ROOT/'assets/search'
    if include_drafts and (not output or out.resolve().is_relative_to((ROOT/'assets').resolve()) or out.resolve().is_relative_to((ROOT/'docs').resolve())):
        raise ValueError('Draft indices require a private output directory outside public assets/docs')
    docs, aliases = collect(catalogue, include_drafts)
    postings = collections.defaultdict(dict)
    for i, r in enumerate(docs):
        for field, weight in [(r['title'], 8), (' '.join(r['_aliases']), 10), (r['_text'] + ' ' + r['topic'], 2)]:
            for t in tokens(field):
                postings[t][i] = max(weight, postings[t].get(i, 0))
    category_keys = sorted({r['category'] for r in docs})
    topic_keys = sorted({r['topic'] for r in docs})
    shards = collections.defaultdict(dict)
    for t, hits in sorted(postings.items()):
        bucket = hashlib.sha256(t.encode()).hexdigest()[:2]
        packed = bytearray(); previous = 0
        for doc_id, weight in sorted(hits.items()):
            value = (doc_id - previous) * 16 + weight; previous = doc_id
            while value >= 128:
                packed.append((value & 127) | 128); value >>= 7
            packed.append(value)
        shards[bucket][t] = base64.b64encode(packed).decode('ascii')
    files = {f'p-{k}.json': encode(v) for k, v in shards.items()}
    for start in range(0, len(docs), 64):
        files[f'd-{start//64}.json'] = encode([[r['id'],r['title'],r['url'],r['summary'],r['date'],category_keys.index(r['category']),topic_keys.index(r['topic']),r.get('status',''),r.get('catalogue',''),r.get('anchor',''),r.get('source',''),r.get('icon','')] for r in docs[start:start+64]])
    descriptors = {}
    for name, data in files.items():
        digest = hashlib.sha256(data).hexdigest()[:16]
        descriptors[name] = name.replace('.json', f'-{digest}.json')
    category_keys = sorted({r['category'] for r in docs})
    topic_keys = sorted({r['topic'] for r in docs})
    exact_entities = collections.defaultdict(list)
    for i, r in enumerate(docs):
        if r['category'] in {'companies','countries','cities','crypto','idx','cmd','fx','funds','glossary'}:
            for name in set([r['title']] + r['_aliases']):
                if normalize(name): exact_entities[normalize(name)].append(i)
    manifest = {'documentFormat': 'tuple-v1', 'postingFormat': 'delta-varint-v1', 'entities': dict(exact_entities), 'categoryKeys': category_keys, 'topicKeys': topic_keys, 'schema': SCHEMA, 'count': len(docs), 'categories': dict(collections.Counter(r['category'] for r in docs)),
                'aliases': aliases, 'terms': {t: [hashlib.sha256(t.encode()).hexdigest()[:2], len(v)] for t,v in sorted(postings.items())}, 'files': descriptors, 'documentShardSize': 64, 'facets': [[category_keys.index(r['category']), int(r['date'][:10].replace('-', '')) if r['date'] else 0, topic_keys.index(r['topic'])] for r in docs],
                'missingSources': ['Historical event catalogue: use reviewed published data/search-resources.json', 'Additional courses/glossary from open PRs remain outside main index']}
    manifest['version'] = hashlib.sha256(encode(manifest)).hexdigest()[:16]
    out.mkdir(parents=True, exist_ok=True)
    for name, data in files.items():
        target = out/descriptors[name]
        if not target.exists():
            target.write_bytes(data)
    (out/'manifest.json').write_bytes(encode(manifest))
    # Remove stale generated search shards only after the new manifest and shards exist.
    for p in out.glob('*.json'):
        if p.name != 'manifest.json' and p.name not in descriptors.values(): p.unlink()
    return manifest
if __name__ == '__main__':
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument('--output'); p.add_argument('--catalogue'); p.add_argument('--include-drafts', action='store_true')
    a = p.parse_args()
    m = build(a.output, a.catalogue, a.include_drafts)
    print(json.dumps({k:m[k] for k in ['version', 'count', 'categories', 'missingSources']}))
