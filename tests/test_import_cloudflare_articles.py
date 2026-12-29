"""Offline production import, including the indexes consumed by search and the Globe."""
import datetime as dt
import functools, io, json, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch

from tools import import_cloudflare_articles as importer, news_library_index as index, seo_sitemap_verify, site_stats
from tools.search import build_index as search

ROOT = index.ROOT
META, ALL = 'library-index/meta.json', 'library-index/all.json'


class CloudflareImport(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.globe = self.root / 'assets/globe'
        self.lib = self.globe / 'library'
        self.lib.mkdir(parents=True)
        self.enterContext(patch.object(index, 'ROOT', self.root))
        self.enterContext(patch.object(importer.time, 'sleep'))
        feed = json.loads((ROOT / 'assets/globe/news-live.json').read_bytes())['stories']
        self.a, self.b, self.c, self.d = [a for a in feed if not a.get('demo') and 'lat' in a['location']][:4]
        self.files = {}
        self.live(self.a, self.b)

    def live(self, *articles):
        self.files = {META: {'total': len(articles)}, ALL: [index.row(a) for a in articles]}
        for a in articles: self.files[self.single(a)] = a

    def single(self, a):
        return 'library/' + a['id'] + '.json'

    def get(self, path, limit):
        if path not in self.files: raise FileNotFoundError(path)
        return self.files[path]

    def snapshot(self):
        return {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}

    def test_static_noop(self):
        self.files = {META: {'all_parts': 1}}
        self.assertEqual(importer.run(self.get), 0)
        self.assertEqual(list(self.globe.rglob('*.json')), [])

    def test_import_preserves_existing_and_restores_unmodified_build_hash(self):
        self.live(self.a, self.b, self.c, self.d)
        single = self.globe / self.single(self.c)
        single.write_bytes(json.dumps(self.c, indent=2).encode())
        days = self.globe / 'library-days'
        days.mkdir()
        day = self.d['published_at'][:10]
        (days / 'ids.json').write_text(json.dumps({self.d['id']: day}, separators=(',', ':')))
        (days / (day + '.json')).write_text(json.dumps({self.d['id']: self.d}))
        original = self.snapshot()
        index.write()
        baseline = index.fingerprint(self.root)['catalog_sha256']
        for a in (self.b, self.c, self.d): del self.files[self.single(a)]
        utc = dt.datetime.fromisoformat(self.b['published_at'].replace('Z', '+00:00')).astimezone(dt.timezone.utc)
        self.files[f'library-days/{utc.date() + dt.timedelta(days=1)}.json'] = {self.b['id']: self.b}
        with patch.object(index, 'roll', functools.partial(index.roll, days=100000)):
            self.assertEqual(importer.run(self.get), 2)
        for path, data in original.items(): self.assertEqual(path.read_bytes(), data)
        for a in (self.a, self.b):
            self.assertEqual((self.globe / self.single(a)).read_bytes(),
                             json.dumps(a, ensure_ascii=False, separators=(',', ':')).encode())
        self.assertEqual((self.root / importer.BASELINE).read_text(), baseline)
        site = self.root / 'site'
        shutil.copytree(self.globe / 'library-index', site / 'assets/globe/library-index')
        enlarged = index.fingerprint(site)
        self.assertNotEqual(enlarged['catalog_sha256'], baseline)
        importer.restore()
        self.assertEqual(json.loads((site / 'assets/globe' / META).read_bytes()), {**enlarged, 'catalog_sha256': baseline, 'cloudflare_articles': True})
        (site / 'assets/globe' / ALL).unlink()
        self.assertIn(self.a['id'], seo_sitemap_verify.library_ids(site))

    def test_inactive_index_keeps_what_the_last_deploy_imported(self):
        self.files = {META: {'all_parts': 2, 'total': 2, 'cloudflare_articles': True}, 'library-index/all-1.json': [index.row(self.a)],
                      'library-index/all-2.json': [index.row(self.b)], self.single(self.a): self.a, self.single(self.b): self.b}
        with patch.object(index, 'roll'): self.assertEqual(importer.run(self.get), 2)

    def test_withdrawn_article_does_not_come_back(self):
        path = self.root / 'tools/globe-news/archive-withdrawals.json'
        path.parent.mkdir(parents=True)
        path.write_text(json.dumps({'withdrawn': [{'id': self.b['id']}]}))
        self.assertEqual([r['id'] for r in importer.missing_rows(self.get)], [self.a['id']])

    def test_old_articles_cost_one_request_a_day(self):
        old = [{**a, 'published_at': '2026-01-05T10:00:00Z'} for a in (self.a, self.b, self.c)]
        self.live(*old)
        self.files['library-days/2026-01-05.json'] = {a['id']: a for a in old[:2]}  # the third was published late
        asked = []
        importer.download(self.files[ALL], self.root, lambda path, limit: asked.append(path) or self.get(path, limit))
        self.assertEqual(asked, ['library-days/2026-01-05.json', self.single(old[2])])
        self.assertEqual(len(list(self.root.glob('*.json'))), 3)

    def test_publication_between_the_two_requests_is_retried(self):
        totals = iter([1, 2])
        self.assertEqual(len(importer.live_rows(lambda path, limit: {'total': next(totals)} if path == META else self.files[path])), 2)

    def test_bad_input_leaves_checkout_untouched(self):
        before = self.snapshot()
        for change in (None, {'id': self.a['id']}, {'demo': True}, {'headline': ' '}, {'published_at': 'invalid'},
                       {'source': []}, {'source': {'name': 7}}, {'location': None}, {'headline': 1}):
            with self.subTest(change=change):
                self.live(self.a, self.b)
                if change is None: del self.files[self.single(self.b)]
                else: self.files[self.single(self.b)] = {**self.b, **change}
                with self.assertRaises(ValueError): importer.run(self.get)
                self.assertEqual(self.snapshot(), before)
        self.files[META]['total'] = 1
        with self.assertRaisesRegex(ValueError, 'count'): importer.run(self.get)
        self.live(self.a)
        self.files[ALL][0]['id'] = '../escape'
        with self.assertRaisesRegex(ValueError, 'id'): importer.run(self.get)
        self.assertEqual(self.snapshot(), before)

    def test_challenge_size_and_retries(self):
        with patch.object(importer, 'opener') as opener:
            request = opener.return_value.open
            request.side_effect = [TimeoutError(), TimeoutError(), io.BytesIO(b'<html>challenge</html>')]
            with self.assertRaisesRegex(ValueError, 'bot challenge'): importer.run(importer.fetch)
            self.assertEqual(request.call_count, 3)
            self.assertNotIn('Python', request.call_args.args[0].get_header('User-agent'))
            request.side_effect = [io.BytesIO(b'12345')]
            with self.assertRaisesRegex(ValueError, 'exceeds'): importer.fetch(META, 4)
        self.assertEqual(self.snapshot(), {})

    def test_rolled_article_reaches_search_archive_and_counts(self):
        self.live(self.a)
        key = self.a['id']
        repo = self.globe / self.single(self.c)  # an old article already in the repo is packed too: the site has a file limit
        repo.write_text(json.dumps(self.c))
        with patch.object(index, 'roll', functools.partial(index.roll, days=-10000)):
            importer.run(self.get)
        self.assertEqual({key, self.c['id']}, set(json.loads((self.globe / 'library-days/ids.json').read_bytes())))
        self.assertEqual(list(self.lib.glob('*.json')), [])
        empty = {'projects': [], 'datacenters': [], 'learn': {'courses': [], 'glossary': []}}
        with patch.object(search, 'ROOT', self.root), patch.object(subprocess, 'check_output', return_value=json.dumps(empty)):
            manifest = search.build()
        shard = json.loads((self.root / 'assets/search' / manifest['files']['d-0.json']).read_bytes())
        self.assertIn('article:' + key, [shard[0] + end for end in shard[1]])

        def put(name, data):
            file = self.root / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(json.dumps(data))
        index.write()
        put('assets/globe/countries-50m.json', [])
        put('tools/globe-news/archive-withdrawals.json', {'schema': 'investedia.globe-archive-withdrawals/v1'})
        put('assets/history/index.json', {'library': [{'file': 'library/all-1.json', 'rows': 1}],
            'library_meta': {'total': 1}, 'find': [{'file': 'find/all-1.json', 'rows': 1}],
            'articles': [{'file': 'articles/1.json'}]})
        put('assets/history/library/all-1.json', [index.row(self.b)])
        put('assets/history/find/all-1.json', {'cols': ['id', 'shard', 'headline'], 'rows': [[self.b['id'], 0, self.b['headline']]]})
        put('assets/history/articles/1.json', {'rows': [self.b]})
        result = subprocess.run([sys.executable, ROOT / 'tools/globe-news/build_globe_archive.py', self.root],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        rows = [r for f in (self.globe / 'archive').glob('[0-9]???.json') for r in json.loads(f.read_bytes())['rows']]
        self.assertIn(key, [r[0] for r in rows])
        with patch.object(site_stats, 'ROOT', self.root), patch('tools.seo.company_profile_routes', return_value=[]):
            stats = json.loads(site_stats.write())
        self.assertEqual(stats['articles'], 3)
        self.assertEqual(stats['news'], 2)


if __name__ == '__main__': unittest.main()
