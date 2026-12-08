"""Apply the compliant licence profile to published market-data files (owner 3 Dec 2026). Re-runnable, reversible:
the legacy jobs (INVESTEDIA_LICENCE_PROFILE=legacy) rebuild the held data, and git keeps the previous versions.

  assets/hist/<SYM>.json        Yahoo-sourced history -> {"s", "held": "licence", "daily": [], "weekly": []}
                                (FRED-sourced history is kept). The asset page then shows "Data unavailable".
  assets/intraday.json          Yahoo intraday bars -> empty, marked held.
  assets/globe/news-prices.json entries not from FRED -> p/d/w null, empty sparkline, "held": "licence".
Each file is written to assets/ and docs/assets/. Run: python3 tools/licensing/apply_profile.py [--hist-only]"""
import json
from datetime import datetime, timezone
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
HELD_SRC = ('Yahoo',)


def write(rel, obj, compact=True):
    txt = json.dumps(obj, separators=(',', ':'), ensure_ascii=False) if compact else json.dumps(obj, indent=1)
    for base in (ROOT, ROOT / 'docs'):
        p = base / rel
        if p.parent.is_dir():
            p.write_text(txt, encoding='utf-8')


def main(hist_only=False):
    n_hist = 0
    for p in sorted((ROOT / 'assets/hist').glob('*.json')):
        h = json.loads(p.read_text(encoding='utf-8'))
        if str(h.get('src', '')).startswith(HELD_SRC) or (h.get('held') and not h.get('daily')):
            write(f'assets/hist/{p.name}', {'s': h.get('s', p.stem), 'held': 'licence', 'daily': [], 'weekly': []})
            n_hist += 1
    if hist_only:
        print(json.dumps({'hist_held': n_hist})); return
    write('assets/intraday.json', {'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'), 'held': 'licence', 's': {}})
    np = json.loads((ROOT / 'assets/globe/news-prices.json').read_text(encoding='utf-8'))
    n_np = 0
    for k, a in np.get('assets', {}).items():
        if not k.startswith('FRED:'):
            a.update({'p': None, 'd': None, 'w': None, 'sp': [], 'held': 'licence'})
            n_np += 1
    write('assets/globe/news-prices.json', np)
    print(json.dumps({'hist_held': n_hist, 'news_prices_held': n_np, 'intraday': 'held'}))


if __name__ == '__main__':
    import sys
    main('--hist-only' in sys.argv)
