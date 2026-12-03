import json
import tempfile
import unittest
from pathlib import Path
from datetime import timedelta
from scripts.serve import proxy_target, proxy_config, load_config
from scripts.update_news_fallback import refresh_connections, valid_row, timestamp

ROOT=Path(__file__).resolve().parents[1]
class P24(unittest.TestCase):
    def test_proxy_is_only_public_read_routes(self):
        for path in ('/v1/connections?window=48h','/v1/connections','/v1/news','/v1/calendar','/v1/prices?group=all'):
            self.assertEqual(proxy_target(path),'https://api.investedia.com'+path)
        for path in ('/v1/ingest/connections','/v1/status','https://bad.example/v1/news','//bad.example/v1/news','/v1/connections?window=30d','/v1/news?token=abc'):
            self.assertIsNone(proxy_target(path))
        cfg=proxy_config(load_config(),8765)
        self.assertEqual(cfg['apiBaseUrl'],'http://127.0.0.1:8765')
        self.assertEqual(cfg['dataMode'],'worker')
        self.assertFalse(cfg['analyticsEnabled'])
    def test_fallback_keeps_last_good_and_dates(self):
        data=json.loads((ROOT/'assets/globe/connections.json').read_text())
        data['connections']=[c for c in data['connections'] if timestamp(c['published_at']) >= timestamp(data['generated_at'])-timedelta(hours=48)]
        self.assertTrue(valid_row(data['connections'][0]))
        with tempfile.TemporaryDirectory() as tmp:
            a,b=Path(tmp)/'a',Path(tmp)/'b';a.mkdir();b.mkdir()
            # Use a real saved snapshot with rows within its generation window.
            self.assertTrue(refresh_connections([a,b],lambda:data))
            original=(a/'connections.json').read_bytes()
            self.assertEqual(original,(b/'connections.json').read_bytes())
            self.assertEqual(json.loads(original),data)
            for bad in ({}, {**data,'connections':[]},{**data,'connections':[{**data['connections'][0],'confidence':0.1}]}):
                self.assertFalse(refresh_connections([a,b],lambda:bad))
                self.assertEqual((a/'connections.json').read_bytes(),original)
            self.assertFalse(refresh_connections([a,b],lambda:{**data,'generated_at':'2026-01-01T00:00:00Z'}))
            self.assertEqual((a/'connections.json').read_bytes(),original)
if __name__=='__main__':unittest.main()
