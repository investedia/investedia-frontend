"""Tracked files must stay under GitHub's recommended 50 MB limit (8 Dec 2026)."""
import subprocess, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
class RawFileSize(unittest.TestCase):
    def test_tracked_files_under_45mb(self):
        files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n")
        big = [f for f in files if f and (ROOT / f).exists() and (ROOT / f).stat().st_size > 45_000_000]
        self.assertEqual(big, [], "store large raw sources as .json.gz")
