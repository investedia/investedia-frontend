import hashlib, importlib.util, json, pathlib, tempfile, unittest, subprocess, sys
from unittest.mock import patch
ROOT = pathlib.Path(__file__).resolve().parents[1]
IDX = ROOT / 'assets/globe/library-index'

class NewsLibraryIndex(unittest.TestCase):
    def test_index_matches_library(self):
        lib = [p for p in (ROOT / 'assets/globe/library').glob('*.json')]
        days = ROOT / 'assets/globe/library-days'
        bundled = sum(len(json.loads(f.read_text(encoding='utf-8'))) for f in days.glob('????-??-??.json')) if days.is_dir() else 0
        meta = json.loads((IDX / 'meta.json').read_text(encoding='utf-8'))
        rows = json.loads((IDX / 'all.json').read_text(encoding='utf-8'))
        self.assertEqual(meta['total'], len(rows))
        self.assertLessEqual(meta['total'], len(lib) + bundled)
        self.assertEqual(meta['pages'], -(-len(rows) // meta['per_page']))
        self.assertEqual(sum(meta['categories'].values()), meta['total'])
        paged = [r for p in range(meta['pages']) for r in json.loads((IDX / f'page-{p + 1}.json').read_text(encoding='utf-8'))]
        self.assertEqual([r['id'] for r in paged], [r['id'] for r in rows])
        self.assertEqual(rows, sorted(rows, key=lambda r: (r['t'], r['id']), reverse=True))

    def test_catalog_fingerprint_matches_exact_built_bytes_and_docs_mirror(self):
        spec = importlib.util.spec_from_file_location('original_library_builder', ROOT / 'tools/news_library_index.py')
        builder = importlib.util.module_from_spec(spec); spec.loader.exec_module(builder)
        article = json.loads((ROOT / 'assets/globe/news-live.json').read_text(encoding='utf-8'))['stories'][0]
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            library = root / 'assets/globe/library'; library.mkdir(parents=True)
            (root / 'docs/assets/globe').mkdir(parents=True)
            (library / (article['id'] + '.json')).write_text(json.dumps(article), encoding='utf-8')
            with patch.object(builder, 'ROOT', root): meta = builder.write()
            raw = (root / 'assets/globe/library-index/all.json').read_bytes()
            self.assertEqual(meta['catalog_sha256'], hashlib.sha256(raw).hexdigest())
            self.assertEqual((root / 'docs/assets/globe/library-index/all.json').read_bytes(), raw)
            self.assertEqual(json.loads(raw)[0]['t'], article['published_at'])
            self.assertEqual(json.loads((root / 'docs/assets/globe/library-index/meta.json').read_bytes()), meta)

    def test_ticker_links_cover_the_three_month_chart(self):
        spec = importlib.util.spec_from_file_location('ticker_links_builder', ROOT / 'tools/news_library_index.py')
        builder = importlib.util.module_from_spec(spec); spec.loader.exec_module(builder)
        links = lambda day, n: [[f'{day}-{k}', 'h', f'{day}T10:00:00Z', 's'] for k in range(n)]
        recent, old = links('2026-12-01', 50), links('2026-01-01', 50)
        self.assertEqual(builder.tick_links(recent + old, '2026-12-23T20:00:00Z'), recent)      # busy ticker: all of the last 92 days
        self.assertEqual(len(builder.tick_links(old, '2026-12-23T20:00:00Z')), 30)               # quiet ticker: 30 newest, as before
        self.assertEqual(len(builder.tick_links(links('2026-12-01', 900), '2026-12-23T20:00:00Z')), 400)

    def test_collected_deployment_is_stamped_without_rebuilding_or_changing_article_bytes(self):
        article = json.loads((ROOT / 'assets/globe/news-live.json').read_text(encoding='utf-8'))['stories'][0]
        raw = json.dumps([article], ensure_ascii=False).encode()
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp); index = root / 'assets/globe/library-index'; index.mkdir(parents=True)
            (index / 'all.json').write_bytes(raw)
            meta = {'total': 1, 'first': article['published_at'], 'retained': 'unchanged'}
            (index / 'meta.json').write_text(json.dumps(meta), encoding='utf-8')
            result = subprocess.run([sys.executable, str(ROOT / 'tools/news_library_index.py'), '--fingerprint', str(root)],
                                    capture_output=True, text=True, check=True)
            self.assertIn('Collected catalog fingerprint:', result.stdout)
            stamped = json.loads((index / 'meta.json').read_text(encoding='utf-8'))
            self.assertEqual(stamped, {**meta, 'catalog_sha256': hashlib.sha256(raw).hexdigest()})
            self.assertEqual((index / 'all.json').read_bytes(), raw)
            self.assertEqual(sorted(p.name for p in index.iterdir()), ['all.json', 'meta.json'])
            bad = {**meta, 'total': 2}; previous = json.dumps(bad)
            (index / 'meta.json').write_text(previous, encoding='utf-8')
            result = subprocess.run([sys.executable, str(ROOT / 'tools/news_library_index.py'), '--fingerprint', str(root)], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual((index / 'meta.json').read_text(encoding='utf-8'), previous)

if __name__ == '__main__': unittest.main()
