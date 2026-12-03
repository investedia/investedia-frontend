"""Daily refresh of assets/globe/markets.json (price, day and week change, one-month sparkline) for the globe,
Markets panel, watchlist and Briefing. Owner approved 18 Nov 2026 ("do 1"): keep Yahoo Finance for now, swap later.

Source is in ONE place (fetch_yahoo); to switch provider, replace that function. Assets the source fails to return keep
their last values. If fewer than half refresh, nothing is written (the site keeps the previous day).
Not licensed for redistribution: the site shows delayed/end-of-day figures and says so. Not investment advice.

Official sources first (P25, 3 Dec 2026): currency pairs the ECB publishes come from the ECB euro foreign exchange
reference rates (free reuse with the ECB named; daily reference rates, not tradable prices; crosses are calculated by
Investedia), and WTI, Brent and Henry Hub come from EIA daily spot prices (US public domain) when EIA's latest value is
at most 7 days old. Everything else still comes from Yahoo Finance until a licensed vendor is chosen. Every asset records
its source in "src" (and "src_date" for official values). Set INVESTEDIA_OFFICIAL_SOURCES=0 to go back to Yahoo only.
Licence profile (owner 3 Dec 2026): INVESTEDIA_LICENCE_PROFILE=compliant (default) never calls a held feed. Assets
whose only source is held are written with p=null, an empty sparkline and "held": "licence", so the site shows
"Data unavailable" while the asset, its profile, news and history pages stay. No silent fallback: in the compliant
profile an asset whose official source fails is also blanked, never filled from a held feed or left with old values.
INVESTEDIA_LICENCE_PROFILE=legacy restores the 18 Nov behaviour (Yahoo fallback). Held feeds and single assets can be
switched with INVESTEDIA_HELD_FEEDS (comma list, default "Yahoo Finance") and INVESTEDIA_HELD_SYMBOLS (comma list).
This file must stay self-contained: the Cloudflare data job copies only this script and data/registry.json.
"""
import os
import re
import collections
import concurrent.futures as cf
import json
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = [ROOT / 'assets/globe/markets.json', ROOT / 'docs/assets/globe/markets.json']
UA = {'User-Agent': 'Mozilla/5.0'}
MINOR = {'GBp': ('GBP', .01), 'GBX': ('GBP', .01), 'ZAc': ('ZAR', .01), 'USX': ('USD', .01), 'ILA': ('ILS', .01), 'KWF': ('KWD', .001)}


def listing():
    """Globe symbol -> verified Yahoo symbol for stocks whose site code is not a Yahoo symbol (MC = LVMH -> MC.PA)."""
    try:
        reg = json.loads((ROOT / 'data/registry.json').read_text(encoding='utf-8'))['assets']
        return {a['globe_symbol']: a['px'] for a in reg.values() if a.get('globe_symbol') and a.get('px')}
    except Exception:
        return {}


LISTING = listing()


def source_symbol(a):
    if a['t'] == 'stocks' and a['s'] in LISTING:
        return LISTING[a['s']]
    if a['t'] == 'fx':
        return a['s'] if a['s'].endswith('=X') else a['s'] + '=X'
    if a['t'] == 'crypto':
        return a['s'] if a['s'].endswith('-USD') else a['s'] + '-USD'
    return a['s']


def fetch_yahoo(sym):
    """Daily closes for one month, last value = latest price; (closes, currency) or None."""
    for i in range(2):
        try:
            url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1mo&interval=1d'
            r = json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20))['chart']['result'][0]
            c = [x for x in r['indicators']['quote'][0]['close'] if x is not None]
            live = r['meta'].get('regularMarketPrice')
            if live and c:
                c[-1] = live
            cur = r['meta'].get('currency')
            if cur in MINOR:
                cur, k = MINOR[cur]
                c = [x * k for x in c]
            if len(c) >= 6 and c[-1]:
                return c, cur
        except Exception:
            time.sleep(1 + i)
    return None


OFFICIAL = os.environ.get('INVESTEDIA_OFFICIAL_SOURCES', '1') != '0'
ECB_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml'
ECB_SRC = 'ECB euro reference rate'
# Yahoo futures symbol -> EIA daily spot table (US public domain). Spot, not front-month futures: labelled as such.
EIA = {'CL=F': 'https://www.eia.gov/dnav/pet/hist/RWTCD.htm', 'BZ=F': 'https://www.eia.gov/dnav/pet/hist/RBRTED.htm',
       'NG=F': 'https://www.eia.gov/dnav/ng/hist/rngwhhdD.htm'}
EIA_SRC = 'EIA daily spot price'
EIA_MAX_AGE_DAYS = 7
MONTHS = {m: i for i, m in enumerate(('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'), 1)}


def get_text(url, encoding='utf-8'):
    for i in range(2):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30).read().decode(encoding, 'replace')
        except Exception:
            time.sleep(1 + i)
    return None


def parse_ecb(xml):
    """ECB history XML -> {date: {currency: units per 1 EUR}} with EUR = 1."""
    out = {}
    for day, body in re.findall(r"<Cube time=['\"](\d{4}-\d{2}-\d{2})['\"]>(.*?)</Cube>", xml or '', re.S):
        rates = {c: float(r) for c, r in re.findall(r"currency=['\"]([A-Z]{3})['\"]\s+rate=['\"]([0-9.]+)['\"]", body)}
        if rates:
            rates['EUR'] = 1.0
            out[day] = rates
    return out


