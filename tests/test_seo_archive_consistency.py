"""tools/seo_archive_consistency.py finds withdrawn ids that leak into discovery and corrected articles with inconsistent metadata."""
import hashlib, json, pathlib, tempfile, unittest

from tools import seo_archive_consistency as C

CANON = C.CANON
WD = {"hwithdrawn0": {"id": "hwithdrawn0"}}
CO = {"hcorrected0": {"id": "hcorrected0", "headline": "New headline (June 2006)", "before_headline": "Old headline (April 2006)",
                      "summary": "A corrected summary of the event for this article.", "date": "2006-06-07"}}


def build(root, mutate=None):
    root = pathlib.Path(root); hist = root / "assets/history"
    def shard(kind, rows):
        body = json.dumps({"rows": rows}, separators=(",", ":"))
        name = f"{kind}/2006-0-{hashlib.sha256(body.encode()).hexdigest()[:10]}.json"
        (hist / kind).mkdir(parents=True, exist_ok=True); (hist / name).write_text(body); return {"file": name, "rows": len(rows)}
    art = {"id": "hcorrected0", "headline": CO["hcorrected0"]["headline"], "date": "2006-06-07", "related": []}
    seo = {"id": "hcorrected0", "canonical": CANON + "hcorrected0", "title": "New headline (June 2006) | Investedia",
           "description": "A corrected summary of the event for this article.", "jsonld": {"headline": art["headline"], "about": {"name": art["headline"], "startDate": "2006-06-07"}}}
    search = {"id": "hcorrected0", "title": art["headline"], "date": "2006-06-07"}
    parts = {"articles": [shard("articles", [art])], "seo": [shard("seo", [seo])], "search": [shard("search", [search])], "explorer": [shard("explorer", [])], "find": []}
    (hist / "index.json").write_text(json.dumps(parts))
    (root / "assets/seo-history").mkdir(parents=True); (root / "assets/globe/archive").mkdir(parents=True)
    (root / "assets/seo-history/00.json").write_text(json.dumps({"hcorrected0": {"file": parts["articles"][0]["file"], "links": []}}))
    (root / "assets/globe/archive/2006.json").write_text("{}")
    (root / "sitemap-history-1.xml").write_text(f"<urlset><url><loc>{CANON}hcorrected0</loc></url></urlset>")
    if mutate: mutate(root)


class ArchiveSeo(unittest.TestCase):
    def run_case(self, mutate=None):
        with tempfile.TemporaryDirectory() as d:
            build(d, mutate); return C.check(d, WD, CO)

    def test_clean_site_has_no_problems(self):
        self.assertEqual(self.run_case(), [])

    def test_withdrawn_id_in_the_sitemap_is_found(self):
        p = self.run_case(lambda r: (r / "sitemap-history-1.xml").write_text((r / "sitemap-history-1.xml").read_text().replace("</urlset>", f"<url><loc>{CANON}hwithdrawn0</loc></url></urlset>")))
        self.assertTrue(any("withdrawn hwithdrawn0: in a history sitemap" in x for x in p), p)

    def test_withdrawn_id_in_the_globe_archive_is_found(self):
        p = self.run_case(lambda r: (r / "assets/globe/archive/2006.json").write_text('{"x":"hwithdrawn0"}'))
        self.assertTrue(any("Globe archive" in x for x in p), p)

    def test_withdrawn_id_in_a_related_link_is_found(self):
        def m(r):
            i = r / "assets/seo-history/00.json"; d = json.loads(i.read_text()); d["hcorrected0"]["links"] = [["/history?id=hwithdrawn0", "x"]]; i.write_text(json.dumps(d))
        self.assertTrue(any("related links" in x for x in self.run_case(m)))

    def test_wrong_canonical_and_stale_headline_are_found(self):
        def m(r):
            for p in (r / "assets/history/seo").glob("*.json"):
                d = json.loads(p.read_text()); d["rows"][0]["canonical"] = "https://www.investedia.com/history?id=other"; d["rows"][0]["jsonld"]["headline"] = "Old headline (April 2006)"; p.write_text(json.dumps(d))
        p = self.run_case(m)
        self.assertTrue(any("canonical" in x for x in p) and any("jsonld headline differs" in x for x in p), p)

    def test_missing_from_sitemap_is_found(self):
        p = self.run_case(lambda r: (r / "sitemap-history-1.xml").write_text("<urlset></urlset>"))
        self.assertTrue(any("sitemap has it 0 times" in x for x in p), p)


if __name__ == "__main__":
    unittest.main()
