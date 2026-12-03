import unittest
from tools.search.build_index import normalize, safe_url, collect, build
from tools.search.extract_guidify import extract

class SearchIndexTests(unittest.TestCase):
    def test_normalization_and_destinations(self):
        self.assertEqual(normalize('SÃO-Paulo $NVDA'), 'sao paulo nvda')
        for url in ['javascript:alert(1)', '//evil.test', 'https://user:password@test/','../private']:
            self.assertFalse(safe_url(url))
        self.assertTrue(safe_url('lesson?c=basics&l=2'))
    def test_actual_catalogue_and_publication_gates(self):
        rows, aliases=collect()
        by_id={r['id']:r for r in rows}
        self.assertGreater(len(rows),100000)
        self.assertEqual(aliases['nvda'],'nvidia')
        self.assertEqual(by_id['company:nvidia']['url'],'companies/nvidia')
        self.assertTrue(all(r.get('status')!='draft' for r in rows))
        self.assertTrue(all('private/' not in r['url'] for r in rows))
        self.assertEqual(len([r for r in rows if r['category']=='lessons']),3)
    def test_drafts_cannot_be_built_to_public_output(self):
        with self.assertRaises(ValueError):build(include_drafts=True)
    def test_guidify_uses_exact_titles_anchors_and_source_lines(self):
        rows=extract('<article id="cash-runway"><h2>Cash runway</h2><p>Actual description.</p></article>', 'https://github.com/investedia/guidify-frontend/blob/branch/library.html')
        self.assertEqual(rows[0]['title'],'Cash runway')
        self.assertEqual(rows[0]['anchor'],'cash-runway')
        self.assertEqual(rows[0]['status'],'draft')
        self.assertTrue(rows[0]['url'].endswith('#L1'))
        self.assertFalse(rows[0]['published'])
if __name__=='__main__':unittest.main()
