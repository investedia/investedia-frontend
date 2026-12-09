"""Search answer card (V3 S1, assets/js/peek.js): regressions found in review of #442 (9 Dec 2026)."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
COPIES = [ROOT / "assets/js/peek.js", ROOT / "assets/peek.js"]


class SearchAnswerCard(unittest.TestCase):
    def test_country_flag_is_live_code(self):
        # The country card's flag was once swallowed by a trailing // comment on the same line.
        for f in COPIES:
            src = f.read_text(encoding="utf-8")
            card = [l for l in src.splitlines() if "icon=`<img src=\"${ROOT}assets/globe/flags/" in l]
            self.assertTrue(card, f"{f.name}: country card sets a flag icon")
            for l in card:
                self.assertNotIn("//", l[: l.index("icon=")], f"{f.name}: flag assignment is not inside a line comment")

    def test_economy_cache_is_page_level_and_retried(self):
        for f in COPIES:
            src = f.read_text(encoding="utf-8")
            self.assertLess(src.index("let ECON = null"), src.index("function searchUI"), f"{f.name}: one economy fetch per page load")
            self.assertRegex(src, re.compile(r"if \(!j\) ECON = null"), f"{f.name}: a failed or empty fetch is retried")
            self.assertEqual(src.count("let ECON"), 1, f"{f.name}: a single cache")


if __name__ == "__main__":
    unittest.main()
