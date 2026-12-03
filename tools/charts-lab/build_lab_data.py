"""Charts lab data (prototype only, labs/charts-lab/data). Real, verified sources only; nothing is interpolated or invented.

Sources
- SEC EDGAR XBRL company facts + submissions (US government work, public domain): revenue, net income, diluted EPS,
  dividends per share, buybacks; 8-K filing dates by item (2.02 results, 2.01 completed acquisitions/disposals, 1.01 agreements).
- World Bank WDI (CC BY 4.0): annual GDP growth, inflation, unemployment, GDP (current US$).
- BIS (free reuse with attribution, bis.org/terms_statistics.htm): central bank policy rates, daily and monthly as published;
  USD exchange rates, daily and monthly as published.
- Investedia article archive (assets/globe/library-days, our own summaries): per-day counts and per-year headline shards.
- Historical Explorer event list (assets/research/events.json on the release branch): copied for event labels.

Usage: python3 tools/charts-lab/build_lab_data.py [--skip-net]
"""
import csv, gzip, io, json, os, subprocess, sys, time, urllib.request
from collections import defaultdict
from datetime import date, datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'labs', 'charts-lab', 'data')
UA = 'Investedia charts research prototype (contact: see investedia.com/contact)'
NOW = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%MZ')


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(req, timeout=60) as r:
                b = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    b = gzip.decompress(b)
                return b
        except Exception as e:  # noqa
            if i == tries - 1:
                raise
            time.sleep(1.5 * (i + 1))


