"""Temporary suppression of verified generic boilerplate background (owner, 9 Dec 2026).

The repetition count only DETECTS candidates; a person reviews each one before it is listed in
data/releases/boilerplate-suppress.json. The public bundle omits listed sentences; raw records keep them."""
import collections
import glob
import hashlib
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
LIST = json.loads((ROOT / "data/releases/boilerplate-suppress.json").read_text(encoding="utf-8"))
SUPPRESS = {e["text"]: e for e in LIST["suppress"]}
THRESHOLD = LIST["threshold"]["repeats_over"]
BUNDLE = ROOT / "assets/history"


def bundle_rows():
    idx = json.loads((BUNDLE / "index.json").read_text(encoding="utf-8"))
    for shard in idx["articles"]:
        yield from json.loads((BUNDLE / shard["file"]).read_text(encoding="utf-8"))["rows"]


class ListIntegrity(unittest.TestCase):
    def test_entries_are_reviewed_and_hashed(self):
        for e in LIST["suppress"]:
            self.assertEqual(hashlib.sha256(e["text"].encode()).hexdigest(), e["sha256"])
            if e["count_at_review"] <= THRESHOLD:
                self.assertTrue(e.get("below_threshold_basis"), "a rare sentence needs a written basis: " + e["text"])
            else:
                self.assertGreater(e["count_at_review"], THRESHOLD)
            self.assertTrue(e["review"].startswith("verified generic"))
            self.assertFalse(any(ch.isdigit() for ch in e["text"]), "a sentence with figures is not generic: " + e["text"])

    def test_the_list_says_it_is_temporary_and_reversible(self):
        self.assertIn("TEMPORARY", LIST["status"])
        self.assertIn("bundle_history.py", LIST["revert"])


class PublicBundle(unittest.TestCase):
    def test_no_suppressed_sentence_is_in_the_bundle_and_no_unreviewed_repeat_remains(self):
        seen = collections.Counter()
        for row in bundle_rows():
            text = (row.get("background") or {}).get("text")
            self.assertNotIn(text, SUPPRESS, row["id"])
            if text:
                seen[text] += 1
        repeats = {t: n for t, n in seen.items() if n > THRESHOLD}
        self.assertFalse(repeats, "background repeated more than %d times needs an editor's review: %s" % (THRESHOLD, repeats))

    def test_article_facts_and_context_are_untouched(self):
        n = with_body = 0
        for row in bundle_rows():
            n += 1
            with_body += bool(row.get("body"))
            self.assertTrue(row.get("headline") and row.get("sources") and row.get("attribution"), row["id"])
        self.assertEqual(n, with_body)

    def test_other_outputs_never_carried_the_sentences(self):
        files = [p for pat in ("search/*.json", "explorer/*.json", "seo/*.json", "find/*.json", "library/*.json") for p in glob.glob(str(BUNDLE / pat))]
        for p in files:
            text = pathlib.Path(p).read_text(encoding="utf-8")
            for sentence in SUPPRESS:
                self.assertNotIn(sentence[:60], text, p)


class Reversible(unittest.TestCase):
    def test_raw_records_still_hold_every_sentence(self):
        raw = glob.glob(str(ROOT / "data/historical-articles/batch-*/articles.json"))
        if not raw:
            self.skipTest("raw historical records are not in this checkout")
        found = collections.Counter()
        for f in raw:
            for a in json.loads(pathlib.Path(f).read_text(encoding="utf-8"))["articles"]:
                t = (a.get("background") or {}).get("text")
                if t in SUPPRESS:
                    found[t] += 1
        # Sentences replaced by sourced text (History enrichment, I7) are counted in replaced_by_enrichment;
        # every other occurrence must still be in the raw records, so the suppression stays reversible.
        for t, e in SUPPRESS.items():
            self.assertEqual(found[t], e["count_at_review"] - e.get("replaced_by_enrichment", 0), t)


if __name__ == "__main__":
    unittest.main()
