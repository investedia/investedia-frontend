"""tools/check_candidate_vs_production.py: a candidate may add and correct, never silently drop or overwrite what production has."""
import unittest

from tools import check_candidate_vs_production as K

BG = {"text": "t", "kind": "prior", "note": "n", "sources": [{"url": "https://x"}]}
LIVE = {"a": {"id": "a", "headline": "H a", "summary": "s", "date": "2020-01-01", "body": ["s"], "background": BG, "updated": "2026-12-17"},
        "b": {"id": "b", "headline": "H b", "summary": "s", "date": "2020-01-02", "body": ["s"]},
        "w": {"id": "w", "headline": "H w", "summary": "s", "date": "2020-01-03", "body": ["s"]}}


def cand(**over):
    c = {k: dict(v) for k, v in LIVE.items()}
    for k, v in over.items():
        if v is None: c.pop(k, None)
        else: c[k] = dict(c[k], **v) if k in c else v
    return c


class Compare(unittest.TestCase):
    def test_identical_candidate_is_clean(self):
        p, new = K.compare(cand(), LIVE, set(), {})
        self.assertEqual(sum(len(v) for v in p.values()), 0); self.assertEqual(new, 0)

    def test_new_rows_are_info_not_problems(self):
        p, new = K.compare(cand(z={"id": "z"}), LIVE, set(), {})
        self.assertEqual(sum(len(v) for v in p.values()), 0); self.assertEqual(new, 1)

    def test_lost_live_row_is_a_problem_unless_withdrawn(self):
        self.assertEqual(K.compare(cand(b=None), LIVE, set(), {})[0]["lost_rows"], ["b"])
        self.assertEqual(K.compare(cand(b=None), LIVE, {"b"}, {})[0]["lost_rows"], [])

    def test_withdrawn_id_back_in_the_candidate_is_a_problem(self):
        self.assertEqual(K.compare(cand(), LIVE, {"w"}, {})[0]["withdrawn_back"], ["w"])

    def test_unexplained_headline_change_is_overwrite_but_an_approved_correction_is_not(self):
        c = cand(b={"headline": "H b2"})
        self.assertEqual(K.compare(c, LIVE, set(), {})[0]["overwritten"], [("b", "headline")])
        self.assertEqual(K.compare(c, LIVE, set(), {"b": {"headline": "H b2"}})[0]["overwritten"], [])

    def test_older_candidate_background_is_a_regression_newer_is_fine(self):
        old = cand(a={"background": None})
        p = K.compare(old, LIVE, set(), {})[0]; self.assertEqual(p["bg_regressed"], ["a"])
        newer = cand(a={"background": dict(BG, text="t2"), "updated": "2026-12-30"})
        p = K.compare(newer, LIVE, set(), {})[0]; self.assertEqual((p["bg_regressed"], p["overwritten"]), ([], []))
        same_date = cand(a={"background": dict(BG, text="t2")})
        self.assertEqual(K.compare(same_date, LIVE, set(), {})[0]["bg_regressed"], ["a"])

    # the four false passes found by the engineering review (24 Dec 2026)
    def test_a_newer_updated_does_not_excuse_background_removed_or_sources_emptied(self):
        gone = cand(a={"background": None, "updated": "2026-12-30"})
        p = K.compare(gone, LIVE, set(), {})[0]; self.assertEqual(p["bg_regressed"], ["a"]); self.assertIn(("a", "background"), p["overwritten"])
        nosrc = cand(a={"background": dict(BG, sources=[]), "updated": "2026-12-30"})
        p = K.compare(nosrc, LIVE, set(), {})[0]; self.assertEqual(p["bg_regressed"], ["a"])
        # an explicitly listed retraction is the only way to remove it
        p = K.compare(gone, LIVE, set(), {}, frozenset({"a"}))[0]; self.assertEqual(sum(len(v) for v in p.values()), 0)

    def test_every_field_is_compared_not_just_six(self):
        live = {"a": dict(LIVE["a"], countries=["DE"], companies=["x"])}
        for f, v in (("countries", ["FR"]), ("companies", []), ("kind", "z")):
            self.assertIn(("a", f), K.compare({"a": dict(live["a"], **{f: v})}, live, set(), {})[0]["overwritten"], f)

    def test_a_correction_excuses_only_the_approved_values(self):
        x = {"id": "b", "before_headline": "H b", "headline": "H b2", "summary": "s2"}
        ok = cand(b={"headline": "H b2", "summary": "s2"})
        self.assertEqual(K.compare(ok, LIVE, set(), {"b": x})[0]["overwritten"], [])
        wrong = cand(b={"headline": "H b2", "summary": "something else", "body": ["new"], "date": "2021-01-01"})
        self.assertEqual(sorted(K.compare(wrong, LIVE, set(), {"b": x})[0]["overwritten"]), [("b", "body"), ("b", "date"), ("b", "summary")])

    def test_related_may_change_only_to_a_corrected_headline(self):
        rel = lambda h: [{"id": "b", "date": "2020-01-02", "headline": h, "why": ["same country"]}]
        live = {"a": dict(LIVE["a"], related=rel("H b"))}
        co = {"b": {"id": "b", "before_headline": "H b", "headline": "H b2"}}
        self.assertEqual(K.compare({"a": dict(live["a"], related=rel("H b2"))}, live, set(), co)[0]["overwritten"], [])
        self.assertEqual(K.compare({"a": dict(live["a"], related=rel("other"))}, live, set(), co)[0]["overwritten"], [("a", "related")])
        self.assertEqual(K.compare({"a": dict(live["a"], related=rel("H b2"))}, live, set(), {})[0]["overwritten"], [("a", "related")])

    def test_related_may_drop_a_withdrawn_id(self):
        live = {"a": dict(LIVE["a"], related=[{"id": "w", "headline": "H w"}, {"id": "b", "headline": "H b"}])}
        c = {"a": dict(live["a"], related=[{"id": "b", "headline": "H b"}])}
        self.assertEqual(K.compare(c, live, {"w"}, {})[0]["overwritten"], [])
        self.assertEqual(K.compare(c, live, set(), {})[0]["overwritten"], [("a", "related")])

    def test_empty_production_fails(self):
        self.assertEqual(K.compare({}, {}, set(), {})[0]["production_empty"], ["no production rows"])
        self.assertEqual(K.compare(cand(), {}, set(), {})[0]["production_empty"], ["no production rows"])


if __name__ == "__main__":
    unittest.main()
