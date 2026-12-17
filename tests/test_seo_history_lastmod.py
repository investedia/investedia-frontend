"""History page lastmod = the later of the batch approval date and the date sourced background was added."""
import unittest

from tools import seo_history


class HistoryLastmod(unittest.TestCase):
    def test_enrichment_moves_lastmod_forward(self):
        self.assertEqual(seo_history.lastmod("2026-12-03", {"updated": "2026-12-17"}), "2026-12-17")

    def test_older_update_never_moves_it_back(self):
        self.assertEqual(seo_history.lastmod("2026-12-20", {"updated": "2026-12-17"}), "2026-12-20")

    def test_no_update_keeps_the_approval_date(self):
        self.assertEqual(seo_history.lastmod("2026-12-03", {}), "2026-12-03")

    def test_no_dates_gives_none(self):
        self.assertIsNone(seo_history.lastmod(None, {}))
        self.assertEqual(seo_history.lastmod(None, {"updated": "2026-12-17"}), "2026-12-17")


if __name__ == "__main__":
    unittest.main()
