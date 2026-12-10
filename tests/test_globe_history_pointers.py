"""Every Globe archive pointer to a history article must match the published history bundle.

Rows in assets/globe/archive (the year and month files that meta.json lists) end with "full": "h<n>" means the article is in
assets/history/index.json articles[n]. Repacking the history shards (or retitling articles) without rebuilding the archive
leaves those pointers wrong. The builder refuses to write from a half-rebuilt bundle; rebuild with:
python3 tools/globe-news/build_globe_archive.py"""
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
H = ROOT / "assets/history"
A = ROOT / "assets/globe/archive"


class GlobeHistoryPointers(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.index = json.loads((H / "index.json").read_text(encoding="utf-8"))
        cls.find = {}
        for part in cls.index["find"]:
            d = json.loads((H / part["file"]).read_text(encoding="utf-8"))
            i = d["cols"].index("shard")
            for r in d["rows"]:
                cls.find[r[0]] = (r[i], r[2])  # id -> (shard, headline)
        meta = json.loads((A / "meta.json").read_text(encoding="utf-8"))
        cls.rows = []
        for y in meta["years"]:
            for name in meta.get("split", {}).get(y, [y]):
                cls.rows += json.loads((A / (name + ".json")).read_text(encoding="utf-8"))["rows"]

    def test_find_shards_hold_their_articles(self):
        by_shard = {}
        for id_, (n, _h) in self.find.items():
            by_shard.setdefault(n, set()).add(id_)
        for n, ids in by_shard.items():
            rows = json.loads((H / self.index["articles"][n]["file"]).read_text(encoding="utf-8"))["rows"]
            self.assertTrue(ids <= {r["id"] for r in rows}, "shard %d does not hold all the ids that find points to" % n)

    def test_every_globe_history_pointer_matches_the_bundle(self):
        wrong, seen = [], 0
        for r in self.rows:
            full = r[10] if len(r) > 10 else None
            if isinstance(full, str) and full.startswith("h") and full[1:].isdigit():
                seen += 1
                want = self.find.get(r[0])
                if not want or full != "h%d" % want[0]:
                    wrong.append((r[0], full, want and "h%d" % want[0]))
        self.assertGreater(seen, 0)
        self.assertEqual(wrong[:5], [], "%d of %d Globe history pointers are stale; rebuild assets/globe/archive" % (len(wrong), seen))

    def test_every_history_article_with_a_pointer_is_on_the_globe(self):
        on_globe = {r[0] for r in self.rows}
        missing = [i for i in self.find if i not in on_globe]
        self.assertLess(len(missing), 0.001 * len(self.find) + 1, "%d history articles are missing from the Globe archive" % len(missing))

    def test_globe_headlines_match_the_bundle(self):
        stale = [(r[0], r[1]) for r in self.rows if r[0] in self.find and r[1] != self.find[r[0]][1]]
        self.assertEqual(stale[:5], [], "%d Globe rows carry a headline that differs from the published article" % len(stale))


if __name__ == "__main__":
    unittest.main()