def ecb_closes(pair, table):
    """'EURUSD' / 'USDJPY' / 'GBPUSD' ... -> (oldest-first closes, last date) from ECB rates, or None."""
    if not re.fullmatch(r'[A-Z]{6}', pair or ''):
        return None
    base, quote = pair[:3], pair[3:]
    days = [d for d in sorted(table) if base in table[d] and quote in table[d]]
    if len(days) < 6:
        return None
    return [table[d][quote] / table[d][base] for d in days][-23:], days[-1]


def parse_eia(html):
    """EIA daily history table (weeks Mon-Fri) -> oldest-first [(YYYY-MM-DD, value)]."""
    from datetime import date, timedelta
    pts = []
    for row in re.findall(r"<tr>\s*<td class='B6'>(.*?)</tr>", html or '', re.S):
        m = re.search(r'(\d{4})\s+([A-Z][a-z]{2})-\s*(\d{1,2})', row)
        if not m:
            continue
        start = date(int(m.group(1)), MONTHS[m.group(2)], int(m.group(3)))
        cells = re.findall(r"<td class='B3'>\s*([^<]*?)\s*</td>", row)
        for i, v in enumerate(cells[:5]):
            try:
                pts.append(((start + timedelta(days=i)).isoformat(), float(v)))
            except ValueError:
                continue  # holiday or not yet reported
    return pts


def eia_closes(sym, now=None):
    pts = parse_eia(get_text(EIA[sym], 'latin-1'))
    if len(pts) < 6:
        return None
    now = now or datetime.now(timezone.utc)
    age = (now.date() - datetime.strptime(pts[-1][0], '%Y-%m-%d').date()).days
    if age > EIA_MAX_AGE_DAYS:
        return None  # too old: keep the existing source for this asset
    return [v for _, v in pts][-23:], pts[-1][0]


def official(a, ecb):
    """(closes, currency, src, src_date) from an official source, or None to use the default source."""
    if not OFFICIAL:
        return None
    if a['t'] == 'fx' and ecb:
        r = ecb_closes(a['s'].removesuffix('=X'), ecb)
        if r:
            return r[0], a['s'].removesuffix('=X')[3:], ECB_SRC, r[1]
    if a['t'] == 'cmd' and a['s'] in EIA:
        r = eia_closes(a['s'])
        if r:
            return r[0], 'USD', EIA_SRC, r[1]
    return None


PROFILE = os.environ.get('INVESTEDIA_LICENCE_PROFILE', 'compliant')
COMPLIANT = PROFILE != 'legacy'
HELD_FEEDS = {x.strip() for x in os.environ.get('INVESTEDIA_HELD_FEEDS', 'Yahoo Finance').split(',') if x.strip()} if COMPLIANT else set()
HELD_SYMBOLS = {x.strip() for x in os.environ.get('INVESTEDIA_HELD_SYMBOLS', '').split(',') if x.strip()}


def fetch(a, ecb):
    if a['s'] in HELD_SYMBOLS:
        return None
    o = official(a, ecb)
    if o:
        return o
    if 'Yahoo Finance' in HELD_FEEDS:
        return None  # compliant profile: never fall back to a held feed
    r = fetch_yahoo(source_symbol(a))
    return (r[0], r[1], 'Yahoo Finance', None) if r else None


def blank(a):
    """Data unavailable: keep the asset (profile, news, history pages) but publish no price."""
    for k in ('p', 'd', 'w'):
        a[k] = None
    a['sp'] = []
    a['held'] = 'licence'
    a.pop('src', None)
    a.pop('src_date', None)


def main():
    data = json.loads(FILES[0].read_text(encoding='utf-8'))
    assets = data['assets']
    with cf.ThreadPoolExecutor(12) as ex:
        ecb = parse_ecb(get_text(ECB_URL)) if OFFICIAL else {}
        res = list(ex.map(lambda a: fetch(a, ecb), assets))
    ok = 0
    for a, rc in zip(assets, res):
        if not rc:
            if COMPLIANT:
                blank(a)
            continue
        a.pop('held', None)
        c, cur, src, src_date = rc
        a['src'] = src
        if src_date:
            a['src_date'] = src_date
        else:
            a.pop('src_date', None)
        if cur:
            a['cur'] = cur
        sign = -1 if a.get('inv') else 1
        a['p'] = round(c[-1], 6)
        a['d'] = round(sign * (c[-1] / c[-2] - 1) * 100, 2)
        a['w'] = round(sign * (c[-1] / c[-6] - 1) * 100, 2)
        a['sp'] = [round(x, 6) for x in c[-22:]]
        ok += 1
    print(f'markets: {ok}/{len(assets)} assets refreshed; official: ' + ', '.join(f'{s} {n}' for s, n in sorted(collections.Counter(a.get('src') for a in assets if a.get('src') not in (None, 'Yahoo Finance')).items())))
    held = sum(1 for a in assets if a.get('held'))
    print(f'licence profile: {PROFILE}; {held} assets published as "Data unavailable"')
    # compliant: ECB alone gives ~93 pairs, so fewer than 45 means the official sources failed
    if (ok < len(assets) * .5) if not COMPLIANT else (ok < 45):
        raise SystemExit('Too many failures; keeping the previous data')
    data['asof'] = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    out = json.dumps(data, separators=(',', ':'), ensure_ascii=False)
    for f in FILES:
        f.write_text(out, encoding='utf-8')


if __name__ == '__main__':
    main()
