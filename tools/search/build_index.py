"""Deterministic, dependency-free search export. Never reads private drafts or price files."""
import base64, collections, hashlib, json, os, pathlib, re, subprocess, unicodedata
from urllib.parse import quote, urlsplit
ROOT = pathlib.Path(__file__).resolve().parents[2]
# Format number of the published index. assets/js/search-core.js reads it; the ?f= in peek.js, search-client.js and
# search-worker.js must be raised with it, so a browser never pairs an older saved script with a newer index.
SCHEMA = 2
# {k} = the record id after its first colon, {e} = the same with JavaScript's encodeURIComponent applied.
URL_TEMPLATES = ['story?id={k}', 'history?id={k}', 'https://www.wikidata.org/wiki/{k}', 'assets/globe/app?mode=projects&project={k}', 'companies/{k}', 'asset.html?s={k}', 'company.html?id={e}']
POSTING_BUCKETS = 256
WEIGHTS = [2, 8, 10]  # text, title, alias; a posting group stores the position in this list in 2 bits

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

def b64(data):
    return base64.b64encode(bytes(data)).decode('ascii').rstrip('=')

def front_code(words):
    """Sorted words as one string: each starts with how many letters it shares with the previous word (one base-36 digit)."""
    out, previous = [], ''
    for word in words:
        n = 0
        # Only letters that are one unit in JavaScript strings are shared, so both languages count the same.
        while n < min(len(word), len(previous), 35) and word[n] == previous[n] and ord(word[n]) < 0x10000: n += 1
        out.append('0123456789abcdefghijklmnopqrstuvwxyz'[n] + word[n:]); previous = word
    return ' '.join(out)

