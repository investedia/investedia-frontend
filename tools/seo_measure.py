"""Summarize sitemap inventory and optional Google Search Console page exports offline."""
import argparse
import csv
import json
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

SITE = 'https://www.investedia.com'
NS = '{http://www.sitemaps.org/schemas/sitemap/0.9}'


def group(url):
    path = urlsplit(url).path
    if path == '/history' or path.startswith('/history/'):
        return 'history'
    if path == '/story':
        return 'articles'
    if path == '/company' or path.startswith('/companies/'):
        return 'companies'
    for key in ('countries', 'projects', 'education'):
        if path.startswith('/' + key + '/'):
            return key
    return 'pages'


def inventory(site):
    def urls(path):
        tree = ET.parse(path)
        rows = [node.text for node in tree.iter(NS + 'loc')]
        if tree.getroot().tag == NS + 'sitemapindex':
            result = []
            for row in rows:
                parsed = urlsplit(row)
                if parsed.netloc != 'www.investedia.com' or not parsed.path.startswith('/sitemap-') or '..' in parsed.path:
                    raise ValueError('Sitemap shard must be a first-party sitemap file')
                result.extend(urls(site / parsed.path.lstrip('/')))
            return result
        return rows
    rows = urls(site / 'sitemap.xml')
    if len(rows) != len(set(rows)):
        raise ValueError('Duplicate sitemap URLs')
    counts = {}
    for url in rows:
        if not url.startswith(SITE + '/'):
            raise ValueError('Unexpected sitemap origin')
        key = group(url)
        counts[key] = counts.get(key, 0) + 1
    return {'urls': len(rows), 'groups': counts}


def performance(file):
    result = {}
    with file.open(encoding='utf-8-sig', newline='') as stream:
        reader = csv.DictReader(stream)
        page_column = next((name for name in ('Top pages', 'Page', 'URL') if name in (reader.fieldnames or [])), None)
        if not page_column or not {'Clicks', 'Impressions'} <= set(reader.fieldnames or []):
            raise ValueError('Export the Search Console Pages table with Clicks and Impressions')
        for row in reader:
            if not row[page_column].startswith(SITE + '/'):
                raise ValueError('Search Console export contains another origin')
            key = group(row[page_column])
            current = result.setdefault(key, {'pages': 0, 'clicks': 0, 'impressions': 0})
            current['pages'] += 1
            current['clicks'] += int(row['Clicks'].replace(',', ''))
            current['impressions'] += int(row['Impressions'].replace(',', ''))
    for row in result.values():
        row['ctr'] = row['clicks'] / row['impressions'] if row['impressions'] else None
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('site', type=Path)
    parser.add_argument('--gsc-csv', type=Path)
    parser.add_argument('--start', type=date.fromisoformat)
    parser.add_argument('--end', type=date.fromisoformat)
    args = parser.parse_args()
    result = {'inventory': inventory(args.site)}
    if args.gsc_csv:
        if not args.start or not args.end or args.end < args.start:
            parser.error('Supply the exact export period with --start YYYY-MM-DD --end YYYY-MM-DD')
        result['period'] = {'start': args.start.isoformat(), 'end': args.end.isoformat()}
        result['search_console'] = performance(args.gsc_csv)
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == '__main__':
    main()
