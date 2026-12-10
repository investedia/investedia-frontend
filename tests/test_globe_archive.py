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


class ArchiveBuilderSafeguards(unittest.TestCase):
    """Owner rule (9 Dec 2026): the builder never deletes history because of incomplete input and never fails silently.
    Each case runs the real builder on a sandbox copy of the inputs and checks the archive is left exactly as it was."""

    @classmethod
    def setUpClass(cls):
        import tempfile
        cls.tmp = tempfile.mkdtemp(prefix="globe-archive-")

    @classmethod
    def tearDownClass(cls):
        import shutil
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def sandbox(self, name):
        import shutil
        root = os.path.join(self.tmp, name)
        real = {"assets/globe/library-index", "assets/globe/archive", "assets/history/library", "assets/history/index.json", "assets/history/find",
                "tools/globe-news/archive-withdrawals.json"}
        def mirror(rel):
            os.makedirs(os.path.join(root, rel), exist_ok=True)
            for n in os.listdir(os.path.join(ROOT, rel)):
                r = f"{rel}/{n}"
                if r in real:
                    (shutil.copytree if os.path.isdir(os.path.join(ROOT, r)) else shutil.copy)(os.path.join(ROOT, r), os.path.join(root, r))
                elif any(x.startswith(r + "/") for x in real):
                    mirror(r)
                else:
                    os.symlink(os.path.join(ROOT, r), os.path.join(root, r))
        mirror("assets"); mirror("tools")
        return root

    def run_builder(self, root, *args):
        before = self.snapshot(root)
        out = subprocess.run([sys.executable, os.path.join(ROOT, "tools/globe-news/build_globe_archive.py"), root, *args], capture_output=True, text=True)
        return out.returncode, out.stdout + out.stderr, before

    @staticmethod
    def snapshot(root):
        d = os.path.join(root, "assets/globe/archive")
        out = {}
        for n in sorted(os.listdir(d)):
            with open(os.path.join(d, n), "rb") as f:
                out[n] = f.read()
        return out

    def test_unchanged_input_writes_nothing(self):
        root = self.sandbox("same")
        rc, log, before = self.run_builder(root)
        self.assertEqual(rc, 0, log)
        self.assertIn("nothing changed", log)
        self.assertEqual(self.snapshot(root), before)

    def test_missing_input_part_fails_and_writes_nothing(self):
        root = self.sandbox("missing")
        os.remove(os.path.join(root, "assets/globe/library-index/all-3.json"))
        rc, log, before = self.run_builder(root)
        self.assertEqual(rc, 3, log)
        self.assertIn("missing", log)
        self.assertEqual(self.snapshot(root), before)

    def test_truncated_input_fails_and_writes_nothing(self):
        root = self.sandbox("truncated")
        lib = os.path.join(root, "assets/history/library")
        path = os.path.join(lib, sorted(os.listdir(lib))[0])
        with open(path, "rb") as f:
            data = f.read()
        with open(path, "wb") as f:
            f.write(data[: len(data) // 2])
        rc, log, before = self.run_builder(root)
        self.assertEqual(rc, 3, log)
        self.assertEqual(self.snapshot(root), before)

    def edit_json(self, root, rel, change):
        path = os.path.join(root, rel)
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        data = change(data) or data
        with open(path, "w", encoding="utf-8") as f:
            json.dump(data, f)

    def refused(self, root, *words):
        rc, log, before = self.run_builder(root)
        self.assertEqual(rc, 3, log)
        for w in words:
            self.assertIn(w, log)
        self.assertEqual(self.snapshot(root), before)

    def first_history_part(self, root):
        with open(os.path.join(root, "assets/history/index.json"), encoding="utf-8") as f:
            return "assets/history/" + json.load(f)["library"][0]["file"]

    def test_short_news_part_fails(self):
        """A library-index part that parses but holds fewer rows than meta.json total counts."""
        root = self.sandbox("short-news")
        self.edit_json(root, "assets/globe/library-index/all-4.json", lambda rows: rows[:-1])
        self.refused(root, "meta.json counts")

    def test_short_history_part_fails(self):
        """A history library file that parses but holds fewer rows than index.json library[].rows says."""
        root = self.sandbox("short-history")
        self.edit_json(root, self.first_history_part(root), lambda rows: rows[:-1])
        self.refused(root, "index.json counts")

    def test_unknown_news_part_fails(self):
        root = self.sandbox("unknown-news")
        import shutil
        d = os.path.join(root, "assets/globe/library-index")
        with open(os.path.join(d, "meta.json"), encoding="utf-8") as f:
            n = json.load(f)["all_parts"]
        shutil.copy(os.path.join(d, f"all-{n}.json"), os.path.join(d, f"all-{n + 1}.json"))
        self.refused(root, f"all-{n + 1}.json not listed")

    def test_unknown_history_part_fails(self):
        root = self.sandbox("unknown-history")
        import shutil
        shutil.copy(os.path.join(root, self.first_history_part(root)), os.path.join(root, "assets/history/library/all-99-0000000000.json"))
        self.refused(root, "not listed in assets/history/index.json library[]")

    def test_history_total_mismatch_fails(self):
        root = self.sandbox("history-total")
        def bump(idx):
            idx["library_meta"]["total"] += 1
        self.edit_json(root, "assets/history/index.json", bump)
        self.refused(root, "library_meta.total")

    def test_stale_history_pointers_fail(self):
        """A repacked history bundle whose find index still points to the old shards: no pointer may be written."""
        root = self.sandbox("stale-find")
        def swap(idx):
            a = idx["articles"]
            a[0]["file"], a[1]["file"] = a[1]["file"], a[0]["file"]
        self.edit_json(root, "assets/history/index.json", swap)
        self.refused(root, "lacks")

    def test_half_rebuilt_history_headlines_fail(self):
        root = self.sandbox("stale-headline")
        def retitle(rows):
            rows[0]["h"] = rows[0]["h"] + " (changed)"
        self.edit_json(root, self.first_history_part(root), retitle)
        self.refused(root, "headlines differ")

    def drop_rows(self, root, n=100):
        """Remove n rows from a library-index part and fix its manifest, so the input looks complete but holds fewer articles."""
        part = os.path.join(root, "assets/globe/library-index/all-2.json")
        with open(part, encoding="utf-8") as f:
            rows = json.load(f)
        gone, rows = rows[:n], rows[n:]
        with open(part, "w", encoding="utf-8") as f:
            json.dump(rows, f)
        mp = os.path.join(root, "assets/globe/library-index/meta.json")
        with open(mp, encoding="utf-8") as f:
            meta = json.load(f)
        meta["total"] -= n
        with open(mp, "w", encoding="utf-8") as f:
            json.dump(meta, f)
        return [r["id"] for r in gone]

    def test_count_drop_fails_and_writes_nothing(self):
        root = self.sandbox("drop")
        self.drop_rows(root)
        rc, log, before = self.run_builder(root)
        self.assertEqual(rc, 2, log)
        self.assertIn("not on the withdrawal list", log)
        self.assertEqual(self.snapshot(root), before)

    def test_listed_withdrawals_may_leave(self):
        root = self.sandbox("withdrawn")
        ids = self.drop_rows(root)
        wp = os.path.join(root, "tools/globe-news/archive-withdrawals.json")
        with open(wp, encoding="utf-8") as f:
            w = json.load(f)
        w["withdrawn"] += [{"id": i, "date": "2026-12-09", "reason": "test", "ref": "test"} for i in ids]
        with open(wp, "w", encoding="utf-8") as f:
            json.dump(w, f)
        rc, log, _ = self.run_builder(root)
        self.assertEqual(rc, 0, log)
        rows = set()
        for n, data in self.snapshot(root).items():
            if re.fullmatch(r"(\d{4}|\d{4}-\d{2})\.json", n):
                rows |= {r[0] for r in json.loads(data)["rows"]}
        self.assertFalse(rows & set(ids))


if __name__ == "__main__":
    unittest.main()
