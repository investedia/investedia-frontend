"""Charts lab v5 (Style 1 placements) data, from the published /history bundle (frontend main, assets/history).
Usage: python3 tools/charts-lab/build_v5_data.py <dir containing assets/history> <licence-holds.json>
Writes labs/charts-lab/data/v5/history-monthly.json (article counts per month and category) and
history-samples.json (a few published articles with their own context charts, held series removed)."""
import json, glob, os, sys, collections
root, holds = sys.argv[1], json.load(open(sys.argv[2]))
H = set(holds['held_series'])
out = os.path.join(os.path.dirname(__file__), '..', '..', 'labs', 'charts-lab', 'data', 'v5')
rows = [r for f in sorted(glob.glob(os.path.join(root, 'assets/history/explorer/*.json'))) for r in json.load(open(f))['rows'] if r.get('published')]
cats = ['economy', 'companies', 'commodities', 'markets', 'technology', 'geopolitics']
cnt = collections.defaultdict(lambda: [0] * len(cats))
for r in rows:
    if r.get('category') in cats: cnt[r['date'][:7]][cats.index(r['category'])] += 1
months = sorted(cnt)
json.dump({'source': 'Investedia historical articles (published /history bundle, frontend main)', 'total': len(rows), 'cats': cats,
           'months': months, 'n': [cnt[m] for m in months]}, open(os.path.join(out, 'history-monthly.json'), 'w'), separators=(',', ':'))

def fy_ok(c):  # owner rule: no mixed periods in an annual series
    v = [p[1] for p in c['points'] if p[1]]
    return len(v) >= 2 and not any(max(x, y) / min(x, y) > 2.2 for x, y in zip(v, v[1:]) if x > 0 and y > 0)
want = {'policy-rate': ['Bank of England', 'Federal Reserve', 'European Central Bank', 'Brazil'], 'fx': ['pound', 'yen', 'Argentin', 'lira'],
        'commodity-monthly': ['Brent', 'gold', 'copper'], 'company-results': ['Apple', 'Microsoft', 'Nvidia', 'Meta Platforms']}
pick = {}
for f in sorted(glob.glob(os.path.join(root, 'assets/history/articles/*.json'))):
    for a in json.load(open(f))['rows']:
        c = a.get('chart')
        if not c or not a.get('published'): continue
        for w in want.get(c['kind'], []):
            key = c['kind'] + ':' + w
            if w.lower() in a['headline'].lower() and key not in pick and len(c['points']) >= 3:
                if c['kind'] == 'company-results' and w != 'Meta Platforms' and not fy_ok(c): continue
                mc = [m for m in (a.get('macro_charts') or []) if m.get('indicator') not in H]
                pick[key] = {'id': a['id'], 'date': a['date'], 'headline': a['headline'], 'summary': a.get('summary'), 'event_type': a.get('event_type'),
                             'sources': a.get('sources'), 'url': 'article.html?h=' + a['id'], 'chart': c, 'fy_ok': fy_ok(c) if c['kind'] == 'company-results' else True, 'macro': mc[:1]}
json.dump({'source': 'Investedia historical articles (published), their own context charts', 'held_series': sorted(H), 'articles': list(pick.values())},
          open(os.path.join(out, 'history-samples.json'), 'w'), separators=(',', ':'))
print(len(rows), len(months), sorted(pick))
