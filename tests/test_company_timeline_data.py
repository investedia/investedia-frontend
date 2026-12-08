"""Company financial timeline data (assets/charts/companies): owner rules of 4 Dec 2026.

- earnings per share and dividends per share are held (split-adjustment audit): never in the published files;
- annual and quarterly are separate lists; a "quarter" larger than 60% of its own fiscal year is never published;
- every record is dated, periods are in order and unique; every event is a published /history article id;
- the index points every id at a company that exists in its bucket.
"""
import glob
import json
import os
import re
import unittest
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIR = os.path.join(ROOT, 'assets', 'charts', 'companies')


@unittest.skipUnless(os.path.isfile(os.path.join(DIR, 'index.json')), 'company timeline data not built')
class CompanyTimelineData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(os.path.join(DIR, 'index.json'), encoding='utf-8') as f:
            cls.idx = json.load(f)
        cls.recs = {}
        for p in glob.glob(os.path.join(DIR, 'b-*.json')):
            with open(p, encoding='utf-8') as f:
                cls.recs.update(json.load(f))

    def test_per_share_values_are_held(self):
        self.assertEqual(sorted(self.idx['held']), ['dps', 'eps'])
        for slug, c in self.recs.items():
            for p in c['years'] + c['quarters']:
                self.assertFalse({'eps', 'dps'} & set(p), slug)

    def test_periods_ordered_unique_and_separate(self):
        for slug, c in self.recs.items():
            for key in ('years', 'quarters'):
                ends = [p['end'] for p in c[key]]
                self.assertEqual(ends, sorted(set(ends)), f'{slug} {key}')
                for e in ends:
                    date.fromisoformat(e)
            self.assertTrue(all('fy' in y for y in c['years']), slug)
            self.assertTrue(all('fy' not in q for q in c['quarters']), slug)

    def test_no_annual_value_published_as_a_quarter(self):
        for slug, c in self.recs.items():
            for q in c['quarters']:
                fy = next((y for y in c['years'] if 0 <= (date.fromisoformat(y['end']) - date.fromisoformat(q['end'])).days < 370), None)
                if fy and fy.get('rev') and q.get('rev'):
                    self.assertLessEqual(q['rev'], 0.6 * fy['rev'], f'{slug} {q["end"]}')

    def test_events_are_history_articles(self):
        for slug, c in self.recs.items():
            for e in c['events']:
                self.assertRegex(e['id'], r'^h[0-9a-f]{10}$')
                date.fromisoformat(e['d'])

    def test_index_and_buckets(self):
        for i, slug in self.idx['ids'].items():
            b = self.idx['bucket'][slug]
            self.assertTrue(re.fullmatch(r'\d\d', b))
            self.assertIn(slug, self.recs, i)
        self.assertEqual(len(glob.glob(os.path.join(DIR, 'b-*.json'))), 32)


if __name__ == '__main__':
    unittest.main()