def pack_postings(hits):
    """{document number: weight} as Rice-coded gaps, one group per weight. The reader stops after the term's document count."""
    if not set(hits.values()) <= set(WEIGHTS): raise ValueError('Unknown posting weight')
    bits = []
    def put(value, width):
        if width: bits.append(f'{value:0{width}b}')
    for code, weight in enumerate(WEIGHTS):
        ids = sorted(i for i, w in hits.items() if w == weight)
        if not ids: continue
        gaps = [b - a - 1 for a, b in zip([-1] + ids, ids)]
        k = min(range(18), key=lambda k: sum((g >> k) + 1 + k for g in gaps))
        put(code, 2); put(k, 5)
        put(len(ids), 2 * len(ids).bit_length() - 1)  # Elias gamma
        for g in gaps:
            bits.append('1' * (g >> k) + '0')
            put(g & (1 << k) - 1, k)
    text = ''.join(bits); text += '0' * (-len(text) % 8)
    return b64(int(text, 2).to_bytes(len(text) // 8, 'big'))

def url_code(r):
    """Template number when the URL follows from the id, otherwise the URL itself."""
    if ':' not in r['id']: return r['url']
    key = r['id'].split(':', 1)[1]
    for n, template in enumerate(URL_TEMPLATES):
        if r['url'] == template.replace('{k}', key).replace('{e}', quote(key, safe="!*'()")): return n
    return r['url']

def day_number(date):
    return int(date[:10].replace('-', '')) if date else 0

def rest_of_date(date):
    """What the day in the manifest does not say: the time, or '=' and the whole value when it is not an ISO date."""
    if not date: return ''
    day = f'{day_number(date):08d}'
    return date[10:] if date[:10] == f'{day[:4]}-{day[4:6]}-{day[6:]}' and day_number(date) and not date[10:].startswith('=') else '=' + date

def column(values):
    """One value when all rows share it, otherwise the list."""
    return values[0] if values and not isinstance(values[0], list) and all(v == values[0] for v in values) else values

def document_columns(rows):
    """[shared id start, id ends, titles, urls, summaries, rests of dates, status, catalogue, anchor, source]; empty last columns dropped.
    Category, topic and day are in the manifest facets already."""
    ids = [r['id'] for r in rows]; start = os.path.commonprefix(ids)
    columns = [start, [i[len(start):] for i in ids], [r['title'] for r in rows], column([url_code(r) for r in rows]),
               column([r['summary'] for r in rows]), column([rest_of_date(r['date']) for r in rows])]
    columns += [column([r.get(k, '') for r in rows]) for k in ['status', 'catalogue', 'anchor', 'source']]
    while columns[-1] == '': columns.pop()
    return columns

def pack_facets(rows, category_keys, topic_keys):
    """Per document: a category letter, a topic letter and the number of its day in the list of days (all high bytes, then all low)."""
    numbers = [day_number(r['date']) for r in rows]; days = sorted(set(numbers)); position = {d: i for i, d in enumerate(days)}
    if len(days) > 65536 or max(len(category_keys), len(topic_keys)) > 10000: raise ValueError('Facet range exceeded')
    return {'categories': ''.join(chr(48 + category_keys.index(r['category'])) for r in rows),
            'topics': ''.join(chr(48 + topic_keys.index(r['topic'])) for r in rows), 'days': days,
            'dayNumbers': b64([position[n] >> 8 for n in numbers] + [position[n] & 255 for n in numbers])}

def suggestion_file(rows, version):
    """Columns: ids, titles, urls, category numbers, summaries, other names, topics."""
    categories = sorted({r['category'] for r in rows})
    return {'version': version, 'format': SCHEMA, 'urlTemplates': URL_TEMPLATES, 'categoryKeys': categories, 'columns': [
        [r['id'] for r in rows], [r['title'] for r in rows], [url_code(r) for r in rows], [categories.index(r['category']) for r in rows],
        [r['summary'] for r in rows], [r['_aliases'] or 0 for r in rows], [r['topic'] for r in rows]]}

def build(output=None):
    return build_rows(*collect(), output=output)

def build_rows(docs, aliases, output=None):
    out = pathlib.Path(output) if output else ROOT/'assets/search'
    document_shard_size = 160  # larger shards compress better (20 MiB gzip limit) and use fewer files of the 19,000-file site budget
    postings = collections.defaultdict(dict)
    for i, r in enumerate(docs):
        for field, weight in [(r['title'], 8), (' '.join(r['_aliases']), 10), (r['_text'] + ' ' + r['topic'], 2)]:
            for t in tokens(field):
                postings[t][i] = max(weight, postings[t].get(i, 0))
    category_keys = sorted({r['category'] for r in docs})
    topic_keys = sorted({r['topic'] for r in docs})
    # Terms in order, cut into buckets of about equal size. A term's place in the manifest list is its place in the bucket.
    terms = sorted(postings); packed = [pack_postings(postings[t]) for t in terms]
    total = sum(len(p) + 3 for p in packed); buckets, sizes, done = [], [], 0
    for p in packed:
        if not buckets or (done >= total * len(buckets) / POSTING_BUCKETS and len(buckets) < POSTING_BUCKETS): buckets.append([]); sizes.append(0)
        buckets[-1].append(p); sizes[-1] += 1; done += len(p) + 3
    files = {f'p-{n}.json': encode(b) for n, b in enumerate(buckets)}
    for start in range(0, len(docs), document_shard_size):
        files[f'd-{start//document_shard_size}.json'] = encode(document_columns(docs[start:start+document_shard_size]))
    descriptors = {}
    for name, data in files.items():
        digest = hashlib.sha256(data).hexdigest()[:16]
        descriptors[name] = name.replace('.json', f'-{digest}.json')
    # Names that open an entity directly, in document order, with the step from one document number to the next.
    entity_names, entity_steps, previous = [], [], 0
    for i, r in enumerate(docs):
        if r['category'] in {'companies','countries','cities','crypto','idx','cmd','fx','funds','glossary','exchanges'}:
            for name in sorted({normalize(n) for n in [r['title']] + r['_aliases']} - {''}):
                entity_names.append(name); entity_steps.append(i - previous); previous = i
    manifest = {'schema': SCHEMA, 'documentFormat': 'columns-v1', 'postingFormat': 'rice-v1', 'urlTemplates': URL_TEMPLATES, 'entities': {'names': entity_names, 'steps': entity_steps},
                'categoryKeys': category_keys, 'topicKeys': topic_keys, 'count': len(docs), 'categories': dict(collections.Counter(r['category'] for r in docs)),
                'aliases': aliases, 'terms': {'words': front_code(terms), 'counts': [len(postings[t]) for t in terms], 'buckets': sizes}, 'files': descriptors,
                'documentShardSize': document_shard_size, 'facets': pack_facets(docs, category_keys, topic_keys),
                'missingSources': ['Historical event catalogue: use reviewed published data/search-resources.json', 'Additional courses/glossary from open PRs remain outside main index']}
    manifest['version'] = hashlib.sha256(encode(manifest)).hexdigest()[:16]
    out.mkdir(parents=True, exist_ok=True)
    for name, data in files.items(): (out/descriptors[name]).write_bytes(data)
    (out/'manifest.json').write_bytes(encode(manifest))
    # Small public entity catalogue for immediate suggestions; no article bodies or private data. Each entity is in one file only.
    # New names (3 Dec files were suggestions*.json): an older saved script finds nothing there and goes straight to the full search.
    suggestions = {'suggest-hot.json': [], 'suggest-projects.json': [], 'suggest-more.json': []}
    for r in docs:
        if r['category'] in {'articles','events'}: continue
        name = 'projects' if r['category'] == 'projects' else 'more' if r['category'] == 'cities' or r['id'].startswith('wd-company:') else 'hot'
        suggestions[f'suggest-{name}.json'].append(r)
    for name, rows in suggestions.items(): (out/name).write_bytes(encode(suggestion_file(rows, manifest['version'])))
    # Remove stale generated search shards only after the new manifest and shards exist.
    keep = {'manifest.json', *suggestions, *descriptors.values()}
    for p in out.glob('*.json'):
        if p.name not in keep: p.unlink()
    return manifest
if __name__ == '__main__':
    import argparse
    p = argparse.ArgumentParser()
    p.add_argument('--output')
    a = p.parse_args()
    m = build(a.output)
    print(json.dumps({k:m[k] for k in ['version', 'count', 'categories', 'missingSources']}))
