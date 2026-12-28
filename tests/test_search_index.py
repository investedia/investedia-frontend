import hashlib
import json
import re
import subprocess
from pathlib import Path
import tempfile
import unittest
from tools.search.build_index import ROOT, SCHEMA, normalize, safe_url, collect, build_rows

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
            self.assertEqual([len(shard[1]) for shard in shards], [160,160,1])
            self.assertEqual([shard[0] + end for shard in shards for end in shard[1]],
                             [row['id'] for row in rows])

    def test_browser_code_reads_back_every_value(self):
        def row(id, title, url, date='', category='articles', topic='', text='', aliases=(), **more):
            return {'id': id, 'category': category, 'title': title, 'url': url, 'summary': text[:180], 'date': date, 'topic': topic, '_text': text, '_aliases': list(aliases), **more}
        rows = [row(f'article:n{i:04d}', f'Rates {"rise" if i % 3 else "fall"} {i}', f'story?id=n{i:04d}', f'20{i % 27:02d}-0{i % 9 + 1}-1{i % 10}T0{i % 10}:00:00Z', topic='markets' if i % 2 else 'economy', text='Bank · France') for i in range(400)]
        rows += [row('company:sao', 'São Paulo Água', 'companies/sao', category='companies', aliases=['SPA.SA', 'spa sa']),
                 row("intel:lei:A'B(1)*", "Société $& d'Été", "company.html?id=lei%3AA'B(1)*", category='companies'),
                 row('intel:cik:1/2', '\U00020000\U00020001 株式会社', 'company.html?id=cik%3A1%2F2', category='companies'),
                 row('intel:cik:3', '\U00020000\U00020002', 'elsewhere?id=3', category='companies', status='x', source='Source', anchor='a', catalogue='c'),
                 row('zz-date', 'Odd date', 'b', '20240102', topic='constructor'), row('zz-day', 'Day only', 'a', '2024-01-02'), row('zz-day2', 'Zoned day', 'a', '2024-01-02+01:00')]
        rows.sort(key=lambda r: r['id'])
        script = """
            const fs=require('fs'),dir=process.argv[1];require(process.argv[2]);
            const read=n=>JSON.parse(fs.readFileSync(dir+'/'+n,'utf8')),m=InvSearchCore.expand(read('manifest.json')),docs=[],postings={};
            for(let i=0;i<m.count;i++)docs.push(InvSearchCore.record(m,read(m.files['d-'+Math.floor(i/m.documentShardSize)+'.json']),i%m.documentShardSize,m.facets[i]));
            for(const [t,[bucket,count,place]] of Object.entries(m.terms))postings[t]=Object.fromEntries(InvSearchCore.unpackPostings(read(m.files['p-'+bucket+'.json'])[place],count));
            process.stdout.write(JSON.stringify({docs,postings,entities:m.entities}));"""
        with tempfile.TemporaryDirectory() as directory:
            build_rows(rows, {}, directory)
            seen = json.loads(subprocess.check_output(['node', '-e', script, directory, str(ROOT/'assets/js/search-core.js')], encoding='utf-8'))
            files = [json.loads((Path(directory)/f'suggest-{n}.json').read_bytes()) for n in ['hot', 'projects', 'more']]
        fields = ['id', 'title', 'url', 'summary', 'date', 'category', 'topic', 'status', 'catalogue', 'anchor', 'source']
        self.assertEqual(seen['docs'], [{f: r.get(f, '') for f in fields} for r in rows])
        postings, entities = {}, {}
        for i, r in enumerate(rows):
            for text, weight in [(r['_text'] + ' ' + r['topic'], 2), (r['title'], 8), (' '.join(r['_aliases']), 10)]:
                for term in normalize(text).split(): postings.setdefault(term, {})[str(i)] = weight
            if r['category'] == 'companies':
                for name in {normalize(n) for n in [r['title'], *r['_aliases']]}: entities.setdefault(name, []).append(i)
        self.assertEqual(seen['postings'], postings)
        self.assertEqual(seen['entities'], entities)
        self.assertEqual(sorted(i for f in files for i in f['columns'][0]), [r['id'] for r in rows if r['category'] == 'companies'])

    def test_scripts_ask_for_the_current_format(self):
        for name, target in [('peek', 'search-client'), ('search-client', 'search-worker'), ('search-worker', 'search-core')]:
            code = (ROOT/f'assets/js/{name}.js').read_text(encoding='utf-8')
            self.assertEqual(re.findall(re.escape(target) + r"\.js([^'\"]*)['\"]", code), [f'?f={SCHEMA}'], name)

if __name__=='__main__':unittest.main()
