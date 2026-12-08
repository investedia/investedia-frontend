"""The old globe layout (assets/globe/news.html) is retired for visitors (owner, 8 Dec 2026).
Articles open on the article page (story?id=) and globe links open the new globe (assets/globe/app).
news.html stays only as an embedded map (embed=1) and as the new globe's own frame."""
import re, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCES = sorted(ROOT.glob('assets/*.js')) + sorted(ROOT.glob('src/pages/**/*.html')) + [ROOT / 'tools/search/build_index.py']
OLD = re.compile(r"globe/news(?:\.html)?(?=[?\"'`#]|$)(?![^\"'`]*embed=1)")


class OldGlobeRetired(unittest.TestCase):
    def test_no_visitor_links_to_old_globe(self):
        hits = []
        for f in SOURCES:
            for n, line in enumerate(f.read_text(encoding='utf-8').splitlines(), 1):
                for m in OLD.finditer(line):
                    tail = line[m.end():m.end() + 120]
                    if 'embed=1' in tail.split('"')[0].split("'")[0].split('`')[0]:
                        continue
                    hits.append(f'{f.relative_to(ROOT)}:{n}')
        self.assertEqual(hits, [])

    def test_direct_visits_redirect(self):
        page = (ROOT / 'tools/globe-news/page.html').read_text(encoding='utf-8')
        head = page[:page.index('</script>')]
        self.assertIn("location.replace('/story?id='", head)
        self.assertIn("location.replace('/assets/globe/app'", head)
        self.assertIn("q.get('embed')==='1'", head)
        self.assertIn('window.top!==window.self', head)
        for built in ('assets/globe/news.html', 'docs/assets/globe/news.html'):
            self.assertIn("location.replace('/story?id='", (ROOT / built).read_text(encoding='utf-8')[:4000])


if __name__ == '__main__':
    unittest.main()
