"""Public bundle shape for `background` (Editorial & Data Standards I1): evidence fields never reach the public bundle."""
import json, pathlib, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = (ROOT / "tools/bundle_history.py").read_text(encoding="utf-8")
start, end = SRC.index("SLIM_SOURCE_KEYS ="), SRC.index("_ENR =")
NS = {}
exec(SRC[start:end], NS)
slim = NS["slim_background"]
ALLOWED_BG = {"text", "kind", "note", "sources"}
ALLOWED_SRC = {"url", "publisher", "title", "published", "licence", "evidence_id"}


class SlimBackground(unittest.TestCase):
    def test_evidence_fields_are_dropped(self):
        raw = {"text": "t", "kind": "mixed", "note": "n", "claims": [1], "internal": "x", "sources": [
            {"url": "https://a", "publisher": "P", "title": "T", "published": "2020-01-01", "licence": "CC", "evidence_id": "ev1",
             "data_urls": ["https://q"], "retrieved_at": "2026-12-10", "locator": "p3", "quote": "q", "review_ref": "r", "claims": [1]}, "junk"]}
        out = slim(raw)
        self.assertEqual(set(out), ALLOWED_BG)
        self.assertEqual(out["sources"], [{"url": "https://a", "publisher": "P", "title": "T", "published": "2020-01-01", "licence": "CC", "evidence_id": "ev1"}])

    def test_legacy_background_is_unchanged(self):
        self.assertEqual(slim({"text": "t", "note": "n"}), {"text": "t", "note": "n"})

    def test_nothing_published_carries_evidence_fields(self):
        for f in (ROOT / "assets/history/articles").glob("*.json"):
            for r in json.loads(f.read_text(encoding="utf-8"))["rows"]:
                b = r.get("background")
                if b:
                    self.assertLessEqual(set(b), ALLOWED_BG, r["id"])
                    for s in b.get("sources", []):
                        self.assertLessEqual(set(s), ALLOWED_SRC, r["id"])

    def test_updated_only_on_rows_with_sourced_background_and_matches_the_ledger(self):
        ledger = json.loads((ROOT / "data/releases/history-enrichment-ledger.json").read_text(encoding="utf-8")) \
            if (ROOT / "data/releases/history-enrichment-ledger.json").exists() else {}
        for f in (ROOT / "assets/history/articles").glob("*.json"):
            for r in json.loads(f.read_text(encoding="utf-8"))["rows"]:
                sourced = bool((r.get("background") or {}).get("sources"))
                if "updated" in r:
                    self.assertTrue(sourced, r["id"])
                    self.assertEqual(r["updated"], ledger[r["id"]], r["id"])
                elif sourced:
                    self.assertNotIn(r["id"], ledger, r["id"])


if __name__ == "__main__":
    unittest.main()
