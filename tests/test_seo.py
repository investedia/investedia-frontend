"""Regression checks against the same collected inputs the release uses."""
import json
import shutil
import tempfile
import unittest
from collections import Counter, deque
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

from tools import seo, seo_sitemap, seo_sitemap_verify


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__(convert_charrefs=True)
        self.canonicals = []
        self.meta = {}
        self.links = []
        self.structured = []
        self.reading_schema = False
        self.feed(seo.read(path))

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "link" and values.get("rel") == "canonical":
            self.canonicals.append(values["href"])
        if tag == "meta" and values.get("content"):
            self.meta[values.get("name") or values.get("property")] = values["content"]
        if tag == "a" and values.get("href"):
            self.links.append(values["href"])
        if tag == "script" and values.get("type") == "application/ld+json":
            self.reading_schema = True

    def handle_data(self, data):
        if self.reading_schema:
            self.structured.append(json.loads(data))

    def handle_endtag(self, tag):
        if tag == "script":
            self.reading_schema = False


def locations(file):
    return [node.text for node in ElementTree.parse(file).iter(f"{{{seo.NS}}}loc")]


class SeoReleaseTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.site = Path(temp.name)
        root = seo.ROOT
        for file in root.glob("*.html"):
            shutil.copyfile(file, cls.site / file.name)
        for directory in ("companies", "data", "assets", "assets/globe"):
            (cls.site / directory).mkdir(exist_ok=True)
        for rel in ("data/companies.json", "assets/learn.js", "assets/globe/economy.json",
                    "assets/globe/iso.json", "assets/globe/projects-invest.json", "_redirects", "robots.txt"):
            shutil.copyfile(root / rel, cls.site / rel)
        globe = Path("assets/globe")
        inputs = [globe / "briefs/index.json", globe / "library-days/ids.json"]
        archive = json.loads(seo.read(root / inputs[-1]))
        for article_id in json.loads(seo.read(root / "tools/seo-article-pilot.json")):
            path = globe / "library" / (article_id + ".json")
            if not (root / path).exists() and article_id in archive:
                path = globe / "library-days" / (archive[article_id] + ".json")
            if (root / path).exists():
                inputs.append(path)
        for file in set(inputs):
            target = cls.site / file
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(root / file, target)
        for file in (root / "companies").glob("*.html"):
            shutil.copyfile(file, cls.site / "companies" / file.name)
        cls.sections = seo.generate(cls.site)

    def test_sitemap_shards_and_canonical_metadata_agree(self):
        index = locations(self.site / "sitemap.xml")
        # One file per non-empty section, except articles, which have one file per publication month.
        months = {a["published"][:7] for a in seo.pilot_articles(self.site)}
        self.assertEqual(len(index), len(self.sections) - 1 + len(months))
        paths = []
        titles = []
        for url in index:
            self.assertTrue(url.startswith(seo.SITE + "/sitemap-"))
            paths.extend(location.removeprefix(seo.SITE) for location in locations(self.site / urlsplit(url).path[1:]))
        self.assertEqual(len(paths), len(set(paths)))
        self.assertEqual(set(paths), {p for rows in self.sections.values() for p in rows})
        for path in paths:
            if path.startswith("/story?"):
                continue
            with self.subTest(path=path):
                file = self.site / (path.lstrip("/") + ".html" if path != "/" else "index.html")
                page = Page(file)
                self.assertEqual(page.canonicals, [seo.SITE + path])
                self.assertEqual(page.meta["og:url"], seo.SITE + path)
                self.assertNotIn("noindex", page.meta.get("robots", ""))
                self.assertGreater(len(page.meta["description"]), 20)
                self.assertEqual(page.meta["description"], page.meta["og:description"])
                self.assertEqual(page.meta["description"], page.meta["twitter:description"])
                self.assertEqual(page.meta["og:title"], page.meta["twitter:title"])
                titles.append(page.meta["og:title"])
        self.assertFalse([title for title, count in Counter(titles).items() if count > 1])

    def test_lastmod_comes_from_the_content_data(self):
        def rows(name):
            tree = ElementTree.parse(self.site / name)
            return {node.findtext(f"{{{seo.NS}}}loc"): node.findtext(f"{{{seo.NS}}}lastmod")
                    for node in tree.getroot()}
        index = rows("sitemap.xml")
        dated = {}
        for child, child_lastmod in index.items():
            entries = rows(urlsplit(child).path[1:])
            dated.update(entries)
            self.assertEqual(child_lastmod, seo_sitemap.latest(*entries.values()), child)
        for article in seo.pilot_articles(self.site):
            url = seo.SITE + seo.story_path(article)
            self.assertEqual(dated[url], seo_sitemap.latest(*article["modified"]))
            self.assertIn(seo.SITE + f"/sitemap-articles-{article['published'][:7]}.xml", index)
        economy = json.loads(seo.read(self.site / "assets/globe/economy.json"))
        self.assertEqual(dated[seo.SITE + "/countries"], seo_sitemap.w3c(economy["asof"]))
        self.assertEqual(dated[seo.SITE + "/privacy"], "2026-10-22")  # the page's own "Last updated" date
        self.assertIsNone(dated[seo.SITE + "/"])  # no data timestamp: left undated, never the build time
        self.assertTrue(all(value is None or seo_sitemap.W3C.fullmatch(value) for value in dated.values()))

    def test_coverage_verifier_passes_on_the_release_fixture(self):
        report = seo_sitemap_verify.verify_built(self.site)
        self.assertTrue(report["ok"], report["issues"])
        self.assertEqual(report["canonical_checks"].get("story (edge): ok"), len(self.sections["articles"]))
        self.assertEqual(report["sitemap_urls"], sum(len(rows) for rows in self.sections.values()))

    def test_nonpublic_and_empty_routes_are_excluded(self):
        for name in ("profile", "watchlist", "admin", "dashboard", "404", "article", "story", "lesson",
                     "asset", "analysis-article", "track-record", "markets-preview", "globe"):
            with self.subTest(name=name):
                self.assertIn("noindex", Page(self.site / (name + ".html")).meta["robots"])
                self.assertNotIn("/" + name, self.sections["pages"])
        self.assertIn("/education/lessons/basics-1", self.sections["education"])
        self.assertNotIn("/education/lessons/etfs-1", self.sections["education"])
        self.assertIn("/index / 301", seo.read(self.site / "_redirects"))
        self.assertIn(f"Sitemap: {seo.SITE}/sitemap.xml", seo.read(self.site / "robots.txt"))
        self.assertFalse(any("/index" in p for group in self.sections.values() for p in group))

    def test_duplicate_company_profiles_use_preferred_canonicals(self):
        for alias, slug in seo.COMPANY_CANONICALS.items():
            self.assertNotIn("/companies/" + alias, self.sections["companies"])
            self.assertIn("/companies/" + slug, self.sections["companies"])
            page = Page(self.site / "companies" / (alias + ".html"))
            self.assertEqual(page.canonicals, [seo.SITE + "/companies/" + slug])

    def test_priority_urls_are_reachable_in_the_initial_html(self):
        targets = {"/", *(p for name, entries in self.sections.items() if name != "pages" for p in entries)}
        hubs = {"/articles", "/education", "/companies"}
        pending, visited = deque(["/"]), set()
        while pending:
            path = pending.popleft()
            if path in visited or path not in targets | hubs:
                continue
            visited.add(path)
            if path.startswith("/story?"):
                continue
            page = Page(self.site / ("index.html" if path == "/" else path[1:] + ".html"))
            pending.extend(href.partition("#")[0] for href in page.links if href.startswith("/"))
        self.assertEqual(targets - visited, set())

    def test_structured_data_and_visible_source_content(self):
        apple = self.site / "companies/apple.html"
        apple_schema = next(node for node in Page(apple).structured if node.get("@type") == "Organization")
        self.assertEqual(apple_schema["name"], "Apple")
        self.assertIn("consumer electronics", seo.read(apple))
        us = self.site / "countries/us.html"
        self.assertIn("Recent annual GDP growth", seo.read(us))
        self.assertIn("World Bank", seo.read(us))
        lesson = self.site / "education/lessons/basics-1.html"
        self.assertIn("The three ways investments make money", seo.read(lesson))
        self.assertEqual(Page(lesson).structured[-1]["@type"], "LearningResource")
        glossary = self.site / "education/glossary.html"
        terms = Page(glossary).structured[-1]["hasDefinedTerm"]
        self.assertGreaterEqual(len(terms), 22)
        source = seo.read(glossary)
        for term in terms:
            self.assertIn('id="' + urlsplit(term["url"]).fragment + '"', source)

    def test_public_article_manifest_is_stable_and_only_contains_pilot_urls(self):
        manifest = json.loads(seo.read(self.site / "assets/seo-articles.json"))
        self.assertGreater(len(manifest), 50)
        self.assertEqual(set(self.sections["articles"]), {f"/story?id={key}" for key in manifest})
        self.assertTrue(set(manifest) <= set(json.loads(seo.read(seo.ROOT / "tools/seo-article-pilot.json"))))
        for value in manifest.values():
            if "country" in value:
                self.assertIn("/countries/" + value["country"], self.sections["countries"])

    def test_private_and_thin_records_fail_closed(self):
        for flags in ({"draft": True}, {"demo": True}, {"visibility": "restricted"},
                      {"published": False}, {"private": True}, {"status": "unpublished"}):
            self.assertFalse(seo.public_record(flags))
        self.assertIsNone(seo.article_record({"id": "test1", "headline": "Headline only"}, "test1", {}))
        self.assertFalse(seo.absolute_http("javascript:alert(0)"))
