"""Per-file cache versions: every assets/...?v= stamp in a built page is the hash of that exact file (build.asset_versions)."""
import hashlib, re, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]

class AssetVersions(unittest.TestCase):
    def test_stamps_match_file_hashes(self):
        checked = 0
        for page in ["index.html", "news.html", "story.html", "company.html", "companies/index.html"]:
            p = ROOT / page
            if not p.exists(): continue
            for rel, v in re.findall(r'(?:\.\./)*/?assets/([^"\'?)\s]+)\?v=([0-9a-f]{10})', p.read_text(encoding='utf-8')):
                f = ROOT / "assets" / rel
                if not f.is_file(): continue
                self.assertEqual(v, hashlib.sha1(f.read_bytes()).hexdigest()[:10], f"{page}: assets/{rel} has a stale ?v=")
                checked += 1
        self.assertGreater(checked, 10)

if __name__ == "__main__":
    unittest.main()
