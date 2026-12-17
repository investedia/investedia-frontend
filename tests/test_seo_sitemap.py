"""Sharded sitemaps, last-modified dates and article coverage accounting."""
from datetime import datetime, timezone
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from xml.etree import ElementTree

from tools import seo, seo_sitemap, seo_sitemap_verify

NOW = datetime(2026, 12, 17, 12, 0, tzinfo=timezone.utc)
SUMMARY = " ".join(["Markets reacted to the policy announcement with broad moves across sectors and regions."] * 2)
CONTEXT = "Investors repriced rate expectations after the statement, lifting bond yields and the currency together today."


def tree(file):
    root = ElementTree.parse(file).getroot()
    return [(node.findtext(f"{{{seo.NS}}}loc"), node.findtext(f"{{{seo.NS}}}lastmod")) for node in root]


def article(article_id, published, **extra):
    return {"id": article_id, "headline": f"Central bank decision {article_id}", "summary": SUMMARY, "why_moved": CONTEXT,
            "market_moving": True, "published_at": published, "retrieved_at": published,
            "source": {"name": "Example Wire", "url": f"https://example.com/{article_id}"},
            "location": {"country": "Belgium"}, **extra}


class LastModifiedDates(unittest.TestCase):
    def test_w3c_normalises_data_timestamps(self):
        self.assertEqual(seo_sitemap.w3c("2026-11-02T06:13Z", NOW), "2026-11-02T06:13:00Z")
        self.assertEqual(seo_sitemap.w3c("2026-12-05T15:19:49Z", NOW), "2026-12-05T15:19:49Z")
        self.assertEqual(seo_sitemap.w3c("2026-12-05T16:19:49+01:00", NOW), "2026-12-05T15:19:49Z")
        self.assertEqual(seo_sitemap.w3c("2026-12-03", NOW), "2026-12-03")

    def test_invalid_and_future_timestamps_are_dropped(self):
        for value in ("", None, "yesterday", "2026-13-01", "2026-12-05 15:19", "2027-01-01", "1970-01-01", 5):
            with self.subTest(value=value):
                self.assertIsNone(seo_sitemap.w3c(value, NOW))
        self.assertEqual(seo_sitemap.latest("2026-12-01", "2026-12-02T01:00:00Z", None, "2030-01-01", now=NOW),
                         "2026-12-02T01:00:00Z")
        self.assertIsNone(seo_sitemap.latest(None, "", now=NOW))


class Shards(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.site = Path(temp.name)

    def test_articles_are_split_by_month_and_capped(self):
        urls = [f"/story?id=a{i:07d}" for i in range(seo_sitemap.MAX_URLS + 1)] + ["/story?id=older01"]
        months = {url: "2026-12" for url in urls}
        months["/story?id=older01"] = "2016-01"
        names = [(name, len(rows)) for name, rows in seo_sitemap.shard_names("articles", urls, months)]
        self.assertEqual(names, [("sitemap-articles-2026-12.xml", seo_sitemap.MAX_URLS),
                                 ("sitemap-articles-2026-12-2.xml", 1), ("sitemap-articles-2016-01.xml", 1)])
        with self.assertRaises(ValueError):
            seo_sitemap.shard_names("articles", ["/story?id=nomonth"], {})

    def test_other_sections_keep_their_file_names(self):
        names = [name for name, _ in seo_sitemap.shard_names("history", [f"/h{i}" for i in range(10001)])]
        self.assertEqual(names, ["sitemap-history-1.xml", "sitemap-history-2.xml"])
        self.assertEqual(seo_sitemap.shard_names("pages", []), [])

    def test_index_lastmod_is_the_newest_child_entry_and_hosts_are_canonical(self):
        (self.site / "sitemap-articles-1999-01.xml").write_text("stale")
        sections = {"articles": ["/story?id=b0000001", "/story?id=b0000002"], "pages": ["/", "/privacy"]}
        lastmod = {"/story?id=b0000001": "2026-12-01T08:00:00Z", "/story?id=b0000002": "2026-12-02T09:30:00Z",
                   "/privacy": "2026-10-22"}
        months = {"/story?id=b0000001": "2026-12", "/story?id=b0000002": "2026-12"}
        shards = seo_sitemap.write(self.site, sections, lastmod, months)
        self.assertFalse((self.site / "sitemap-articles-1999-01.xml").exists())
        index = dict(tree(self.site / "sitemap.xml"))
        self.assertEqual(index, {seo.SITE + "/sitemap-articles-2026-12.xml": "2026-12-02T09:30:00Z",
                                 seo.SITE + "/sitemap-pages.xml": "2026-10-22"})
        pages = dict(tree(self.site / "sitemap-pages.xml"))
        self.assertEqual(pages, {seo.SITE + "/": None, seo.SITE + "/privacy": "2026-10-22"})
        self.assertEqual([s["urls"] for s in shards], [2, 2])
        for file in self.site.glob("sitemap*.xml"):
            for loc, _ in tree(file):
                self.assertTrue(loc.startswith("https://www.investedia.com/"), loc)

    def test_a_url_in_two_sections_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "more than one sitemap"):
            seo_sitemap.write(self.site, {"pages": ["/a"], "education": ["/a"]}, {})


