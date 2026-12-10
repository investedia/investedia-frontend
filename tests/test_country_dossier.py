"""Country dossier data block (tools/seo.py country_dossier, V3 E1): values can never break out of the <script>."""
import json
import pathlib
import re
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import seo  # noqa: E402

HOSTILE = '</script><!--<script>alert(1)</script>'


class CountryDossierBlock(unittest.TestCase):
    def build(self):
        site = pathlib.Path(tempfile.mkdtemp())
        (site / "data").mkdir()
        (site / "assets/globe/briefs").mkdir(parents=True)
        (site / "data/companies.json").write_text(json.dumps({"companies": [
            {"slug": "x", "name": "Acme " + HOSTILE, "cc": "jp", "listings": [], "sources": []}]}))
        (site / "assets/globe/briefs/jp.json").write_text(json.dumps({
            "from": "2026-12-01", "to": "2026-12-07", "n": 1, "sources": 1, "lines": [{"x": "Headline " + HOSTILE, "id": "n1"}]}))
        (site / "assets/country-dossier.js").write_text("/* test */")
        economy = {"source": "World Bank", "source_url": "https://data.worldbank.org", "license": "CC BY 4.0", "asof": "2026-11-02",
                   "countries": {"JP": {"gdp": [2025, 4.4e12], "growth": [[2024, 0.1], [2025, 1.2]]}, "1W": {"growth": [[2025, 2.9]]}}}
        return seo.country_dossier(site, economy, {"Japan": "JP"})("JP")

    def test_no_raw_angle_bracket_inside_the_data_block(self):
        html = self.build()
        payload = re.search(r'<script type="application/json" id="cd-data">(.*?)</script>', html, re.S).group(1)
        self.assertNotIn("<", payload)
        data = json.loads(payload)
        self.assertIn(HOSTILE, data["companies"][0]["name"])
        self.assertIn(HOSTILE, data["brief"]["lines"][0]["x"])

    def test_one_script_close_per_script(self):
        html = self.build()
        self.assertEqual(html.count("</script>"), 2)


if __name__ == "__main__":
    unittest.main()
