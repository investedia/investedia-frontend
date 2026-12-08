"""_redirects: each source path appears once (the first rule wins on the host, so a duplicate silently overrides a later
owner decision), and the docs/ copy matches (owner 3 Dec 2026, Release 1)."""
import collections
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class RedirectRules(unittest.TestCase):
    def test_no_duplicate_sources(self):
        rules = [l.split() for l in (ROOT / '_redirects').read_text().splitlines() if l.startswith('/')]
        dup = [s for s, n in collections.Counter(r[0] for r in rules).items() if n > 1]
        self.assertEqual(dup, [])

    def test_docs_copy_matches(self):
        self.assertEqual((ROOT / '_redirects').read_text(), (ROOT / 'docs/_redirects').read_text())


if __name__ == '__main__':
    unittest.main()
