"""Company financial timeline data (Style 1 · C2, owner pick 4 Dec 2026) for Companies B.

Inputs
- Corporate Intelligence series.json, docs commit f91924b550ec20bfa41d054470fb257866713e72
  (design/historical-evidence/claude-acquisition/phase3/corp/series.json): SEC EDGAR XBRL company facts.
- The published /history bundle in this repo (assets/history): company → article index and article shards.

Rules (owner, 4 Dec 2026)
- Verified figures only, copied as they are. Annual (fiscal years) and quarterly are separate series and never mixed.
- A quarter is dropped if its revenue is above 60% of its own fiscal year (that is a year-to-date or annual value, not a quarter).
- Earnings per share and dividends per share are NOT published here: held until the split-adjustment audit is complete.
- Gaps are left as gaps; nothing is interpolated or estimated.
- A fiscal-year-end change (annual ends < 300 days apart) and clashing quarter calendars (ends < 75 days apart) are not published.

Writes assets/charts/companies/b-<nn>.json (32 buckets, keyed by slug; few files for the Cloudflare file budget) and index.json.
Usage: python3 tools/charts/build_company_timeline.py <series.json>
"""
import glob, hashlib, json, os, sys
from datetime import date

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'charts', 'companies')
HIST = os.path.join(ROOT, 'assets', 'history')
SERIES_SHA = 'f91924b550ec20bfa41d054470fb257866713e72'
KEEP_EVENTS = {'earnings', 'dividend', 'acquisition', 'spin_off', 'buyback'}
YEAR_KEYS = ('fy', 'end', 'rev', 'ni', 'buyback')          # eps, dps held (split-adjustment audit)
QUARTER_KEYS = ('end', 'rev', 'ni')                         # eps held


def bucket(slug):
    return '%02d' % (int(hashlib.sha1(slug.encode()).hexdigest()[:2], 16) % 32)


def d(s):
    return date.fromisoformat(s)


def fy_for(q_end, years):
    """The fiscal year a quarter belongs to: the first FY ending on or after the quarter end, within a year."""
    for y in years:
        dd = (d(y['end']) - d(q_end)).days
        if 0 <= dd < 370:
            return y
    return None


def main(series_path):
    S = json.load(open(series_path, encoding='utf-8'))
    pages = json.load(open(glob.glob(os.path.join(HIST, 'companies', 'pages-*.json'))[0], encoding='utf-8'))
    ev = {}
    for f in glob.glob(os.path.join(HIST, 'companies', 't*.json')):
        ev.update(json.load(open(f, encoding='utf-8')))
    want = {}
    for slug, rid in pages.items():
        for e in ev.get(rid, {}).get('events', []):
            if e[3] in KEEP_EVENTS:
                want[e[1]] = slug
    idx = json.load(open(os.path.join(HIST, 'index.json'), encoding='utf-8'))
    arts = {}
    for a in idx['articles']:
        for r in json.load(open(os.path.join(HIST, a['file']), encoding='utf-8'))['rows']:
            if r['id'] in want and r.get('published', True):
                arts[r['id']] = {'id': r['id'], 'd': r['date'], 'family': r.get('event_type'), 'headline': r['headline'], 'summary': r.get('summary'),
                                 'sources': [{'name': s.get('name') or s.get('publisher') or 'Source', 'url': s.get('url')} for s in (r.get('sources') or []) if s.get('url')]}
    os.makedirs(OUT, exist_ok=True)
    for f in glob.glob(os.path.join(OUT, '*.json')):
        os.remove(f)
    index, dropped, buckets, fy_changes, q_clash = {}, 0, {}, 0, 0
    for slug, s in sorted(S.items()):
        years = sorted([{k: y.get(k) for k in YEAR_KEYS} for y in s.get('years', []) if y.get('end')], key=lambda y: y['end'])
        # a fiscal-year end change gives an annual period that ends < 300 days after the previous one: a short transition
        # period or an overlapping 12-month period, comparable with neither neighbour, so it is not published (the line breaks)
        kept = []
        for y in years:
            if kept and (d(y['end']) - d(kept[-1]['end'])).days < 300:
                fy_changes += 1
                continue
            kept.append(y)
        years = kept
        # two quarter ends < 75 days apart are two different bases (e.g. a merger re-basing a calendar): publish neither
        qs = sorted(s.get('quarters', []), key=lambda q: q['end'])
        clash = {i for i in range(len(qs) - 1) if (d(qs[i + 1]['end']) - d(qs[i]['end'])).days < 75}
        clash |= {i + 1 for i in clash}
        q_clash += len(clash)
        qs = [q for i, q in enumerate(qs) if i not in clash]
        quarters = []
        for q in qs:
            y = fy_for(q['end'], years)
            if q.get('rev') and y and y.get('rev') and q['rev'] > 0.6 * y['rev']:
                dropped += 1
                continue
            quarters.append({k: q.get(k) for k in QUARTER_KEYS})
        if not any(y.get('rev') is not None or y.get('ni') is not None for y in years):
            continue
        rid = pages.get(slug)
        events = sorted((arts[e[1]] for e in ev.get(rid, {}).get('events', []) if e[1] in arts), key=lambda e: e['d']) if rid else []
        rec = {'slug': slug, 'unit': s.get('unit', 'USD'), 'years': years, 'quarters': quarters, 'splits': s.get('splits') or [], 'scope_breaks': [{'between': b['between'], 'restated_in': b.get('restated_in'), 'reason': b.get('reason')} for b in (s.get('scope_breaks') or []) if len(b.get('between') or []) == 2], 'events': events,
               'source': 'SEC EDGAR XBRL company facts via Corporate Intelligence series ' + SERIES_SHA[:7] + '; events are Investedia published historical articles',
               'held': ['eps', 'dps']}
        buckets.setdefault(bucket(slug), {})[slug] = rec
        index[slug] = slug
        if rid:
            index[rid] = slug
    for b, recs in buckets.items():
        with open(os.path.join(OUT, 'b-' + b + '.json'), 'w', encoding='utf-8') as fh:
            json.dump(recs, fh, separators=(',', ':'), ensure_ascii=False)
    with open(os.path.join(OUT, 'index.json'), 'w', encoding='utf-8') as fh:
        json.dump({'schema': 'investedia.company-timeline/v1', 'series_commit': SERIES_SHA, 'held': ['eps', 'dps'], 'buckets': 32, 'ids': index, 'bucket': {k: bucket(k) for k in sorted(set(index.values()))}}, fh, separators=(',', ':'))
    print(len(set(index.values())), 'companies;', sum(1 for k in index if k != index[k]), 'registry ids;', len(arts), 'articles;', dropped, 'year-to-date quarters dropped;', q_clash, 'clashing quarters dropped;', fy_changes, 'fiscal-year-change periods dropped')


if __name__ == '__main__':
    main(sys.argv[1])
