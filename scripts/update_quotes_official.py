"""Rebuild assets/quotes.js (the legacy Markets layer) from official sources only (owner 3 Dec 2026).

quotes.js had been frozen since 7 Nov 2026 with Yahoo Finance values. This script writes only entries whose source has
verified reuse rights, and drops everything else, so mock.js leaves those assets out instead of showing stale or sample
prices. Sources:
  - currency pairs: ECB euro foreign exchange reference rates (reuse allowed with the ECB named; crosses calculated by us)
  - WTI, Brent, US natural gas: EIA daily spot prices (US public domain), only when at most 7 days old
  - US 2/10/30-year Treasury yields: Federal Reserve H.15 (DGS2, DGS10, DGS30), read through FRED
  - other 10-year government bond yields: OECD long-term interest rates (CC BY 4.0, monthly), read through FRED
Yield changes are in basis points, as before. Every entry records "src". Run: python3 scripts/update_quotes_official.py
Not investment advice. Reference rates and spot prices are not tradable prices.
"""
import importlib.util
import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = [ROOT / 'assets/quotes.js', ROOT / 'docs/assets/quotes.js']
_spec = importlib.util.spec_from_file_location('update_markets', ROOT / 'scripts/update_markets.py')
um = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(um)

FX = ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'NZDUSD', 'USDCAD', 'EURGBP', 'EURJPY', 'EURCHF', 'GBPJPY', 'USDCNY',
      'USDINR', 'USDKRW', 'USDBRL', 'USDMXN', 'USDZAR', 'USDTRY', 'USDILS', 'USDEGP']
EIA = {'WTI': 'CL=F', 'BRENT': 'BZ=F', 'NG': 'NG=F'}
H15 = {'US02Y': 'DGS2', 'US10Y': 'DGS10', 'US30Y': 'DGS30'}
OECD = {'DE10Y': 'DEU', 'FR10Y': 'FRA', 'IT10Y': 'ITA', 'ES10Y': 'ESP', 'UK10Y': 'GBR', 'JP10Y': 'JPN', 'CA10Y': 'CAN',
        'AU10Y': 'AUS', 'CH10Y': 'CHE', 'KR10Y': 'KOR', 'MX10Y': 'MEX', 'IL10Y': 'ISR', 'ZA10Y': 'ZAF', 'IN10Y': 'IND'}
FRED = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id='
H15_SRC, OECD_SRC = 'Federal Reserve H.15 (via FRED)', 'OECD long-term interest rates (via FRED)'
ISO2 = {'DEU': 'DE', 'FRA': 'FR', 'ITA': 'IT', 'ESP': 'ES', 'GBR': 'GB', 'JPN': 'JP', 'CAN': 'CA', 'AUS': 'AU', 'CHE': 'CH',
        'KOR': 'KR', 'MEX': 'MX', 'ISR': 'IL', 'ZAF': 'ZA', 'IND': 'IN'}


def fred_text(url):
    # FRED stalls on browser-like user agents from scripts; identify plainly instead.
    for i in range(2):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'investedia-data-job/1.0'}), timeout=30).read().decode()
        except Exception:
            time.sleep(1 + i)
    return None


def fred(series):
    rows, start = [], f'{datetime.now(timezone.utc).year - 5}-01-01'
    for line in (fred_text(f'{FRED}{series}&cosd={start}') or '').splitlines()[1:]:
        d, _, v = line.partition(',')
        try:
            rows.append((d, float(v)))
        except ValueError:
            continue  # "." marks a holiday
    return rows


def entry(closes, src, asof, bps=False, freq=None, cur=None):
    c = closes[-48:]
    if len(c) < 2:
        return None
    ch = (lambda a, b: round((a - b) * 100, 1)) if bps else (lambda a, b: round((a / b - 1) * 100, 2))
    e = {'p': round(c[-1], 6), 'd': ch(c[-1], c[-2]), 'w': ch(c[-1], c[-min(6, len(c))]), 'm1': ch(c[-1], c[-min(22, len(c))]),
         'sp': [round(x, 6) for x in c], 'asof': asof, 'src': src,
         't': int(datetime.strptime(asof, '%Y-%m-%d').replace(hour=16, tzinfo=timezone.utc).timestamp())}
    if freq:
        e['freq'] = freq
    if cur:
        e['cur'] = cur
    return e


def build():
    q = {}
    ecb = um.parse_ecb(um.get_text(um.ECB_URL))
    for s in FX:
        r = um.ecb_closes(s, ecb)
        if r:
            q[s] = entry(r[0], um.ECB_SRC, r[1], cur=s[3:])
    for s, sym in EIA.items():
        r = um.eia_closes(sym)
        if r:
            q[s] = entry(r[0], um.EIA_SRC, r[1], cur='USD')
    for s, sid in H15.items():
        rows = fred(sid)
        if rows and (datetime.now(timezone.utc).date() - datetime.strptime(rows[-1][0], '%Y-%m-%d').date()).days <= 10:
            q[s] = entry([v for _, v in rows], H15_SRC, rows[-1][0], bps=True)
    for s, c3 in OECD.items():
        rows = fred(f'IRLTLT01{ISO2[c3]}M156N')
        if rows and (datetime.now(timezone.utc).date() - datetime.strptime(rows[-1][0], '%Y-%m-%d').date()).days <= 120:
            q[s] = entry([v for _, v in rows], OECD_SRC, rows[-1][0], bps=True, freq='monthly')
    return {k: v for k, v in q.items() if v}


def main():
    q = build()
    if len(q) < 20:
        sys.exit(f'only {len(q)} official quotes; keeping the previous file')
    out = 'window.QUOTES=' + json.dumps({'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'profile': 'compliant', 'q': q},
                                        separators=(',', ':')) + ';\n'
    for f in FILES:
        f.write_text(out, encoding='utf-8')
    print(f'quotes.js: {len(q)} official quotes: ' + ', '.join(sorted(q)))


if __name__ == '__main__':
    main()
