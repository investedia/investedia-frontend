"""Every published data file must have a provenance entry in tools/licensing/registry.json (P25, 3 Dec 2026)."""
import fnmatch
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REG = json.loads((ROOT / 'tools/licensing/registry.json').read_text(encoding='utf-8'))
COMMERCIAL = {'cleared', 'conditional', 'restricted', 'own', 'unknown'}
TIER = {'free', 'pro-review', 'hold'}
REQUIRED = {'id', 'files', 'what', 'source', 'licence', 'licence_url', 'attribution', 'commercial', 'tier', 'evidence'}


def published_data_files():
    """Top-level data files the site serves: assets/globe/*.json, its data folders, and the market data scripts."""
    out = [p for p in (ROOT / 'assets/globe').glob('*.json')]
    for d in (ROOT / 'assets/globe').iterdir():
        if d.is_dir():
            first = next((p for p in sorted(d.rglob('*')) if p.is_file()), None)
            if first:
                out.append(first)
    out += [ROOT / f for f in ('assets/quotes.js', 'assets/intraday.json', 'assets/data.js', 'assets/calendar-live.json')
            if (ROOT / f).exists()]
    return sorted(p.relative_to(ROOT).as_posix() for p in out)


class LicensingRegistry(unittest.TestCase):
    def test_entries_are_complete(self):
        ids = [e['id'] for e in REG['entries']]
        self.assertEqual(len(ids), len(set(ids)))
        for e in REG['entries']:
            self.assertTrue(REQUIRED <= e.keys(), e['id'])
            self.assertIn(e['commercial'], COMMERCIAL, e['id'])
            self.assertIn(e['tier'], TIER, e['id'])
            if e['commercial'] in ('restricted', 'unknown'):
                self.assertTrue(e.get('remediation'), f"{e['id']}: restricted/unknown needs a remediation note")

    def test_every_published_file_has_provenance(self):
        globs = [g for e in REG['entries'] for g in e['files']]
        missing = [f for f in published_data_files() if not any(fnmatch.fnmatch(f, g) for g in globs)]
        self.assertEqual(missing, [], 'Add these files to tools/licensing/registry.json')

    def test_ice_series_not_published(self):
        q = (ROOT / 'assets/quotes.js').read_text(encoding='utf-8')
        self.assertNotIn('"USIG"', q)
        self.assertNotIn('"USHY"', q)
        for f in ('assets/hist/USIG.json', 'assets/hist/USHY.json', 'docs/assets/hist/USIG.json', 'docs/assets/hist/USHY.json'):
            self.assertFalse((ROOT / f).exists(), f)


    def test_quotes_are_official_only(self):
        q = (ROOT / 'assets/quotes.js').read_text(encoding='utf-8')
        d = json.loads(q[q.index('{'):q.rindex('}') + 1])
        ok = ('ECB', 'EIA', 'Federal Reserve H.15', 'OECD')
        bad = [k for k, v in d['q'].items() if not str(v.get('src', '')).startswith(ok)]
        self.assertEqual(bad, [], 'quotes.js may only hold official-source entries')

    def test_published_logos_have_licence(self):
        logos = json.loads((ROOT / 'assets/globe/logos.json').read_text(encoding='utf-8'))
        cred = json.loads((ROOT / 'assets/logos/credits.json').read_text(encoding='utf-8'))
        bad = [k for k, v in logos.items() if v.startswith('../logos/co/') and Path(v).stem not in cred]
        self.assertEqual(bad, [], 'company logos without a recorded licence must not be linked')

    def test_no_generated_market_data(self):
        mock = (ROOT / 'assets/js/mock.js').read_text(encoding='utf-8')
        self.assertIn('series: noData, ohlc: noData', mock)
        self.assertNotIn('a.spark = series(', mock)
        for f in ('src/pages/markets/stocks.html', 'src/pages/tools/compare.html', 'src/pages/news/article.html',
                  'src/pages/news/analysis-article.html', 'src/pages/account/dashboard.html'):
            self.assertNotRegex((ROOT / f).read_text(encoding='utf-8'), r'M\.(series|ohlc)\(', f)


if __name__ == '__main__':
    unittest.main()
