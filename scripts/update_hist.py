"""Daily refresh of the chart history files assets/hist/<SYMBOL>.json (owner, 1 Dec 2026: charts stopped on 5 Nov).

Same file format as before: s, src, daily [[unix, open, high, low, close, volume], ... about 1 year],
weekly [... about 5 years], hi52, lo52, perf {1M, 3M, YTD, 1Y, 5Y} in %. Source: Yahoo Finance (one function, fetch()).
Licence profile: INVESTEDIA_LICENCE_PROFILE=compliant (default) does not call Yahoo and holds Yahoo history files
(tools/licensing/apply_profile.py); legacy restores the Yahoo refresh (owner approval required).
Only symbols that already have a history file are refreshed. A file is replaced only when the new data is complete
and newer; if fewer than half refresh, nothing is written. Delayed / end-of-day data. Not investment advice.
"""
import concurrent.futures as cf, json, re, sys, time, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from update_markets import source_symbol, MINOR, UA  # noqa: E402

DIRS = [ROOT / 'assets/hist', ROOT / 'docs/assets/hist']


def strip(s): return re.sub(r'-USD$|=F$|^\^', '', s)


def candidates(name):
    try:  # site code -> Yahoo symbol (DAX -> ^GDAXI, BRENT -> BZ=F, XAU -> GC=F ...)
        pm = json.loads((ROOT / 'assets/globe/price-map.json').read_text(encoding='utf-8')).get('map', {})
        if pm.get(name): return [pm[name]]
    except Exception:
        pass
    try:
        mk = json.loads((ROOT / 'assets/globe/markets.json').read_text(encoding='utf-8'))
        for a in mk.get('assets', mk if isinstance(mk, list) else []):
            if isinstance(a, dict) and a.get('s') and strip(a['s']) == name:
                return [source_symbol(a)]
    except Exception:
        pass
    return [name, name + '-USD', '^' + name, name + '=F']


def fetch(sym, rng, iv):
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval={iv}'
    for i in range(3):
        try:
            r = json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25))['chart']['result'][0]
            q = r['indicators']['quote'][0]; k = MINOR.get(r['meta'].get('currency'), (None, 1))[1]
            rows = [[t, round(o * k, 4), round(h * k, 4), round(l * k, 4), round(c * k, 4), v or 0]
                    for t, o, h, l, c, v in zip(r['timestamp'], q['open'], q['high'], q['low'], q['close'], q['volume'])
                    if None not in (o, h, l, c)]
            return rows
        except Exception:
            time.sleep(1 + 2 * i)
    return None


def pct(rows, days):
    if not rows: return None
    end = rows[-1][0]; base = next((r for r in rows if r[0] >= end - days * 86400), None)
    return round((rows[-1][4] / base[4] - 1) * 100, 2) if base and base[4] else None


def build(name):
    old = json.loads((DIRS[0] / f'{name}.json').read_text(encoding='utf-8'))
    for sym in candidates(name):
        d = fetch(sym, '1y', '1d')
        if not d or len(d) < 20: continue
        w = fetch(sym, '5y', '1wk') or old.get('weekly') or []
        if old.get('daily') and d[-1][0] <= old['daily'][-1][0]: return name, 'current'  # already up to date
        if old.get('daily'):  # same asset? the close on the old file's last day must match within 15% (e.g. BTC the ETF vs BTC-USD)
            ot, oc = old['daily'][-1][0], old['daily'][-1][4]; near = min(d, key=lambda r: abs(r[0] - ot))
            if abs(near[0] - ot) > 4 * 86400 or not oc or abs(near[4] / oc - 1) > .15: continue
        y0 = datetime(datetime.now(timezone.utc).year, 1, 1, tzinfo=timezone.utc).timestamp()
        ytd = next((r for r in d if r[0] >= y0), None)
        out = {'s': old.get('s', name), 'src': 'Yahoo Finance', 'daily': d, 'weekly': w,
               'hi52': round(max(r[2] for r in d), 4), 'lo52': round(min(r[3] for r in d), 4),
               'perf': {'1M': pct(d, 30), '3M': pct(d, 91), 'YTD': round((d[-1][4] / ytd[4] - 1) * 100, 2) if ytd else None,
                        '1Y': pct(d, 365), '5Y': pct(w, 1826)}}
        return name, out
    return name, None


COMPLIANT = __import__('os').environ.get('INVESTEDIA_LICENCE_PROFILE', 'compliant') != 'legacy'


def main():
    if COMPLIANT:  # owner 3 Dec 2026: no Yahoo history in the compliant profile, and no old Yahoo files left published
        import importlib.util
        spec = importlib.util.spec_from_file_location('apply_profile', ROOT / 'tools/licensing/apply_profile.py')
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); m.main(hist_only=True)
        return
    names = sorted(p.stem for p in DIRS[0].glob('*.json'))
    with cf.ThreadPoolExecutor(8) as ex: res = list(ex.map(build, names))
    ok = [(n, o) for n, o in res if isinstance(o, dict)]; cur = sum(1 for n, o in res if o == 'current')
    print(f'refreshed {len(ok)}, already up to date {cur}, failed {len(names) - len(ok) - cur} of {len(names)}')
    if len(ok) + cur < len(names) / 2:
        print('fewer than half refreshed; keeping the previous files'); return
    for n, o in ok:
        txt = json.dumps(o, separators=(',', ':'))
        for d in DIRS:
            d.mkdir(parents=True, exist_ok=True); (d / f'{n}.json').write_text(txt, encoding='utf-8')


if __name__ == '__main__':
    main()