class ArticleCoverage(unittest.TestCase):
    """Every library article is listed exactly once, or excluded with a stated reason."""

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.site = site = Path(temp.name)
        globe = site / "assets/globe"
        (globe / "library").mkdir(parents=True)
        (globe / "library-days").mkdir()
        (globe / "library-index").mkdir()
        (site / "assets/intelligence").mkdir()
        records = [
            article("good0001", "2026-11-30T10:00:00Z", backfilled_at="2026-12-10T07:00:00Z"),
            article("good0002", "2026-12-01T10:00:00Z"),
            {**article("thin0001", "2026-12-01T11:00:00Z"), "summary": "Too short."},
            {**article("xdup0001", "2026-12-01T12:00:00Z"), "source": {"name": "Example Wire", "url": "https://example.com/good0002"}},
            article("wdrn0001", "2026-12-01T13:00:00Z"),
            article("rest0001", "2026-12-01T14:00:00Z"),  # in the library, never reviewed
        ]
        for record in records:
            (globe / "library" / (record["id"] + ".json")).write_text(json.dumps(record))
        (globe / "library-days/ids.json").write_text("{}")
        (globe / "iso.json").write_text(json.dumps({"Belgium": "BE"}))
        (globe / "library-index/all.json").write_text(json.dumps([{"id": r["id"]} for r in records]))
        reviewed = [{"id": r["id"], "indexable": True, "reviewed_at": "2026-12-10", "status": "published"}
                    for r in records if r["id"] != "rest0001"]
        (site / "assets/intelligence/seo-publication.json").write_text(json.dumps(
            {"schema": "investedia.seo-publication.v1", "articles": reviewed}))
        for record in records:
            record["status"] = "published"
            (globe / "library" / (record["id"] + ".json")).write_text(json.dumps(record))
        patcher = mock.patch.object(seo, "withdrawn_ids", return_value={"wdrn0001"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_every_library_article_is_listed_once_or_excluded_with_a_reason(self):
        listed = [a["id"] for a in seo.pilot_articles(self.site)]
        self.assertEqual(sorted(listed), ["good0001", "good0002"])
        self.assertEqual(len(listed), len(set(listed)))
        totals, reasons = seo_sitemap_verify.coverage(self.site, set(listed), classify=True)
        universe = {"good0001", "good0002", "thin0001", "xdup0001", "wdrn0001", "rest0001"}
        self.assertEqual(set(listed) | set(reasons), universe)
        self.assertFalse(set(listed) & set(reasons))
        self.assertTrue(reasons["wdrn0001"].startswith("withdrawn"))
        self.assertIn("quality gate", reasons["thin0001"])
        self.assertIn("duplicate", reasons["xdup0001"])
        self.assertEqual(reasons["rest0001"], seo_sitemap_verify.NOT_SELECTED)
        self.assertEqual(totals["library_articles"], 6)
        self.assertEqual(totals["listed"], 2)
        self.assertEqual(totals["unselected_quality_gate"], {"passes the automatic quality gate": 1})

    def test_article_lastmod_uses_the_latest_content_timestamp(self):
        rows = {a["id"]: seo_sitemap.latest(*a["modified"], now=NOW) for a in seo.pilot_articles(self.site)}
        self.assertEqual(rows, {"good0001": "2026-12-10T07:00:00Z", "good0002": "2026-12-01T10:00:00Z"})


if __name__ == "__main__":
    unittest.main()
