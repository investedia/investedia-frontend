"""Applied corrections (data/releases/corrections/*.json): the public bundle and the Globe archive carry the corrected text,
no stale copy of the old headline is left, and each moved event sits on its new day."""
import glob, json, pathlib, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFESTS = sorted((ROOT / "data/releases/corrections").glob("*.json"))


def items():
    return [x for m in MANIFESTS for x in json.load(open(m, encoding="utf-8"))["items"]]


class Corrections(unittest.TestCase):
    def test_public_bundle_has_the_corrected_text(self):
        rows = {}
        for f in (ROOT / "assets/history/articles").glob("*.json"):
            for r in json.loads(f.read_text(encoding="utf-8"))["rows"]: rows[r["id"]] = r
        for x in items():
            r = rows[x["id"]]
            self.assertEqual(r["headline"], x["headline"], x["id"])
            self.assertEqual(r["summary"], x["summary"], x["id"])
            self.assertEqual(r["body"][0], x["summary"], x["id"])
            if x.get("date"): self.assertEqual(r["date"], x["date"], x["id"])
            for ma in r.get("macro_charts") or []:
                if x.get("date") and ma.get("event_year"): self.assertEqual(ma["event_year"], int(x["date"][:4]), x["id"])

    def test_old_headlines_and_names_are_gone_from_public_files(self):
        olds = [x["before_headline"] for x in items() if x["before_headline"] != x["headline"]]   # some corrections only change the body
        for sub in ("assets/history", "assets/globe/archive"):
            for f in (ROOT / sub).rglob("*.json"):
                t = f.read_text(encoding="utf-8")
                for o in olds: self.assertNotIn(o, t, f"{o!r} in {f}")

    def test_events_follow_the_article(self):
        by_id = {x["id"]: x for x in items()}
        for f in glob.glob(str(ROOT / "data/historical-articles/batch-*/events/*.json")):
            d = json.load(open(f, encoding="utf-8"))
            for e in d["events"]:
                x = by_id.get(e["id"])
                if x:
                    self.assertEqual(e["title"], x["headline"], e["id"])
                    if x.get("date"): self.assertEqual(d["day"], x["date"], e["id"])


if __name__ == "__main__":
    unittest.main()
