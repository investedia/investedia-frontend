"""One article count and one company count across the site (COUNTS.md, 17 Dec 2026)."""
import json
import os
import pathlib
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools import seo  # noqa: E402


def load(rel):
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))


def rows(data):
    return data if isinstance(data, list) else data.get("rows") or data.get("articles") or []


class ArticleCount(unittest.TestCase):
    def test_archive_publishes_unique_published_articles(self):
        meta = load("assets/globe/archive/meta.json")
        ids = set()
        for i in range(1, load("assets/globe/library-index/meta.json")["all_parts"] + 1):
            ids |= {r["id"] for r in rows(load(f"assets/globe/library-index/all-{i}.json")) if r.get("id") and (r.get("h") or "").strip()}
        for part in load("assets/history/index.json")["library"]:
            ids |= {r["id"] for r in rows(load("assets/history/" + part["file"])) if r.get("id") and (r.get("h") or "").strip()}
        dropped = load("assets/globe/archive/duplicates.json")["dropped"]
        self.assertLessEqual(set(dropped), ids)
        self.assertEqual(meta["articles"], len(ids) - len(dropped))
        self.assertEqual(meta["counts"]["duplicates"], len(dropped))
        self.assertEqual(meta["articles"], meta["total"] + meta["counts"]["without_place"])

    def test_site_stats_takes_the_archive_count_not_a_sum(self):
        stats = load("assets/globe/site-stats.json")
        self.assertEqual(stats["articles"], load("assets/globe/archive/meta.json")["articles"])
        mirror = ROOT / "docs/assets/globe/site-stats.json"
        if mirror.exists():
            self.assertEqual(json.loads(mirror.read_text(encoding="utf-8")), stats)

    def test_homepage_ignores_the_live_service_totals_for_articles_and_companies(self):
        page = (ROOT / "src/pages/site/index.html").read_text(encoding="utf-8")
        self.assertIn("const { sources, articles, companies, ...rest } = d.stats", page)


class CompanyCount(unittest.TestCase):
    def test_site_stats_companies_are_the_sitemap_profiles(self):
        stats = load("assets/globe/site-stats.json")
        routes = seo.company_profile_routes(ROOT)
        self.assertEqual(stats["companies"], len(routes))
        self.assertEqual(stats["company_profiles"]["directory"] + stats["company_profiles"]["registry"], stats["companies"])
        self.assertEqual(len(routes), len(set(routes)))
        self.assertFalse([r for r in routes if seo.REGISTRY_PAGE.fullmatch(r)], "registry browse pages are not profiles")

    def test_counting_writes_nothing(self):
        watched = [ROOT / "countries.html", ROOT / "companies.html", ROOT / "assets/seo-registry.json",
                   *sorted((ROOT / "companies").glob("*.html"))[:20]]
        before = {p: (p.stat().st_mtime_ns if p.exists() else None) for p in watched}
        seo.company_profile_routes(ROOT)
        self.assertEqual(before, {p: (p.stat().st_mtime_ns if p.exists() else None) for p in watched})

    def test_deploy_writes_the_sitemap_count_into_site_stats(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = pathlib.Path(tmp)
            (site / "assets/globe").mkdir(parents=True)
            (site / "assets/globe/site-stats.json").write_text('{"articles":7,"companies":1,"projects":2}', encoding="utf-8")
            n = seo.publish_company_count(site, ["/companies/a", "/companies/registry-1", "/company?id=q%3AQ1", "/companies/a"])
            stats = json.loads((site / "assets/globe/site-stats.json").read_text(encoding="utf-8"))
        self.assertEqual(n, 2)
        self.assertEqual(stats, {"articles": 7, "companies": 2, "projects": 2, "company_profiles": {"directory": 1, "registry": 1}})

    def test_companies_page_carries_the_count_in_its_html(self):
        stats = load("assets/globe/site-stats.json")
        for rel in ("companies.html", "companies/index.html", "docs/companies.html", "docs/companies/index.html"):
            page = (ROOT / rel).read_text(encoding="utf-8")
            self.assertIn(f'<div id="co" data-view="list" data-companies="{stats["companies"]}" '
                          f'data-registry="{stats["company_profiles"]["registry"]}">', page, rel)

    def test_deploy_stamps_the_count_into_the_companies_page(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = pathlib.Path(tmp)
            (site / "companies").mkdir()
            for rel in ("companies.html", "companies/index.html"):
                (site / rel).write_text('<main><div id="co" data-view="list" data-companies="1" data-registry="0"></div></main>', encoding="utf-8")
            seo.publish_company_count(site, ["/companies/a", "/companies/b", "/company?id=q%3AQ1"])
            for rel in ("companies.html", "companies/index.html"):
                self.assertEqual((site / rel).read_text(encoding="utf-8"),
                                 '<main><div id="co" data-view="list" data-companies="3" data-registry="1"></div></main>')
            (site / "companies.html").write_text("<main></main>", encoding="utf-8")
            with self.assertRaises(ValueError):
                seo.stamp_company_count(site, 3, 1)

    def test_companies_page_uses_site_stats(self):
        js = (ROOT / "assets/js/companies.js").read_text(encoding="utf-8")
        self.assertIn("get('assets/globe/site-stats.json')", js)
        self.assertNotIn("${cos.length} companies so far", js)
        self.assertNotIn("${i.companies.toLocaleString", js)


if __name__ == "__main__":
    unittest.main()


class CompanyIdentity(unittest.TestCase):
    """A company is one profile whatever happens to its articles: withdrawing or holding an article must not split it
    into a directory profile plus a registry profile (D25, 21 Dec 2026: Komercni banka, KBC, Intesa Sanpaolo)."""

    def test_identity_map_covers_companies_without_published_events(self):
        from tools import seo_history
        _, pages = seo_history.published_articles(ROOT)
        ids = seo_history.company_identities(ROOT, pages)
        self.assertEqual(ids.get("komercni-banka"), "lei:IYKCAVNFR8QGF00HV840")
        self.assertNotIn("komercni-banka", pages)  # its only article is withdrawn
        self.assertTrue(set(pages.items()) <= set(ids.items()))

    def test_withdrawn_article_does_not_add_a_registry_profile(self):
        routes = set(seo.company_profile_routes(ROOT))
        for company_id in ("lei%3AIYKCAVNFR8QGF00HV840", "lei%3A213800X3Q9LSAKRUWY91", "lei%3A2W8N8UU78PMDQKZENC08"):
            self.assertNotIn("/company?id=" + company_id, routes)
        self.assertIn("/companies/komercni-banka", routes)

    def test_identity_file_holds_identity_only(self):
        index = load("assets/history/index.json")["companies"]
        data = load("assets/history/" + index["identities"])
        self.assertTrue(data and all(isinstance(k, str) and isinstance(v, str) for k, v in data.items()))
        self.assertEqual(load("docs/assets/history/index.json"), load("assets/history/index.json"))
