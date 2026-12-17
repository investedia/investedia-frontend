"""Every withdrawal manifest in data/releases/withdrawals/: ids are editorial-hold in the raw data, absent from the public
bundle and the Globe archive, and the ledger counts agree with the number of live articles in each batch."""
import glob, json, pathlib, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFESTS = sorted((ROOT / "data/releases/withdrawals").glob("*.json"))


class Withdrawals(unittest.TestCase):
    def ids(self):
        return {x["id"] for m in MANIFESTS for x in json.load(open(m, encoding="utf-8"))["items"]}

    def test_withdrawn_are_held_in_raw_data_and_reasoned(self):
        held = {}
        for f in glob.glob(str(ROOT / "data/historical-articles/batch-*/articles.json")):
            for a in json.load(open(f, encoding="utf-8"))["articles"]:
                if a["id"] in self.ids(): held[a["id"]] = a
        self.assertEqual(set(held), self.ids())
        for i, a in held.items():
            self.assertEqual(a["editorial_status"], "editorial-hold", i)
            self.assertTrue(any(str(x).startswith("withdrawn ") for x in a.get("review_flags", [])), i)

    def test_not_in_public_bundle_or_globe_archive(self):
        ids = self.ids()
        for sub in ("assets/history", "assets/globe/archive"):
            for f in (ROOT / sub).rglob("*.json"):
                text = f.read_text(encoding="utf-8")
                for i in ids: self.assertNotIn(i, text, f"{i} in {f}")

    def test_raw_records_are_never_mirrored_into_docs(self):
        self.assertFalse((ROOT / "docs/data/historical-articles").exists())

    def test_ledger_counts_match_live_articles(self):
        ledger = {b["id"]: b["count"] for b in json.load(open(ROOT / "data/releases/ledger.json"))["batches"] if "count" in b}
        for f in glob.glob(str(ROOT / "data/historical-articles/batch-*/articles.json")):
            batch = "historical/" + pathlib.Path(f).parent.name
            if batch in ledger and any(a["id"] in self.ids() for a in json.load(open(f, encoding="utf-8"))["articles"]):
                live = sum(1 for a in json.load(open(f, encoding="utf-8"))["articles"] if a.get("editorial_status") != "editorial-hold")
                self.assertEqual(ledger[batch], live, batch)


if __name__ == "__main__":
    unittest.main()
