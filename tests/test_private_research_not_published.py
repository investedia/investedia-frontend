"""Unpublished drafts (assets/research/private) must never be copied into the publish folder docs/."""
import pathlib, re, unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]

class PrivateResearch(unittest.TestCase):
    def test_build_excludes_private_research(self):
        src = (ROOT / "build.py").read_text(encoding="utf-8")
        self.assertRegex(src, r'"assets" / "research"\).resolve\(\): source_only = source_only \| \{"private"\}')

    def test_docs_has_no_private_research(self):
        self.assertFalse((ROOT / "docs/assets/research/private").exists())

    def test_gitignore_covers_private(self):
        self.assertTrue(re.search(r'(^|/)private/?$|research/private', (ROOT / ".gitignore").read_text(), re.M))

if __name__ == "__main__":
    unittest.main()
