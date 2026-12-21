"""/companies stays fast: logos never hold the load event (17 Dec 2026; the live page took 10-19 s to load)."""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class CompaniesSpeed(unittest.TestCase):
    def test_globe_requests_logos_only_after_load_and_only_when_visible(self):
        js = (ROOT / "assets/js/company-globe.js").read_text(encoding="utf-8")
        self.assertNotIn("for (const c of items) { const i = img(c.logo)", js, "every logo must not be requested up front")
        self.assertIn("addEventListener('load', () => { pageLoaded = true; pump(); }", js)
        self.assertIn("if (shown) want(vis.map(v => v[0].logo), redraw)", js)
        self.assertRegex(js, r"LIMIT = \d+")

    def test_card_logos_are_lazy_async_and_sized(self):
        js = (ROOT / "assets/js/companies.js").read_text(encoding="utf-8")
        tag = re.search(r'const logo = c => c\.logo \? `(<img[^`]*>)`', js).group(1)
        for attr in ('loading="lazy"', 'decoding="async"', 'width="44"', 'height="44"'):
            self.assertIn(attr, tag)

    def test_published_copies_match_sources(self):
        for name in ("companies.js", "company-globe.js"):
            self.assertEqual((ROOT / "assets" / name).read_bytes(), (ROOT / "assets/js" / name).read_bytes(), name)


if __name__ == "__main__":
    unittest.main()
