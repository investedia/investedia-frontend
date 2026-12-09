"""The Globe history archive stays consistent: layout, counts and the website mirror (V3 tracker 3.2, 8 Dec 2026)."""
import datetime
import json
import os
import re
import subprocess
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ARC = os.path.join(ROOT, "assets/globe/archive")


def load(name):
    with open(os.path.join(ARC, name), encoding="utf-8") as f:
        return json.load(f)


class GlobeArchive(unittest.TestCase):
    def test_layout_matches_meta(self):
        meta = load("meta.json")
        files = {n for n in os.listdir(ARC) if re.fullmatch(r"(\d{4}|\d{4}-\d{2})\.json", n)}
        expected = set()
        for y in meta["years"]:
            expected |= {m + ".json" for m in meta["split"][y]} if y in meta["split"] else {y + ".json"}
        self.assertEqual(files, expected, "archive files and meta.json disagree (rebuild with tools/globe-news/build_globe_archive.py)")

    def test_counts_ids_and_months(self):
        meta, seen, total = load("meta.json"), set(), 0
        for name in sorted(os.listdir(ARC)):
            if not re.fullmatch(r"(\d{4}|\d{4}-\d{2})\.json", name):
                continue
            d = load(name)
            for r in d["rows"]:
                self.assertNotIn(r[0], seen, "duplicate id " + r[0])
                seen.add(r[0])
                self.assertTrue(r[1] and -90 <= r[4] <= 90 and -180 <= r[5] <= 180)
            total += len(d["rows"])
            if "m" in d:  # month file: every row belongs to its month
                for r in d["rows"]:
                    self.assertEqual(datetime.datetime.fromtimestamp(r[3] * 60, datetime.timezone.utc).strftime("%Y-%m"), d["m"])
        self.assertEqual(total, meta["total"])
        self.assertEqual(total, sum(meta["years"].values()))
        self.assertEqual(total, sum(meta["months"].values()))

    def test_country_names_match_the_map_and_duplicates_are_listed(self):
        with open(os.path.join(ROOT, "assets/globe/countries-50m.json"), encoding="utf-8") as f:
            names = {e[0] for e in json.load(f)}
        off, ids = set(), set()
        for n in os.listdir(ARC):
            if re.fullmatch(r"(\d{4}|\d{4}-\d{2})\.json", n):
                for r in load(n)["rows"]:
                    ids.add(r[0])
                    if r[7] and r[7] not in names:
                        off.add(r[7])
                    if r[7] == "Taiwan":
                        self.assertEqual(r[9], "asia", r[0])  # the library marks Taiwan "eu"; the builder corrects it
        # only names with no shape on the map may stay off it; a new spelling must be added to COUNTRY_ALIAS
        self.assertLessEqual(off, {"euro area", "European Union", "Tuvalu"}, "country spelled differently from the map")
        dup = load("duplicates.json")
        self.assertEqual(dup["schema"], "investedia.globe-archive-duplicates/v1")
        for gone, kept in dup["dropped"].items():
            self.assertNotIn(gone, ids)
            self.assertIn(kept, ids)

    def test_company_places_are_real_headquarters(self):
        d = load("company-places.json")
        self.assertEqual(d["schema"], "investedia.globe-company-places/v1")
        self.assertGreater(len(d["places"]), 1000)
        for q, (la, lo, city) in d["places"].items():
            self.assertRegex(q, r"^Q\d+$")
            self.assertTrue(-90 <= la <= 90 and -180 <= lo <= 180 and (la or lo))
            self.assertNotIn(city.lower(), {"united states", "china", "india", "russia", "brazil"}, q + ": a country, not a headquarters")

    @unittest.skipUnless(os.environ.get("INV_ARCHIVE_STRICT") == "1", "set INV_ARCHIVE_STRICT=1 once the news robot rebuilds the archive itself")
    def test_archive_is_up_to_date_with_the_library(self):
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools/globe-news/build_globe_archive.py"), "--check"], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout[-600:] + r.stderr[-300:])

    def test_mirror_is_identical(self):
        mirror = os.path.join(ROOT, "docs/assets/globe/archive")
        if not os.path.isdir(mirror):
            self.skipTest("no docs mirror")
        a = {n for n in os.listdir(ARC)}
        b = {n for n in os.listdir(mirror)}
        self.assertEqual(a, b)
        for n in sorted(a):
            with open(os.path.join(ARC, n), "rb") as f1, open(os.path.join(mirror, n), "rb") as f2:
                self.assertEqual(f1.read(), f2.read(), n)


class ArchiveSafety(unittest.TestCase):
    """Review 9 Dec: a partial input must not delete months; archive files must be fetched fresh; an open page recovers from a layout change."""

    def test_shrink_guard(self):
        sys.path.insert(0, os.path.join(ROOT, "tools/globe-news"))
        from build_globe_archive import shrink_problem
        from collections import Counter
        before = {"total": 10000, "months": {"2026-01": 5000, "2026-02": 5000}}
        self.assertIsNone(shrink_problem(before, Counter({"2026-01": 5000, "2026-02": 5001})))  # new articles
        self.assertIsNone(shrink_problem(before, Counter({"2026-01": 4997, "2026-02": 5000})))  # a few withdrawals pass
        self.assertIsNotNone(shrink_problem(before, Counter({"2026-01": 5000})))  # a month gone
        self.assertIsNotNone(shrink_problem(before, Counter({"2026-01": 4400, "2026-02": 5000})))  # a month loses 12%
        self.assertIsNone(shrink_problem({}, Counter({"2026-01": 1})))  # first build
        self.assertIn("--allow-shrink", open(os.path.join(ROOT, "tools/globe-news/build_globe_archive.py"), encoding="utf-8").read())  # the robot step looks for this flag

    def test_service_worker_fetches_archive_network_first(self):
        for name in ("src/sw.js", "sw.js", "docs/sw.js"):
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                src = f.read()
            pat = re.search(r"const isData = u => /(.+?)/\.test\(u\.pathname\)", src).group(1)
            for path in ("/assets/globe/archive/meta.json", "/assets/globe/archive/2026-11.json", "/assets/globe/archive/2012.json", "/assets/globe/library-index.json"):
                self.assertRegex(path, pat.replace("\\/", "/"), f"{name}: {path} must be network first")

    def test_page_rereads_meta_on_missing_file(self):
        with open(os.path.join(ROOT, "assets/globe/archive.js"), encoding="utf-8") as f:
            src = f.read()
        self.assertIn("stale: true", src)  # a 404 is an error, never an empty year
        self.assertRegex(src, r"e\.stale && !again\) \{ metaP = null; return range\(a, b, true\)")

    def test_each_archive_file_has_one_licence_entry(self):
        import fnmatch
        with open(os.path.join(ROOT, "tools/licensing/registry.json"), encoding="utf-8") as f:
            entries = json.load(f)["entries"]
        for n in sorted(os.listdir(ARC)):
            hits = [e["id"] for e in entries if any(fnmatch.fnmatch("assets/globe/archive/" + n, g) for g in e["files"])]
            self.assertEqual(len(hits), 1, f"{n}: {hits}")


if __name__ == "__main__":
    unittest.main()
