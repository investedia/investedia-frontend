"""Import published Cloudflare articles into a disposable production checkout."""
import datetime as dt
import functools, http.client, json, os, re, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler, Request

if __package__:
    from . import news_library_index as index
else:
    import news_library_index as index

BASE = 'https://www.investedia.com/assets/globe/'
BASELINE = '.local/cloudflare-catalog.sha256'
MB = 1024 * 1024
# The site refuses Python's default name (HTTP 403).
HEADERS = {'User-Agent': 'InvestediaDeploy/1.0'}
ID = re.compile(r'[A-Za-z0-9_-]{4,80}')


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


@functools.lru_cache(maxsize=1)
def opener():
    return build_opener(NoRedirect)


def fetch(path, limit):
    for attempt in range(3):
        try:
            with opener().open(Request(BASE + path, headers=HEADERS), timeout=20) as response:
                raw = response.read(limit + 1)
            if len(raw) > limit:
                raise ValueError(f'{path} exceeds {limit} bytes')
            if raw.lstrip().startswith(b'<'):
                raise ValueError(f'{path}: expected JSON, received HTML (possible bot challenge)')
            try:
                return json.loads(raw)
            except (ValueError, RecursionError) as e:
                raise ValueError(f'{path}: invalid JSON') from e
        except HTTPError as e:
            e.close()
            if e.code == 404: raise FileNotFoundError(path) from e
            error = f'HTTP {e.code}' + (' (possible bot challenge)' if e.code == 403 else '')
        except (OSError, http.client.HTTPException) as e:
            error = str(e)
        if attempt < 2: time.sleep(2 ** attempt)
    raise ValueError(f'{path}: {error} after 3 tries')


def utc_day(value, article_id):
    try:
        if not isinstance(value, str) or not re.match(r'[0-9]{4}-[0-9]{2}-[0-9]{2}T', value):
            raise ValueError
        stamp = dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
        if stamp.tzinfo is None: raise ValueError
        return stamp.astimezone(dt.timezone.utc).date()
    except (ValueError, OverflowError) as e:
        raise ValueError(f'{article_id}: invalid published_at timestamp') from e


