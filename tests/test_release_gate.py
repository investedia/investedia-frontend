import copy
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
import release_gate as g  # noqa: E402


class ReleaseGateTest(unittest.TestCase):
    def setUp(self):
        self.ledger = g.load()

    def test_committed_ledger_is_valid(self):
        self.assertEqual(g.ledger_errors(self.ledger), [])

    def test_restricted_data_stays_held(self):
        held = {b['id'] for b in self.ledger['batches'] if b.get('hold')}
        self.assertIn('historical/brazil-cvm', held)
        self.assertIn('company/descriptions-wikipedia', held)

    def test_hold_cannot_be_published(self):
        led = copy.deepcopy(self.ledger)
        g.find(led, 'historical/brazil-cvm').update(status='published', approved_by='x', approved_at='2026-12-03')
        self.assertTrue(any('on hold' in e for e in g.ledger_errors(led)))

    def test_publish_needs_approver(self):
        led = copy.deepcopy(self.ledger)
        b = g.find(led, 'historical/batch-2-wto')
        b['status'] = 'published'; b.pop('approved_by', None); b.pop('approved_at', None)
        self.assertTrue(any('without approved_by' in e for e in g.ledger_errors(led)))

    def _site(self, rows, extra=None):
        d = tempfile.mkdtemp()
        os.makedirs(os.path.join(d, 'assets', 'history'))
        with open(os.path.join(d, 'assets', 'history', '2016.json'), 'w') as f:
            json.dump({'rows': rows}, f)
        if extra:
            os.makedirs(os.path.join(d, extra))
        return d

    def test_unpublished_or_rolled_back_rows_block_deploy(self):
        led = copy.deepcopy(self.ledger)
        g.find(led, 'historical/batch-2-wto').update(status='published', approved_by='owner', approved_at='2026-12-05')
        ok = self._site([{'id': 'h1', 'batch': 'historical/batch-2-wto', 'published': True}])
        self.assertEqual(g.site_errors(led, ok), [])
        draft = self._site([{'id': 'h2', 'batch': 'historical/batch-2-wto', 'published': False}])
        self.assertTrue(g.site_errors(led, draft))
        g.find(led, 'historical/batch-2-wto').update(status='rolled_back')
        self.assertTrue(g.site_errors(led, ok))

    def test_licence_holds_block_history_and_library_outputs(self):
        holds = {'held_draft_ids': {'test-held-draft': 'licence'}, 'held_series': ['TEST.SERIES']}
        article_id, = g.held_history_ids(holds)
        site = self._site([{'indicator': 'TEST.SERIES'}], extra='assets/library')
        (Path(site) / 'assets/library/records.json').write_text(
            json.dumps({'url': '/history?id=' + article_id}), encoding='utf-8')
        errors = g.site_errors(self.ledger, site, holds)
        self.assertTrue(any('assets/library/records.json' in e.replace('\\', '/') and 'licence-held history ID' in e
                            for e in errors))
        self.assertTrue(any('licence-held historical series' in e for e in errors))

    def test_raw_data_folder_blocks_deploy(self):
        site = self._site([], extra=os.path.join('data', 'historical-articles'))
        self.assertTrue(any('raw data' in e for e in g.site_errors(self.ledger, site)))


if __name__ == '__main__':
    unittest.main()
