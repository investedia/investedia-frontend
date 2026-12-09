"""Every Globe archive pointer to a history article must match the published history bundle.

assets/globe/archive/YYYY.json rows end with "full": "h<n>" means the article is in assets/history/index.json articles[n].
Repacking the history shards (or retitling articles) without rebuilding the archive leaves those pointers wrong and the
Globe has to scan shards on phones. Rebuild with: python3 tools/globe-news/build_globe_archive.py"""
import glob
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
H = ROOT / "assets/history"
A = ROOT / "assets/globe/archive"


class GlobeHistoryPointers(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = json.loads((H / "index.json").read_text())
        cls.find = {}
        for part in sorted(glob.glob(str(H / "find/all-*.json"))):
            d = json.loads(pathlib.Path(part).read_text())
            i = d["cols"].index("shard")
            for r in d["rows"]:
                cls.find[r[0]] = (r[i], r[2])  # id -> (shard, headline)
        cls.rows = []
        for f in sorted(glob.glob(str(A / "[0-9][0-9][0-9][0-9].json"))):
            cls.rows += json.loads(pathlib.Path(f).read_text())["rows"]

    def test_find_shards_hold_their_articles(self):
        by_shard = {}
        for id_, (n, _h) in self.find.items():
            by_shard.setdefault(n, set()).add(id_)
        for n, ids in by_shard.items():
            rows = json.loads((H / self.index["articles"][n]["file"]).read_text())["rows"]
            self.assertTrue(ids <= {r["id"] for r in rows}, "shard %d does not hold all the ids that find points to" % n)

    def test_every_globe_history_pointer_matches_the_bundle(self):
        wrong = []
        seen = 0
        for r in self.rows:
            full = r[10]
            if isinstance(full, str) and full.startswith("h") and full[1:].isdigit():
                seen += 1
                want = self.find.get(r[0])
                if not want or full != "h%d" % want[0]:
                    wrong.append((r[0], full, want and "h%d" % want[0]))
        self.assertGreater(seen, 0)
        self.assertEqual(wrong[:5], [], "%d of %d Globe history pointers are stale; rebuild assets/globe/archive" % (len(wrong), seen))

    def test_globe_headlines_match_the_bundle(self):
        stale = [(r[0], r[1]) for r in self.rows if r[0] in self.find and r[1] != self.find[r[0]][1]]
        self.assertEqual(stale[:5], [], "%d Globe rows carry a headline that differs from the published article" % len(stale))


if __name__ == "__main__":
    unittest.main()
