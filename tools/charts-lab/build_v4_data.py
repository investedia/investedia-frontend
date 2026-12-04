"""Charts lab v4 data: split-adjusted company series + published historical articles as chart events.

Inputs (both real, both already approved):
- Corporate Intelligence series.json at docs commit f308ca60de399840000b172bbe7940671d94e83e
  (design/historical-evidence/claude-acquisition/phase3/corp/series.json): SEC EDGAR XBRL, per-share values split-adjusted
  from filing evidence, with `splits: [{from, factor}]`.
- Published historical articles on frontend main (assets/history, release-ledger published batches only).

Usage: python3 tools/charts-lab/build_v4_data.py <series.json> <dir containing assets/history>
Writes labs/charts-lab/data/v4/companies.json and labs/charts-lab/data/v4/rates-articles.json
"""
import glob, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'labs', 'charts-lab', 'data', 'v4')
SERIES_SHA = 'f308ca60de399840000b172bbe7940671d94e83e'
COMPANIES = ['nvidia', 'apple', 'dell-technologies', 'broadcom', 'eog-resources', 'ge-aerospace', 'salesforce']
NAMES = {'nvidia': ('NVIDIA', 'NVDA'), 'apple': ('Apple', 'AAPL'), 'dell-technologies': ('Dell Technologies', 'DELL'), 'broadcom': ('Broadcom', 'AVGO'),
         'eog-resources': ('EOG Resources', 'EOG'), 'ge-aerospace': ('GE Aerospace', 'GE'), 'salesforce': ('Salesforce', 'CRM')}
KEEP = {'earnings', 'dividend', 'acquisition', 'spin_off', 'buyback', 'restructuring', 'corporate-restructuring', 'investment'}
RATES_BATCH = 'historical/batch-7-rates-bis'


def main(series_path, hist_root):
    S = json.load(open(series_path, encoding='utf-8'))
    H = os.path.join(hist_root, 'assets', 'history')
    idx = json.load(open(os.path.join(H, 'index.json'), encoding='utf-8'))
    pages = json.load(open(glob.glob(os.path.join(H, 'companies', 'pages-*.json'))[0], encoding='utf-8'))
    ev = {}
    for f in glob.glob(os.path.join(H, 'companies', 't*.json')):
        ev.update(json.load(open(f, encoding='utf-8')))
    want = {}
    for slug in COMPANIES:
        for e in ev.get(pages.get(slug), {}).get('events', []):
            if e[3] in KEEP:
                want[e[1]] = slug
    arts, rates = {}, []
    for a in idx['articles']:
        for r in json.load(open(os.path.join(H, a['file']), encoding='utf-8'))['rows']:
            if r['id'] in want or r.get('batch') == RATES_BATCH:
                rec = {'id': r['id'], 'd': r['date'], 'family': r.get('event_type'), 'headline': r['headline'], 'summary': r.get('summary'),
                       'body': r.get('body') or [], 'sources': r.get('sources') or [], 'url': '/history?id=' + r['id'], 'countries': r.get('countries') or []}
                if r['id'] in want:
                    arts[r['id']] = rec
                if r.get('batch') == RATES_BATCH:
                    rates.append({k: rec[k] for k in ('id', 'd', 'family', 'headline', 'summary', 'sources', 'url', 'countries')})
    out = {}
    for slug in COMPANIES:
        s = S[slug]
        events = [arts[e[1]] for e in ev.get(pages.get(slug), {}).get('events', []) if e[1] in arts]
        out[slug] = {'name': NAMES[slug][0], 'ticker': NAMES[slug][1], 'unit': s.get('unit', 'USD'), 'years': s['years'], 'quarters': s.get('quarters', []),
                     'splits': s.get('splits') or [], 'events': sorted(events, key=lambda e: e['d'])}
        print(slug, len(s['years']), 'years', len(s.get('quarters', [])), 'quarters', len(out[slug]['splits']), 'splits', len(events), 'articles',
              sorted({e['family'] for e in events}))
    os.makedirs(OUT, exist_ok=True)
    meta = {'series_source': 'Corporate Intelligence series.json (SEC EDGAR XBRL, per-share split-adjusted from filing evidence)', 'series_commit': SERIES_SHA,
            'articles_source': 'Investedia historical articles, published batches (frontend main, assets/history)', 'companies': out}
    json.dump(meta, open(os.path.join(OUT, 'companies.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump({'source': 'Investedia historical articles, batch-7 (BIS policy rates), published', 'articles': sorted(rates, key=lambda r: r['d'])},
              open(os.path.join(OUT, 'rates-articles.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('rates articles', len(rates), {c: sum(1 for r in rates if c in r['countries']) for c in ['US', 'GB', 'JP', 'CH', 'BR', 'IN', 'CN', 'XM', 'EU', 'DE']})


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
