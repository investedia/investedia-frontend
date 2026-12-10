"""WCAG AA contrast on Pricing and Education (9 Dec 2026). Checks the declared colours of the text that failed axe
(dark and light theme) against the surfaces they sit on, so a later edit cannot quietly bring the failures back.
Full audit (axe color-contrast, forced :hover/:focus-visible, desktop + phone, both themes) is in the PR."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PRICING = (ROOT / "src/pages/site/pricing.html").read_text(encoding="utf-8")
EDUCATION = (ROOT / "src/pages/learn/education.html").read_text(encoding="utf-8")


def lum(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def ratio(a, b):
    la, lb = lum(a), lum(b)
    return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)


def colour(css, selector):
    m = re.search(re.escape(selector) + r"\{[^}]*?color:(#[0-9a-fA-F]{6})", css)
    assert m, "no colour declared for " + selector
    return m.group(1)


class Contrast(unittest.TestCase):
    AA = 4.5

    def test_pricing_dark_small_text(self):
        card = "#0b0b0d"  # rgba(11,11,13,.92) over the near-black page
        for sel in (".pr-sub", ".pr-fine", ".pr-key"):
            self.assertGreaterEqual(ratio(colour(PRICING, sel), card), self.AA, sel)

    def test_pricing_light_mode_exists_and_passes(self):
        self.assertIn("html[data-theme=light] :is(.pr-card,.pr-cmp){background:#fff", PRICING)
        for sel, bg in ((
            "html[data-theme=light] :is(.pr-sub,.pr-fine,.pr-key)", "#ffffff"), ("html[data-theme=light] .pr-lead", "#f7f7f8"),
            ("html[data-theme=light] .pr-price.s", "#ffffff"), ("html[data-theme=light] :is(.pr li.pr-g,.pr-cmp tr.grp td,.pp-eb)", "#fff7f0"),
            ("html[data-theme=light] .st.a", "#ffffff"), ("html[data-theme=light] .st.p", "#ffffff"), ("html[data-theme=light] .st.l", "#ffffff"),
            ("html[data-theme=light] .pr-chip.o", "#fff4eb"), ("html[data-theme=light] .pr-cmp th", "#ffffff"), ("html[data-theme=light] .pr-faq p", "#f7f7f8")):
            self.assertGreaterEqual(ratio(colour(PRICING, sel), bg), self.AA, sel)

    def test_inline_links_are_not_colour_only(self):
        # WCAG 1.4.1 (axe link-in-text-block, QA 10 Dec): the waitlist consent's privacy link sits inside a sentence
        self.assertRegex(PRICING, r"\.pp-ck a\{[^}]*text-decoration:underline")

    def test_education_certificates(self):
        self.assertGreaterEqual(ratio(colour(EDUCATION, ".mini.beg .mk,.mini.beg .wmk"), "#fbfbfa"), self.AA)
        self.assertGreaterEqual(ratio(colour(EDUCATION, ".mini:not(.beg) .wmk"), "#000000"), self.AA)


if __name__ == "__main__":
    unittest.main()