def dump(name, obj):
    p = os.path.join(OUT, name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote', name, os.path.getsize(p) // 1024, 'KB')


# ---------------------------------------------------------------- SEC
COMPANIES = [
    ('apple', 'Apple', 320193, 'AAPL'),
    ('microsoft', 'Microsoft', 789019, 'MSFT'),
    ('nvidia', 'NVIDIA', 1045810, 'NVDA'),
    ('exxon-mobil', 'Exxon Mobil', 34088, 'XOM'),
    ('coca-cola', 'Coca-Cola', 21344, 'KO'),
]
TAGS = {
    'rev': ['RevenueFromContractWithCustomerExcludingAssessedTax', 'Revenues', 'SalesRevenueNet',
            'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueGoodsNet'],
    'ni': ['NetIncomeLoss'],
    'eps': ['EarningsPerShareDiluted'],
    'dps': ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid'],
    'bb': ['PaymentsForRepurchaseOfCommonStock'],
}
ITEM_KIND = {'2.02': 'results', '2.01': 'acquisition', '1.01': 'agreement', '5.02': 'leadership', '7.01': 'disclosure'}


def days(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def sec_series(facts):
    g = facts.get('facts', {}).get('us-gaap', {})
    out = {}
    for key, tags in TAGS.items():
        per = {}  # (start,end) -> (filed, val, tag)
        for prio, tag in enumerate(tags):
            units = g.get(tag, {}).get('units', {})
            for unit, rows in units.items():
                for r in rows:
                    if r.get('form') not in ('10-K', '10-Q', '10-K/A', '10-Q/A') or 'start' not in r:
                        continue
                    d = days(r['start'], r['end'])
                    kind = 'a' if 350 <= d <= 380 else 'q' if 80 <= d <= 100 else None
                    if not kind:
                        continue
                    k = (kind, r['end'])
                    cand = (-prio, r['filed'], r['val'], tag, unit, r.get('accn'))
                    # prefer the higher-priority tag; within it, the most recently filed value (restatements, splits)
                    if k not in per or cand[:2] > per[k][:2]:
                        per[k] = cand
        out[key] = per
    res = {'a': {}, 'q': {}}
    for key, per in out.items():
        for (kind, end), c in per.items():
            res[kind].setdefault(end, {})[key] = c[2]
            res[kind][end].setdefault('_src', {})[key] = {'tag': c[3], 'unit': c[4], 'filed': c[1], 'accn': c[5]}
    rows = {}
    for kind in ('a', 'q'):
        L = []
        for end in sorted(res[kind]):
            r = res[kind][end]
            if r.get('rev') is None and r.get('ni') is None:
                continue
            L.append({'end': end, **{k: r.get(k) for k in TAGS}, 'filed': max(v['filed'] for v in r['_src'].values())})
        rows[kind] = L
    return rows


def sec():
    out = {}
    for slug, name, cik, tk in COMPANIES:
        c10 = f'{cik:010d}'
        facts = json.loads(get(f'https://data.sec.gov/api/xbrl/companyfacts/CIK{c10}.json'))
        time.sleep(0.3)
        sub = json.loads(get(f'https://data.sec.gov/submissions/CIK{c10}.json'))
        time.sleep(0.3)
        ser = sec_series(facts)
        rec = sub['filings']['recent']
        ev = []
        for i, form in enumerate(rec['form']):
            fd = rec['filingDate'][i]
            acc = rec['accessionNumber'][i].replace('-', '')
            url = f'https://www.sec.gov/Archives/edgar/data/{cik}/{acc}/{rec["primaryDocument"][i]}'
            if form == '8-K':
                items = [x.strip() for x in (rec.get('items', [''] * len(rec['form']))[i] or '').split(',') if x.strip()]
                for it in items:
                    if it in ITEM_KIND:
                        ev.append({'d': fd, 'k': ITEM_KIND[it], 'item': it, 'form': form, 'url': url})
            elif form in ('10-K', '10-Q'):
                ev.append({'d': fd, 'k': 'report', 'form': form, 'period': rec['reportDate'][i], 'url': url})
        out[slug] = {'name': name, 'ticker': tk, 'cik': cik, 'fy_end': sub.get('fiscalYearEnd'), 'currency': 'USD',
                     'annual': ser['a'], 'quarterly': ser['q'], 'filings': sorted(ev, key=lambda e: e['d'])}
        print(slug, len(ser['a']), 'annual', len(ser['q']), 'quarterly', len(ev), 'filings')
    dump('sec.json', {'source': 'SEC EDGAR XBRL company facts and submissions', 'source_url': 'https://www.sec.gov/edgar',
                      'license': 'US government work (public domain)', 'retrieved': NOW,
                      'note': 'Values as most recently reported (later filings carry restatements and split adjustments). '
                              'Fiscal periods as defined by each company. Quarterly = three-month periods from 10-Q/10-K.',
                      'companies': out})


# ---------------------------------------------------------------- World Bank
WB = {'growth': ('NY.GDP.MKTP.KD.ZG', 'GDP growth', '% per year'), 'infl': ('FP.CPI.TOTL.ZG', 'Inflation (CPI)', '% per year'),
      'unemp': ('SL.UEM.TOTL.ZS', 'Unemployment', '% of labour force'), 'gdp': ('NY.GDP.MKTP.CD', 'GDP', 'current US$')}
COUNTRIES = {'US': 'United States', 'DE': 'Germany', 'JP': 'Japan', 'CN': 'China', 'GB': 'United Kingdom', 'IN': 'India',
             'BR': 'Brazil', 'FR': 'France', 'UA': 'Ukraine', 'RU': 'Russia'}


def worldbank():
    out = {}
    for iso in COUNTRIES:
        out[iso] = {}
        for k, (code, _, _) in WB.items():
            j = json.loads(get(f'https://api.worldbank.org/v2/country/{iso}/indicator/{code}?format=json&per_page=200&date=1980:2026'))
            vals = sorted([[int(r['date']), r['value']] for r in (j[1] or []) if r['value'] is not None])
            out[iso][k] = vals
            time.sleep(0.15)
        print('WB', iso, {k: len(v) for k, v in out[iso].items()})
    dump('worldbank.json', {'source': 'World Bank, World Development Indicators', 'source_url': 'https://data.worldbank.org',
                            'license': 'CC BY 4.0', 'retrieved': NOW, 'frequency': 'annual',
                            'indicators': {k: {'code': v[0], 'name': v[1], 'unit': v[2]} for k, v in WB.items()},
                            'countries': COUNTRIES, 'data': out})


# ---------------------------------------------------------------- BIS
POL = {'US': 'United States (Fed)', 'XM': 'Euro area (ECB)', 'GB': 'United Kingdom (BoE)', 'JP': 'Japan (BoJ)',
       'CH': 'Switzerland (SNB)', 'BR': 'Brazil (BCB)', 'IN': 'India (RBI)', 'CN': 'China (PBoC)'}
FX = {'XM': ('EUR', 'Euro'), 'JP': ('JPY', 'Japanese yen'), 'GB': ('GBP', 'Pound sterling'), 'CH': ('CHF', 'Swiss franc'),
      'CN': ('CNY', 'Chinese yuan'), 'BR': ('BRL', 'Brazilian real')}


def bis_csv(flow, key, start):
    b = get(f'https://stats.bis.org/api/v2/data/dataflow/BIS/{flow}/1.0/{key}?format=csv&startPeriod={start}')
    rows = list(csv.DictReader(io.StringIO(b.decode('utf-8'))))
    pts = []
    for r in rows:
        v = r.get('OBS_VALUE')
        if v in (None, '', 'NaN'):
            continue
        pts.append([r['TIME_PERIOD'], round(float(v), 6)])
    return pts, (rows[0].get('TITLE') or rows[0].get('TITLE_TS') or '').strip() if rows else ''


def bis():
    pol = {}
    for c, n in POL.items():
        d, t = bis_csv('WS_CBPOL', f'D.{c}', '1990-01-01')
        m, _ = bis_csv('WS_CBPOL', f'M.{c}', '1980-01')
        pol[c] = {'name': n, 'title': t, 'daily': d, 'monthly': m}
        print('BIS pol', c, len(d), len(m))
        time.sleep(0.3)
    fx = {}
    for c, (code, n) in FX.items():
        d, t = bis_csv('WS_XRU', f'D.{c}.{code}.A', '2000-01-01')
        m, _ = bis_csv('WS_XRU', f'M.{c}.{code}.A', '1990-01')
        fx[code] = {'name': n, 'title': t, 'daily': d, 'monthly': m, 'unit': f'{code} per US dollar'}
        print('BIS fx', code, len(d), len(m))
        time.sleep(0.3)
    dump('bis.json', {'source': 'BIS Data Portal (central bank policy rates; US dollar exchange rates)',
                      'source_url': 'https://data.bis.org', 'license': 'Free reuse with attribution (BIS terms of use for statistics)',
                      'retrieved': NOW, 'policy': pol, 'fx': fx})


# ---------------------------------------------------------------- Archive (our own articles)
def archive():
    src = os.path.join(ROOT, 'assets', 'globe', 'library-days')
    days_ = {}
    shards = defaultdict(list)
    tick = defaultdict(list)  # company ticker -> [date,id,headline,type]
    wanted = {tk for *_, tk in COMPANIES}
    types, countries, cats = defaultdict(int), defaultdict(int), defaultdict(int)
    for fn in sorted(os.listdir(src)):
        if not fn[:4].isdigit():
            continue
        d = fn[:10]
        j = json.load(open(os.path.join(src, fn), encoding='utf-8'))
        arts = list(j.values()) if isinstance(j, dict) else j
        cnt = defaultdict(int)
        for a in arts:
            t = a.get('event_type') or 'other'
            co = (a.get('location') or {}).get('country') or ''
            cnt['n'] += 1
            cnt['t:' + t] += 1
            if co:
                cnt['c:' + co] += 1
            cat = a.get('category') or ''
            if cat:
                cnt['k:' + cat] += 1
                cats[cat] += 1
            types[t] += 1
            countries[co] += 1
            for e in a.get('entities') or []:
                tk = (e.get('ticker') or '').upper()
                if tk in wanted:
                    tick[tk].append([d, a['id'], a['headline'], t, a.get('importance') or 1])
        days_[d] = dict(cnt)
        arts.sort(key=lambda a: -(a.get('importance') or 0))
        for a in arts[:14]:
            shards[d[:4]].append([d, a['id'], a['headline'], a.get('event_type') or 'other', (a.get('location') or {}).get('country') or '',
                                  a.get('importance') or 1, a.get('category') or ''])
    dump('archive/days.json', {'source': 'Investedia article archive (own summaries)', 'built': NOW, 'days': days_,
                               'types': dict(sorted(types.items(), key=lambda x: -x[1])),
                               'countries': dict(sorted(countries.items(), key=lambda x: -x[1])[:60]),
                               'categories': dict(sorted(cats.items(), key=lambda x: -x[1])[:14])})
    for y, L in shards.items():
        dump(f'archive/{y}.json', L)
    dump('archive/companies.json', dict(tick))


def events():
    raw = subprocess.run(['git', 'show', 'claude/compassionate-franklin-95uc5y:assets/research/events.json'], cwd=ROOT,
                         capture_output=True, check=True).stdout
    e = json.loads(raw)
    keep = [{k: x.get(k) for k in ('id', 'title', 'date', 'type', 'family', 'desc', 'n_articles', 'countries', 'companies')} for x in e['events']]
    dump('events.json', {'source': 'Investedia Historical Explorer (coverage from our archive)', 'events': keep})




def split():
    """Split bis.json into a small monthly index + lazily loaded daily files; columnar archive day index."""
    from datetime import date as _d
    ep = lambda s: (_d.fromisoformat(s) - _d(1970, 1, 1)).days
    b = json.load(open(os.path.join(OUT, 'bis.json'), encoding='utf-8'))
    idx = {k: b[k] for k in ('source', 'source_url', 'license', 'retrieved')}
    idx['policy'], idx['fx'] = {}, {}
    for c, s in b['policy'].items():
        # policy rates are step series: store each change point only (lossless: a value holds until the next change)
        ch, last = [], None
        for d, v in s['daily']:
            if v != last:
                ch.append([ep(d), v]); last = v
        tail = ep(s['daily'][-1][0]) if s['daily'] else None
        dump(f'bis/pol-{c}.json', {'changes': ch, 'last_day': tail, 'first_day': ep(s['daily'][0][0]) if s['daily'] else None})
        idx['policy'][c] = {'name': s['name'], 'title': s['title'], 'monthly': [[m[0], m[1]] for m in s['monthly']], 'daily_n': len(s['daily'])}
    for c, s in b['fx'].items():
        dump(f'bis/fx-{c}.json', {'t0': ep(s['daily'][0][0]), 't': [ep(d) - ep(s['daily'][0][0]) for d, _ in s['daily']], 'v': [v for _, v in s['daily']]})
        idx['fx'][c] = {'name': s['name'], 'title': s['title'], 'unit': s['unit'], 'monthly': s['monthly'], 'daily_n': len(s['daily'])}
    dump('bis/index.json', idx)
    os.remove(os.path.join(OUT, 'bis.json'))
    a = json.load(open(os.path.join(OUT, 'archive', 'days.json'), encoding='utf-8'))
    D = sorted(a['days']); types = list(a['types'])[:12]; countries = list(a['countries'])[:40]
    col = {'source': a['source'], 'built': a['built'], 'd0': ep(D[0]), 'd': [ep(x) - ep(D[0]) for x in D], 'n': [a['days'][x].get('n', 0) for x in D],
           'types': types, 'countries': [c for c in countries if c],
           'byType': [[a['days'][x].get('t:' + t, 0) for x in D] for t in types],
           'byCountry': [[a['days'][x].get('c:' + c, 0) for x in D] for c in countries if c],
           'categories': list(a['categories']), 'byCategory': [[a['days'][x].get('k:' + k, 0) for x in D] for k in a['categories']]}
    dump('archive/days.json', col)

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:]
    for f in (sec, worldbank, bis, archive, events, split):
        if not only or f.__name__ in only:
            f()
