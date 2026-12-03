"""P25: official sources in scripts/update_markets.py (ECB reference rates, EIA spot). Offline: saved samples only."""
import importlib.util
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / 'tests/fixtures/official'
spec = importlib.util.spec_from_file_location('update_markets', ROOT / 'scripts/update_markets.py')
um = importlib.util.module_from_spec(spec)
spec.loader.exec_module(um)


class OfficialSources(unittest.TestCase):
    def setUp(self):
        self.ecb = um.parse_ecb((FIX / 'ecb-hist-sample.xml').read_text(encoding='utf-8'))
        self.eia = (FIX / 'eia-rwtc-sample.html').read_text(encoding='latin-1')

    def test_ecb_parse_and_pairs(self):
        self.assertGreaterEqual(len(self.ecb), 6)
        day = max(self.ecb)
        closes, last = um.ecb_closes('EURUSD', self.ecb)
        self.assertEqual(last, day)
        self.assertAlmostEqual(closes[-1], self.ecb[day]['USD'])
        jpy, _ = um.ecb_closes('USDJPY', self.ecb)
        self.assertAlmostEqual(jpy[-1], self.ecb[day]['JPY'] / self.ecb[day]['USD'])
        gbp, _ = um.ecb_closes('GBPUSD', self.ecb)
        self.assertAlmostEqual(gbp[-1], self.ecb[day]['USD'] / self.ecb[day]['GBP'])
        self.assertIsNone(um.ecb_closes('USDNGN', self.ecb))  # not published by the ECB -> default source
        self.assertIsNone(um.ecb_closes('GC=F', self.ecb))

    def test_eia_parse(self):
        pts = um.parse_eia(self.eia)
        self.assertGreaterEqual(len(pts), 6)
        self.assertEqual(pts, sorted(pts))
        self.assertTrue(all(isinstance(v, float) and v > 0 for _, v in pts))

    def test_eia_freshness_gate(self):
        last = datetime.strptime(um.parse_eia(self.eia)[-1][0], '%Y-%m-%d').replace(tzinfo=timezone.utc)
        with mock.patch.object(um, 'get_text', return_value=self.eia):
            self.assertIsNotNone(um.eia_closes('CL=F', now=last))
            from datetime import timedelta
            self.assertIsNone(um.eia_closes('CL=F', now=last + timedelta(days=um.EIA_MAX_AGE_DAYS + 1)))

    def test_fetch_labels_sources_and_falls_back(self):
        with mock.patch.object(um, 'fetch_yahoo', return_value=([1.0] * 22, 'USD')):
            o = um.fetch({'s': 'EURUSD', 't': 'fx'}, self.ecb)
            self.assertEqual((o[2], o[3]), (um.ECB_SRC, max(self.ecb)))
            self.assertEqual(o[1], 'USD')
            # compliant profile (default): no silent fallback to a held feed
            self.assertIsNone(um.fetch({'s': 'USDNGN', 't': 'fx'}, self.ecb))
            with mock.patch.object(um, 'OFFICIAL', False):
                self.assertIsNone(um.fetch({'s': 'EURUSD', 't': 'fx'}, self.ecb))
            # legacy profile: the old Yahoo fallback
            with mock.patch.object(um, 'HELD_FEEDS', set()):
                o = um.fetch({'s': 'USDNGN', 't': 'fx'}, self.ecb)
                self.assertEqual((o[2], o[3]), ('Yahoo Finance', None))
            # single asset held
            with mock.patch.object(um, 'HELD_SYMBOLS', {'EURUSD'}):
                self.assertIsNone(um.fetch({'s': 'EURUSD', 't': 'fx'}, self.ecb))

    def test_blank_keeps_asset_without_price(self):
        a = {'s': 'AAPL', 't': 'stocks', 'n': 'Apple', 'p': 1.0, 'd': 1.0, 'w': 1.0, 'sp': [1, 2], 'src': 'Yahoo Finance'}
        um.blank(a)
        self.assertEqual((a['p'], a['d'], a['w'], a['sp'], a['held']), (None, None, None, [], 'licence'))
        self.assertEqual(a['n'], 'Apple')
        self.assertNotIn('src', a)

    def test_script_stays_self_contained(self):
        src = (ROOT / 'scripts/update_markets.py').read_text(encoding='utf-8')
        self.assertNotIn('from scripts', src)
        self.assertNotRegex(src, r'(?m)^(from|import) (fx_ecb|runtime_config|official)')


if __name__ == '__main__':
    unittest.main()
