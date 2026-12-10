import json
import os
from pathlib import Path
import unittest


@unittest.skipUnless(os.environ.get("HISTORY_TEST_BUNDLE"), "Set HISTORY_TEST_BUNDLE to a freshly collected history bundle")
class HistoryPartitionTest(unittest.TestCase):
    def test_exact_lookup_and_year_selection(self):
        root = Path(os.environ["HISTORY_TEST_BUNDLE"])
        read = lambda name: json.loads((root / name).read_bytes())
        manifest = read("index.json")
        observed = {}
        latest = ""
        for descriptor in manifest["find"]:
            rows = read(descriptor["file"])["rows"]
            self.assertEqual(len(rows), descriptor["rows"])
            for row in rows:
                article_id, day = row[:2]
                self.assertNotIn(article_id, observed)
                self.assertEqual(day[:4], descriptor["key"])
                self.assertEqual(manifest["articles"][row[9]]["key"], day[:4])
                latest = max(latest, day)
                observed[article_id] = day[:4]
        locator = {}
        for suffix, name in manifest["find_ids"].items():
            for article_id, year in read(name).items():
                self.assertTrue(article_id.endswith(suffix))
                locator[article_id] = year
        self.assertEqual(observed, locator)
        self.assertTrue(observed)
        self.assertEqual(manifest["find_latest"], latest)
