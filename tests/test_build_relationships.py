import json
from pathlib import Path
import tempfile
import unittest

from tools.build_relationships import build, filing_url, project_url


FILING = "https://www.sec.gov/Archives/edgar/data/42/000000004220000001/filing.htm"
WDI = "https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG?locations=US"
COMPANY = "lei:ABCDEFGHIJKLMNOPQRST"
FACILITY_BATCH = "facilities/wri-power-plants"
ARTICLE_BATCH = "historical/test"
COMPANY_BATCH = "company/test"


class BuildRelationshipsTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.output = self.root / "output"
        self.write("data/releases/ledger.json", {"batches": [
            self.batch(ARTICLE_BATCH, "historical-articles"),
            self.batch(COMPANY_BATCH, "company-registry"),
            self.batch(FACILITY_BATCH, "facilities"),
        ]})
        self.write("data/releases/licence-holds.json", {"held_draft_ids": ["withdrawn"], "held_series": ["HELD"]})
        self.write("assets/history/index.json", {"articles": [{"file": "articles/a.json"}]})
        self.write("data/historical-articles/integration/company-pages.json", {"pages": {"issuer": {"id": COMPANY}}})
        self.write("data/company-intel/test.json", {"companies": [
            {"id": COMPANY, "status": "publication_ready", "ids": {"cik": "0000000042", "wikidata": "Q10"}},
            {"id": "q:Q10", "status": "publication_ready", "private": True, "ids": {"cik": 42, "wikidata": "Q10"}},
        ]})
        self.write("assets/globe/iso.json", {"United States": "US", "Canada": "CA"})
        self.write("assets/globe/economy-history/US.json", {"country": "US", "frequency": "annual", "series": {
            "growth": {"code": "NY.GDP.MKTP.KD.ZG", "values": [[2020, 0], [2021, None]]},
            "held": {"code": "HELD", "values": [[2020, 1]]},
        }})
        self.write("data/facilities/power-plants.json", {"facilities": [{
            "id": "gppd:example", "la": 0, "lo": 10, "iso2": "CA", "commissioned": 1980,
            "verification": {"wikidata": "Q99", "checked": "2026-11-11"},
            "owner_candidates": [{"id": COMPANY}],
            "owners_verified": [
                {"id": "q:Q10", "role": "owner", "source": "Wikidata Q99 P127 (CC0)"},
                {"id": COMPANY, "role": "operator", "source": "Wikidata Q99 P137 (CC0)"},
                {"id": COMPANY, "role": "owner", "source": "Wikidata Q98 P127 (CC0)"},
            ],
        }]})

    @staticmethod
    def batch(identifier, dataset):
        return {"id": identifier, "dataset": dataset, "status": "published", "approved_by": "owner", "approved_at": "2026-01-01"}

    def write(self, name, data):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(data), encoding="utf-8")

    def get(self, name):
        return json.loads((self.output / name).read_text(encoding="utf-8"))

    @staticmethod
    def article(identifier, **overrides):
        return dict({"id": identifier, "batch": ARTICLE_BATCH, "published": True, "date": "2020-01-03",
                     "headline": identifier, "event_type": "acquisition", "sources": [{"url": FILING}],
                     "companies": [{"cik": 42, "entity_id": None}], "countries": ["US", "CA", "US", "XX"]}, **overrides)

    def test_build_joins_released_records_preserving_dates_and_claim_roles(self):
        chart = {"indicator": "NY.GDP.MKTP.KD.ZG", "url": WDI, "event_year": 2020, "points": [["2020", 0]]}
        self.write("assets/history/articles/a.json", {"rows": [
            self.article("first", macro_charts=[chart, dict(chart, indicator="HELD", url=WDI.replace("NY.GDP.MKTP.KD.ZG", "HELD"))]),
            self.article("second", date="2020-06-02", companies=[{"cik": "0000000042", "entity_id": COMPANY}]),
            self.article("third", date="2021-01-05", macro_charts=[dict(chart, event_year=2021, points=[[2021, 2]])]),
            self.article("withdrawn", draft_id="withdrawn"),
            self.article("unreleased", batch="historical/other"),
            self.article("private", published=False),
            self.article("held", editorial_status="editorial-hold"),
        ]})
        stats = build(self.root, self.output)
        self.assertEqual(stats["articles"], 3)
        self.assertEqual(stats["new_company_timeline_events"], 2)
        companies = self.get("companies.json")
        self.assertEqual(companies["pages"], {"issuer": COMPANY})
        self.assertEqual([(r["id"], r["date"], r["source"]) for r in companies["events"][COMPANY]],
                         [("first", "2020-01-03", FILING), ("third", "2021-01-05", FILING)])
        articles = self.get("articles/a.json")
        self.assertEqual(set(articles), {"first", "second", "third"})
        self.assertEqual(articles["first"]["countries"], ["CA", "US"])
        self.assertEqual(articles["first"]["indicators"], [
            {"country": "US", "series": "NY.GDP.MKTP.KD.ZG", "period": 2020, "source": WDI},
        ])
        self.assertNotIn("indicators", articles["third"])
        self.assertEqual([(r["id"], r["date"], r["shared_id"]) for r in self.get("related.json")["first"]["rows"]],
                         [("second", "2020-06-02", "cik:0000000042")])
        self.assertEqual(self.get("article-countries.json")["first"]["countries"], ["CA", "US"])
        claims = self.get("facilities.json")
        self.assertEqual([(r["role"], r["company"], r["country"], r["checked"]) for r in claims],
                         [("operator", COMPANY, "CA", "2026-11-11"), ("owner", COMPANY, "CA", "2026-11-11")])
        self.assertNotIn("date", claims[1])
        self.assertEqual(claims[1]["source"], "https://www.wikidata.org/wiki/Q99#P127")

    def test_ambiguous_identifiers_and_weak_sources_leave_no_links(self):
        self.write("data/company-intel/test.json", {"companies": [
            {"id": entity, "status": "publication_ready", "ids": {"cik": 42, "wikidata": "Q10"}}
            for entity in (COMPANY, "lei:ZZZZZZZZZZZZZZZZZZZZ")
        ]})
        self.write("assets/history/articles/a.json", {"rows": [self.article("first"), self.article("second")]})
        build(self.root, self.output)
        self.assertEqual(self.get("companies.json")["events"], {})
        self.assertEqual([row["role"] for row in self.get("facilities.json")], ["operator"])
        self.assertEqual(self.get("related.json"), {})
        self.assertIsNone(filing_url([FILING.replace("www.sec.gov", "example.com")], "0000000042"))
        self.assertIsNone(filing_url([FILING], "0000000043"))
        self.assertIsNone(project_url(["https://d-portal.org/ctrack.html#view=act&aid=ABC-1234"], "iati:ABC-123"))

    def test_sources_for_listings_parent_and_investment_exposure(self):
        parent = "lei:ZZZZZZZZZZZZZZZZZZZZ"
        issuer = "CO:CIK0000000042"
        equity = "EQ:XNAS:TEST"
        self.write("data/registry.json", {"companies": {issuer: {"id": issuer, "cik": 42, "listings": [equity]}},
                                        "assets": {equity: {"company": issuer, "verify": {"method": "sec-company-tickers"}}}})
        self.write("data/company-intel/test.json", {"companies": [
            {"id": COMPANY, "status": "publication_ready", "ids": {"cik": 42},
             "relationships": {"gleif_direct_parent": parent[4:]}},
            {"id": parent, "status": "publication_ready"},
        ]})
        filing = FILING.removesuffix("filing.htm")
        self.write("assets/history/articles/a.json", {"rows": [self.article("result", sources=[{"url": filing}])]})
        verification = {"category": "B", "link": [{"url": "https://eia.gov"}],
                        "listing": {"cik": 42, "source_url": "https://data.sec.gov/submissions/CIK0000000042.json"}}
        exposure = {"type": "E3", "listed_entity_id": COMPANY, "owner_match": "id", "verification": verification}
        self.write("assets/globe/projects-invest.json", {"projects": [
            {"id": "public", "exposures": [exposure]},
            {"id": "internal", "exposures": [dict(exposure, verification=dict(verification, internal_only=["hold"]))]},
        ]})
        stats = build(self.root, self.output)
        self.assertEqual(stats["financial_event_listed_issuer_links"], 1)
        self.assertEqual(self.get("articles/a.json")["result"]["listed_issuers"][issuer]["registry_listings"], [equity])
        edge = self.get("corporate/0.json")[0]
        self.assertEqual((edge["id"], edge["role"], edge["parent"]["id"]), (COMPANY, "direct_accounting_parent", parent))
        self.assertEqual([edge["id"] for edge in self.get("project-exposure.json")], ["public"])

    def test_source_series_and_period_guard_market_movement(self):
        url = "https://data.bis.org/topics/XRU/BIS,WS_XRU,1.0/M.CA.CAD.E"
        chart = {"kind": "fx", "url": url, "event_month": "2020-01", "unit": "CAD per USD",
                 "points": [["2019-12", 1.31], ["2020-01", 1.32]]}
        rows = [self.article("good", sources=[{"url": url}], event_type="currency-move",
                             companies=[], assets=[{"id": "FX:USDCAD"}], chart=chart)]
        rows.append(dict(rows[0], id="wrong-unit", chart=dict(chart, unit="USD per CAD")))
        rows.append(dict(rows[0], id="missing-month", chart=dict(chart, points=chart["points"][1:])))
        policy = "https://data.bis.org/topics/CBPOL/BIS,WS_CBPOL,1.0/D.CA"
        rows.append(self.article("rate", companies=[], sources=[{"url": policy}], event_type="central-bank-meeting"))
        self.write("assets/history/articles/a.json", {"rows": rows})
        stats = build(self.root, self.output)
        self.assertEqual(stats["economic_events_with_observed_market_movement"], 1)
        linked = self.get("articles/a.json")
        self.assertEqual(linked["good"]["market_observation"]["from_period"], "2019-12")
        self.assertNotIn("market_observation", linked["wrong-unit"])
        self.assertNotIn("market_observation", linked["missing-month"])
        self.assertEqual(linked["rate"]["market_context"]["relation"], "same_month_observation")
        self.assertEqual(linked["rate"]["market_context"]["id"], "good")
        self.assertEqual(linked["rate"]["market_context"]["source"], policy)


    def test_exact_project_links_across_dates_and_removes_stale_shards(self):
        project = "https://projects.worldbank.org/en/projects-operations/project-detail/P123456"
        attrs = {"projects": [{"id": "wb:P123456"}], "sources": [{"url": project}], "companies": []}
        self.write("assets/history/articles/a.json", {"rows": [
            self.article("a", **attrs),
            self.article("b", date="2025-01-01", **attrs),
            self.article("c", **dict(attrs, sources=[{"url": project + "7"}])),
        ]})
        build(self.root, self.output)
        first = self.get("related.json")
        self.assertEqual(first["a"]["rows"][0]["id"], "b")
        self.assertEqual(first["b"]["rows"][0]["date"], "2020-01-03")
        self.assertNotIn("c", first)
        self.write("assets/history/index.json", {"articles": []})
        build(self.root, self.output)
        self.assertFalse((self.output / "articles/a.json").exists())


if __name__ == "__main__":
    unittest.main()
