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


if __name__ == "__main__":
    unittest.main()
