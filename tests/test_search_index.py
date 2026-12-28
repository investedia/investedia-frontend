import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from tools.search.build_index import normalize, safe_url, collect, build_rows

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
    def test_public_globe_catalogues(self):
        rows, _ = collect()
        self.assertGreater(sum(r['id'].startswith('wd-company:') for r in rows), 9000)
        self.assertTrue(any(r['id'].startswith('wd-project:') and 'no verified investment exposure' in r['summary'] for r in rows))

    def test_document_shards_preserve_order_and_content_hashes(self):
        rows, aliases = collect()
        rows = rows[:321]
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            manifest = build_rows(rows, aliases, output)
            self.assertEqual(manifest['documentShardSize'], 160)
            self.assertEqual(manifest['count'], len(rows))
            shards = []
            for index in range(3):
                name = manifest['files'][f'd-{index}.json']
                content = (output / name).read_bytes()
                self.assertEqual(name, f'd-{index}-{hashlib.sha256(content).hexdigest()[:16]}.json')
                shards.append(json.loads(content))
            self.assertEqual([len(shard) for shard in shards], [160,160,1])
            self.assertEqual([record[0] for shard in shards for record in shard],
                             [row['id'] for row in rows])
if __name__=='__main__':unittest.main()
