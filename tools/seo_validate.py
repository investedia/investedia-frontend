"""Validate the exact collected SEO release before it can be uploaded."""
import argparse
import html.parser
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from xml.etree import ElementTree as ET

SITE = 'https://www.investedia.com'
NS = '{http://www.sitemaps.org/schemas/sitemap/0.9}'


class Head(html.parser.HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.canonicals = []
        self.meta = {}
        self.feed(source.split('</head>', 1)[0])

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'link' and values.get('rel') == 'canonical':
            self.canonicals.append(values.get('href'))
        if tag == 'meta':
            self.meta[values.get('name') or values.get('property')] = values.get('content', '')


def validate(site):
    def locations(file):
        return [row.text for row in ET.parse(file).iter(NS + 'loc')]
    urls = []
    for shard in locations(site / 'sitemap.xml'):
        parsed = urlsplit(shard)
        if parsed.netloc != 'www.investedia.com' or not parsed.path.startswith('/sitemap-') or '..' in parsed.path:
            raise ValueError('Unexpected sitemap shard')
        entries = locations(site / parsed.path.lstrip('/'))
        if len(entries) > 50000:
            raise ValueError('Sitemap exceeds 50,000 URLs')
        urls.extend(entries)
    if len(set(urls)) != len(urls):
        raise ValueError('Duplicate sitemap URLs')
    articles = json.loads((site / 'assets/seo-articles.json').read_text(encoding='utf-8'))
    errors = []
    company_shards = {}
    history_shards = {}
    history_files = {}
    for manifest in (site / 'assets/seo-history').glob('*.json'):
        if not re.fullmatch(r'[0-3][0-9a-f]', manifest.stem):
            raise ValueError(f'Invalid historical SEO shard: {manifest.name}')
        history_shards[manifest.stem] = json.loads(manifest.read_text(encoding='utf-8'))
    sitemap_history = set()
    registry_file = site / 'assets/seo-registry.json'
    registry = json.loads(registry_file.read_text(encoding='utf-8')) if registry_file.is_file() else {}
    for url in urls:
        parsed = urlsplit(url)
        if parsed.scheme != 'https' or parsed.netloc != 'www.investedia.com' or parsed.fragment:
            errors.append(url + ': invalid origin or fragment')
            continue
        query = parse_qs(parsed.query)
        if parsed.path == '/story':
            if set(query) != {'id'} or len(query['id']) != 1 or query['id'][0] not in articles:
                errors.append(url + ': missing article publication entry')
            continue
        if parsed.path == '/history' and parsed.query:
            article_id = query.get('id', [''])[0]
            key = f'{int(article_id[1:3], 16) >> 2:02x}' if re.fullmatch(r'h[0-9a-f]{10}', article_id) else ''
            entry = history_shards.get(key, {}).get(article_id)
            if set(query) != {'id'} or len(query['id']) != 1 or not entry:
                errors.append(url + ': missing historical article publication entry')
                continue
            shard = entry.get('file', '')
            if not re.fullmatch(r'articles/\d{4}-\d+-[0-9a-f]{10}\.json', shard):
                errors.append(url + ': invalid historical article shard')
                continue
            if shard not in history_files:
                file = site / 'assets/history' / shard
                history_files[shard] = {row['id'] for row in json.loads(file.read_text(encoding='utf-8'))['rows']
                                        if row.get('published') is True and row.get('editorial_status') == 'published'}
            if article_id not in history_files[shard]:
                errors.append(url + ': missing published historical article body')
            sitemap_history.add(article_id)
            continue
        if parsed.path == '/company' and 'id' in query:
            if set(query) != {'id'} or len(query['id']) != 1 or registry.get(query['id'][0], {}).get('canonical') != url.removeprefix(SITE):
                errors.append(url + ': missing canonical company registry entry')
            continue
        if parsed.path == '/company':
            slug = query.get('c', [''])[0]
            key = slug[0] if slug and slug[0].isalpha() else '_'
            manifest = site / f'assets/seo-companies/{key}.json'
            if set(query) != {'c'} or len(query['c']) != 1 or not manifest.is_file():
                errors.append(url + ': invalid expanded company')
            else:
                if key not in company_shards:
                    company_shards[key] = json.loads(manifest.read_text(encoding='utf-8'))
                if slug not in company_shards[key]:
                    errors.append(url + ': missing expanded company publication entry')
            continue
        if parsed.query:
            errors.append(url + ': unexpected static query')
            continue
        file = site / ('index.html' if parsed.path == '/' else parsed.path.lstrip('/') + '.html')
        if not file.is_file():
            errors.append(url + ': missing HTML')
            continue
        head = Head(file.read_text(encoding='utf-8'))
        if head.canonicals != [url] or head.meta.get('og:url') != url:
            errors.append(url + ': canonical or sharing URL mismatch')
        if 'noindex' in head.meta.get('robots', '') or not head.meta.get('description'):
            errors.append(url + ': ineligible or missing description')
    indexed_history = {article_id for shard in history_shards.values() for article_id in shard}
    if sitemap_history != indexed_history:
        errors.append('Historical sitemap and lookup disagree')
    url_set = set(urls)
    for shard in history_shards.values():
        for entry in shard.values():
            for href, _ in entry['links']:
                if SITE + href.partition('#')[0] not in url_set:
                    errors.append('Historical article links outside the canonical inventory: ' + href)
    files = [file for file in site.rglob('*') if file.is_file()]
    if len(files) > 20000 or any(file.stat().st_size > 25 * 1024 * 1024 for file in files):
        errors.append('Collected output exceeds Cloudflare file limits')
    if errors:
        raise ValueError('\n'.join(errors[:30]))
    return {'sitemap_urls': len(urls), 'files': len(files), 'errors': 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site', type=Path)
    args = parser.parse_args()
    print(json.dumps(validate(args.site), sort_keys=True))


if __name__ == '__main__':
    main()
