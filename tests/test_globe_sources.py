"""The live globe page must be reproducible from tools/globe-news (owner 2 Dec 2026: a rebuild had silently reverted approved work)."""
import subprocess, sys, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]

class GlobeSources(unittest.TestCase):
    def test_news_html_matches_sources(self):
        r = subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "tools/globe-news/build.py"), "--check"], capture_output=True, text=True, encoding="utf-8", cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout[-3000:] + r.stderr[-2000:])

if __name__ == "__main__":
    unittest.main()
