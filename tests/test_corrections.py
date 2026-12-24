"""Applied corrections (data/releases/corrections/*.json): the public bundle and the Globe archive carry the corrected text,
no stale copy of the old headline is left, and each moved event sits on its new day."""
import glob, importlib.util, json, pathlib, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
MANIFESTS = sorted((ROOT / "data/releases/corrections").glob("*.json"))


spec = importlib.util.spec_from_file_location("correct_articles", ROOT / "tools/correct_articles.py")
C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C)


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
            if "sources" in x: self.assertEqual(r["sources"], x["sources"], x["id"])
            self.assertTrue("sources" in x or "add_sources" not in x, x["id"])
            if x.get("date"): self.assertEqual(r["date"], x["date"], x["id"])
            for ma in r.get("macro_charts") or []:
                if x.get("date") and ma.get("event_year"): self.assertEqual(ma["event_year"], int(x["date"][:4]), x["id"])

    def test_old_headlines_and_names_are_gone_from_public_files(self):
        olds = [x["before_headline"] for x in items() if x["before_headline"] != x["headline"]]   # some corrections only change the body
        for sub in ("assets/history", "assets/globe/archive"):
            for f in (ROOT / sub).rglob("*.json"):
                t = f.read_text(encoding="utf-8")
                for o in olds: self.assertNotIn(o, t, f"{o!r} in {f}")

    def test_replaced_summary_and_body_text_is_gone_from_public_files(self):
        gone = {}
        for x in items():
            after = [x["headline"], x["summary"], *x.get("body", [])]
            old = {t for t in [x.get("before_summary"), *x.get("before_body", [])] if t and not any(t in y for y in after)}
            if old and "body" in x: gone[x["id"]] = old
        self.assertGreater(len(gone), 50)
        seen = set()
        for f in (ROOT / "assets/history").rglob("*.json"):
            d = json.loads(f.read_text(encoding="utf-8"))
            for r in (d.get("rows") or []) if isinstance(d, dict) else []:
                i = r.get("id") if isinstance(r, dict) else r[0] if isinstance(r, list) and r else None
                if i not in gone: continue
                seen.add(i); t = json.dumps(r, ensure_ascii=False)
                for o in gone[i]: self.assertNotIn(json.dumps(o, ensure_ascii=False)[1:-1], t, f"{i} in {f}")
        self.assertEqual(seen, set(gone))

    def test_events_follow_the_article(self):
        by_id = {x["id"]: x for x in items()}
        for f in glob.glob(str(ROOT / "data/historical-articles/batch-*/events/*.json")):
            d = json.load(open(f, encoding="utf-8"))
            for e in d["events"]:
                x = by_id.get(e["id"])
                if x:
                    self.assertEqual(e["title"], x["headline"], e["id"])
                    if x.get("date"): self.assertEqual(d["day"], x["date"], e["id"])


class Rerun(unittest.TestCase):
    """An old manifest run again must never write over newer text."""
    A = {"id": "h1", "headline": "New", "summary": "s2", "body": ["s2", "x"], "sources": [{"url": "u"}]}
    X = {"id": "h1", "before_headline": "Old", "headline": "New", "summary": "s2", "body": ["s2", "x"]}
    KEEP = {"id": "h1", "before_headline": "New", "headline": "New", "summary": "s2", "body": ["s2", "x", "end"], "before_summary": "s2", "before_body": ["s2", "x"]}

    def test_applies_once(self):
        self.assertEqual(C.state(dict(self.A, headline="Old", summary="s1", body=["s1"]), self.X), "apply")
        self.assertEqual(C.state(self.A, self.X), "done")

    def test_later_edits_are_kept(self): self.assertEqual(C.state(dict(self.A, summary="s3", body=["s3"]), self.X), "done")

    def test_same_headline_needs_the_before_text(self):
        self.assertEqual(C.state(self.A, self.KEEP), "apply")
        self.assertEqual(C.state(dict(self.A, body=self.KEEP["body"]), self.KEEP), "done")
        self.assertEqual(C.state(dict(self.A, body=self.KEEP["body"]), dict(self.KEEP, add_sources=[{"url": "u"}])), "done")
        with self.assertRaises(SystemExit): C.state(self.A, {k: v for k, v in self.KEEP.items() if k != "before_body"})
        with self.assertRaises(SystemExit): C.state(dict(self.A, body=["s2", "edited since"]), self.KEEP)

    def test_wrong_record_stops(self):
        with self.assertRaises(SystemExit): C.state(dict(self.A, headline="Other"), self.X)
        with self.assertRaises(SystemExit): C.state(dict(self.A, headline="Old", summary="other"), dict(self.X, before_summary="s1"))


if __name__ == "__main__":
    unittest.main()