def encode(article, article_id):
    if (not isinstance(article, dict) or article.get('id') != article_id or article.get('demo')
            or not isinstance(article.get('headline'), str) or not article['headline'].strip()
            or not isinstance(article.get('source'), dict) or not isinstance(article.get('location'), dict)):
        raise ValueError(f'{article_id}: invalid or demo article')
    utc_day(article.get('published_at'), article_id)
    try:
        row = index.row(article)
        if any(row[k] is not None and not isinstance(row[k], str) for k in ('s', 'n', 'g', 'c')):
            raise ValueError
        if any(not isinstance(article.get(k) or [], list) for k in ('impacts', 'entities')):
            raise ValueError
        return json.dumps(article, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    except (AttributeError, TypeError, ValueError, RecursionError) as e:
        raise ValueError(f'{article_id}: invalid article fields') from e


def live_rows(get):
    for attempt in range(3):
        meta = get('library-index/meta.json', MB)
        if not isinstance(meta, dict): raise ValueError('Invalid library-index/meta.json')
        if 'all_parts' not in meta:
            rows = get('library-index/all.json', 80 * MB)
        elif not meta.get('cloudflare_articles'):
            print('No active Cloudflare index (static all_parts).')
            return []
        else:
            # A library change in the repo switched the Cloudflare index off: keep what the last deploy imported.
            print('::warning::The Cloudflare article index is inactive; restage its baseline (backend docs/CLOUDFLARE-NEWS-CUTOVER.md).')
            parts = meta['all_parts']
            if type(parts) is not int or not 1 <= parts <= 100: raise ValueError('Invalid all_parts')
            rows = [row for n in range(parts) for row in get(f'library-index/all-{n + 1}.json', 25 * MB)]
        if isinstance(rows, list) and type(meta.get('total')) is int and len(rows) == meta['total'] <= 250000: return rows
        if attempt < 2: time.sleep(30)  # A publication between the two requests, or a one-minute cached copy.
    raise ValueError('Invalid all.json or row count differs from meta.total')


def missing_rows(get):
    rows = live_rows(get)
    globe = index.ROOT / 'assets/globe'
    known = {p.stem for p in (globe / 'library').glob('*.json')}
    ids = globe / 'library-days/ids.json'
    if ids.exists():
        bundled = json.loads(ids.read_bytes())
        if not isinstance(bundled, dict): raise ValueError('Invalid local library-days/ids.json')
        known.update(bundled)
    # A withdrawn article must not come back from the live copy.
    gone = index.ROOT / 'tools/globe-news/archive-withdrawals.json'
    if gone.exists(): known.update(w['id'] for w in json.loads(gone.read_bytes())['withdrawn'])
    seen, missing = set(), []
    for row in rows:
        key = row.get('id') if isinstance(row, dict) else None
        if not isinstance(key, str) or not ID.fullmatch(key) or key in seen:
            raise ValueError('Invalid or duplicate article id in all.json')
        seen.add(key)
        if key not in known: missing.append(row)
    return missing


def download(rows, stage, get):
    @functools.lru_cache(maxsize=4)
    def bundle(day):
        try: data = get(f'library-days/{day}.json', 25 * MB)
        except FileNotFoundError: return {}
        if not isinstance(data, dict): raise ValueError(f'Invalid day bundle for {day}')
        return data

    def single(row):
        try: return get(f"library/{row['id']}.json", 2 * MB)
        except FileNotFoundError: return absent

    absent = object()
    # An earlier deploy already bundled these by day: one request a day instead of one an article, on every deploy.
    old = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=11)).strftime('%Y-%m-%d')
    rest = []
    for row in rows:
        day = str(row.get('t') or '')[:10]
        article = bundle(day).get(row['id']) if re.fullmatch(r'\d{4}-\d\d-\d\d', day) and day < old else None
        if article is None: rest.append(row)
        else: (stage / f"{row['id']}.json").write_bytes(encode(article, row['id']))
    rows = rest
    with ThreadPoolExecutor(max_workers=8) as pool:
        for start in range(0, len(rows), 64):
            batch = rows[start:start + 64]
            for row, article in zip(batch, pool.map(single, batch)):
                key = row['id']
                if article is absent:
                    day = utc_day(row.get('t'), key)
                    for offset in (0, -1, 1):
                        data = bundle(day + dt.timedelta(days=offset))
                        if key in data:
                            article = data[key]
                            break
                    else: raise ValueError(f'{key}: missing single and day bundle article near {day}')
                (stage / f'{key}.json').write_bytes(encode(article, key))


def run(get=fetch):
    # build.py writes the catalog without rolling the checkout first.
    baseline = index.write(dry_run=True)['catalog_sha256']
    rows = missing_rows(get)
    if rows:
        library = index.ROOT / 'assets/globe/library'
        with tempfile.TemporaryDirectory() as tmp:
            stage = Path(tmp)
            download(rows, stage, get)
            library.mkdir(parents=True, exist_ok=True)
            for path in stage.iterdir():
                with (library / path.name).open('xb') as out:
                    out.write(path.read_bytes())
        # The GitHub publisher did this daily; without it the site passes its file limit within days.
        index.roll()
        index.write()  # Search reads all-N.json before build.py refreshes the index.
    path = index.ROOT / BASELINE
    path.parent.mkdir(exist_ok=True)
    path.write_text(baseline, encoding='ascii')
    return len(rows)


def restore():
    path = index.ROOT / 'site/assets/globe/library-index/meta.json'
    meta = json.loads(path.read_bytes())
    baseline = (index.ROOT / BASELINE).read_text(encoding='ascii')
    if not re.fullmatch('[0-9a-f]{64}', baseline): raise ValueError('Invalid catalog baseline')
    # The published Cloudflare superset is keyed to the repo baseline, not the enlarged static fallback.
    meta['catalog_sha256'] = baseline
    meta['cloudflare_articles'] = True  # Lets the next deploy keep them if that index is switched off.
    path.write_text(json.dumps(meta, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    try:
        if sys.argv[1:] == ['--restore']:
            restore()
        else:
            count = run()
            print(f'Imported {count} Cloudflare articles.')
            if 'GITHUB_OUTPUT' in os.environ:
                with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as out:
                    print(f'imported={count}', file=out)
    except (OSError, ValueError, OverflowError) as e:
        sys.exit(f'Cloudflare article import failed: {e}')
