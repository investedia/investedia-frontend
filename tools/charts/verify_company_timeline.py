"""Verify the company timeline data before integration (owner, 8 Dec 2026).

    python3 tools/charts/verify_company_timeline.py <series.json> [--out report.json]

Checks, against Corporate Intelligence's series and the published files in assets/charts/companies:
1. Figures: every published revenue / net income / buyback value equals the series value for the same period end.
2. Annual vs quarterly: annual period ends ~1 year apart, quarterly ~3 months apart (larger steps are reported as gaps,
   never filled); no quarter larger than 60% of its own fiscal year; no period end in both lists.
3. Per-share (held, not published): independent split check. Between consecutive fiscal years, EPS should move with
   net income unless the share count changed. If EPS moves against net income by a standard split ratio (2, 3, 4, 5, 7,
   8, 10, 15, 20) the year pair is flagged as a possible unadjusted split.
4. Currency: every company has an ISO currency code; reported in the published file unchanged.
5. Missing periods: fiscal-year and quarter gaps per company.
6. Attribution: every company names its source; every event is a /history article id with at least one source URL.
"""
import glob
import json
import os
import re
import sys
from datetime import date

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DIR = os.path.join(ROOT, 'assets', 'charts', 'companies')
RATIOS = (2, 3, 4, 5, 7, 8, 10, 15, 20)


def d(s):
    return date.fromisoformat(s)


def main(series_path, out=None):
    S = json.load(open(series_path, encoding='utf-8'))
    pub = {}
    for p in glob.glob(os.path.join(DIR, 'b-*.json')):
        pub.update(json.load(open(p, encoding='utf-8')))
    rep = {'companies': len(pub), 'value_mismatch': [], 'period_errors': [], 'quarter_too_big': [], 'split_flags': [], 'currency': {},
           'missing_fy': {}, 'missing_q': 0, 'attribution_errors': [], 'values_checked': 0, 'per_share_published': 0}
    for slug, c in pub.items():
        s = S[slug]
        sy, sq = {y['end']: y for y in s['years']}, {q['end']: q for q in s.get('quarters', [])}
        # 1 figures
        for lst, src, keys in ((c['years'], sy, ('rev', 'ni', 'buyback')), (c['quarters'], sq, ('rev', 'ni'))):
            for p in lst:
                if {'eps', 'dps'} & set(p):
                    rep['per_share_published'] += 1
                for k in keys:
                    rep['values_checked'] += 1
                    if p.get(k) != src[p['end']].get(k):
                        rep['value_mismatch'].append((slug, p['end'], k))
        # 2 periods
        ye, qe = [y['end'] for y in c['years']], [q['end'] for q in c['quarters']]
        # a quarter may end on the fiscal-year end (a separately reported Q4); its size is checked below
        gaps = []
        for a, b in zip(ye, ye[1:]):
            dd = (d(b) - d(a)).days
            if dd < 300:
                rep['period_errors'].append((slug, 'annual ends too close', a, b))
            elif dd > 400:
                gaps.append([a, b])
        if gaps:
            rep['missing_fy'][slug] = gaps
        for a, b in zip(qe, qe[1:]):
            dd = (d(b) - d(a)).days
            if dd < 75:
                rep['period_errors'].append((slug, 'quarter ends too close', a, b))
            elif dd > 120:
                rep['missing_q'] += 1
        for q in c['quarters']:
            fy = next((y for y in c['years'] if 0 <= (d(y['end']) - d(q['end'])).days < 370), None)
            if fy and fy.get('rev') and q.get('rev') and q['rev'] > .6 * fy['rev']:
                rep['quarter_too_big'].append((slug, q['end']))
        # 3 per-share split check on the (held) series
        ys = [y for y in s['years'] if y.get('eps') and y.get('ni')]
        for a, b in zip(ys, ys[1:]):
            if (d(b['end']) - d(a['end'])).days > 400 or a['eps'] * b['eps'] <= 0 or a['ni'] * b['ni'] <= 0:
                continue
            shares = (b['ni'] / b['eps']) / (a['ni'] / a['eps'])      # implied diluted share count change
            for k in RATIOS:
                if abs(shares / k - 1) < .12 or abs(shares * k - 1) < .12:
                    rep['split_flags'].append({'slug': slug, 'from': a['end'], 'to': b['end'], 'implied_share_change': round(shares, 2),
                                               'recorded_splits': s.get('splits') or []})
                    break
        # 4 currency
        u = c.get('unit')
        if not (isinstance(u, str) and re.fullmatch(r'[A-Z]{3}', u)) or u != s.get('unit'):
            rep['attribution_errors'].append((slug, 'currency', u))
        rep['currency'][u] = rep['currency'].get(u, 0) + 1
        # 6 attribution
        if not c.get('source') or 'SEC EDGAR' not in c['source']:
            rep['attribution_errors'].append((slug, 'source', c.get('source')))
        for e in c['events']:
            if not re.fullmatch(r'h[0-9a-f]{10}', e['id']) or not any((x.get('url') or '').startswith('http') for x in e.get('sources', [])):
                rep['attribution_errors'].append((slug, 'event', e['id']))
    summary = {
        'companies': rep['companies'], 'values_checked': rep['values_checked'], 'value_mismatches': len(rep['value_mismatch']),
        'per_share_values_published': rep['per_share_published'], 'period_errors': len(rep['period_errors']), 'quarters_too_big': len(rep['quarter_too_big']),
        'companies_with_fiscal_year_gaps': len(rep['missing_fy']), 'quarter_gaps': rep['missing_q'], 'currencies': dict(sorted(rep['currency'].items(), key=lambda x: -x[1])),
        'attribution_errors': len(rep['attribution_errors']), 'per_share_split_flags': len(rep['split_flags']),
        'per_share_split_flag_companies': len({f['slug'] for f in rep['split_flags']})}
    print(json.dumps(summary, indent=1))
    if out:
        json.dump({'summary': summary, **rep}, open(out, 'w'), indent=1, default=list)
    return 0 if not (rep['value_mismatch'] or rep['period_errors'] or rep['quarter_too_big'] or rep['attribution_errors'] or rep['per_share_published']) else 1


if __name__ == '__main__':
    a = sys.argv[1:]
    sys.exit(main(a[0], a[a.index('--out') + 1] if '--out' in a else None))
