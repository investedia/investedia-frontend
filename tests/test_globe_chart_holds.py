"""The Globe's temporary chart hold list stays well formed (owner decision 8 Dec 2026)."""
import json
import os
import re
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))


class ChartHolds(unittest.TestCase):
    def test_hold_list_is_well_formed(self):
        with open(os.path.join(ROOT, "assets/globe/archive/chart-holds.json"), encoding="utf-8") as f:
            d = json.load(f)
        self.assertEqual(d["schema"], "investedia.globe-chart-holds/v1")
        ids = d["ids"]
        self.assertEqual(ids, sorted(set(ids)), "ids must be unique and sorted")
        self.assertTrue(all(re.fullmatch(r"h[0-9a-f]{10}", i) for i in ids))
        self.assertIn("source", d)
        self.assertIn("checked", d)

    def test_held_articles_exist_in_the_archive(self):
        with open(os.path.join(ROOT, "assets/globe/archive/chart-holds.json"), encoding="utf-8") as f:
            ids = set(json.load(f)["ids"])
        arc = os.path.join(ROOT, "assets/globe/archive")
        with open(os.path.join(arc, "meta.json"), encoding="utf-8") as f:
            meta = json.load(f)
        split = meta.get("split", {})  # big years may be stored as month files
        found = set()
        for y in meta["years"]:
            for name in split.get(y, [y]):
                with open(os.path.join(arc, f"{name}.json"), encoding="utf-8") as f:
                    found |= {r[0] for r in json.load(f)["rows"]} & ids
        self.assertEqual(ids - found, set(), "a held article is no longer in the archive: update the hold list")


if __name__ == "__main__":
    unittest.main()
