"""Generate discoverability artifacts in a collected public site or local docs build."""
import argparse
from collections import Counter
import html
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://www.investedia.com"
NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
ARTICLE_ID = re.compile(r"[a-zA-Z0-9_-]{4,80}")
REGISTRY_PAGE = re.compile(r"/companies/registry-\d+")  # browse pages of the company registry, listed with the profiles
COMPANY_CANONICALS = {
    # Two listings for the same corporate profile. Keep the listing-specific UI accessible.
    "rio-tinto-gb": "rio-tinto",
    "unilever-nl": "unilever",
    # Same issuer, exchange, ticker and ISIN in both profiles.
    "neimeth-international-pharmaceuticals-ng": "neimeth-international-pharmaceuticals",
}
PUBLIC_PAGES = """
index about accessibility affiliate-disclosure ai-disclosure articles briefings calculator calendar companies
contact cookies copyright corrections disclaimer education editorial-policy legal legal-notice news
pricing privacy sources stocks terms
""".split()
SHELLS = """
404 admin analysis analysis-article article asset briefing call company compare converter dashboard globe
home-v2 implications lesson markets markets-preview movers profile screener story studio track-record watchlist
""".split()


def read(path):
    return path.read_text(encoding="utf-8-sig")


def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.is_file() or read(path) != content:
        path.write_text(content, encoding="utf-8", newline="\n")


def esc(value):
    return html.escape(str(value), quote=True)


def plain(value):
    return " ".join(str(value or "").split())


def excerpt(value, limit=155):
    value = plain(value)
    return value if len(value) <= limit else value[:limit - 1].rsplit(" ", 1)[0] + "…"


def absolute_http(value):
    try:
        parts = urlsplit(value or "")
        return parts.scheme in {"http", "https"} and bool(parts.hostname) and not parts.username and not parts.password
    except ValueError:
        return False


def public_record(data):
    return (not any(data.get(key) for key in ("demo", "draft", "private", "restricted", "deleted", "noindex"))
            and data.get("status", "published") == "published"
            and data.get("visibility", "public") == "public"
            and data.get("published") is not False)


def canonical(path):
    return SITE + path


def json_ld(node):
    return json.dumps(node, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def head(page, path=None, *, title=None, description=None, schema=None, index=True):
    """Update the generated head while preserving the page's ordinary scripts and styles."""
    block, rest = page.split("</head>", 1)
    block = re.sub(r'<script type="application/ld\+json" id="seo-schema">.*?</script>\s*', "", block)
    block = re.sub(r'<meta name="robots"[^>]*>\s*', "", block)
    if not index:
        block = block.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex">', 1)
    if path:
        url = esc(canonical(path))
        block = re.sub(r'<link rel="canonical"[^>]*>\n?', "", block)
        block = re.sub(r'<meta property="og:url"[^>]*>\n?', "", block)
        block += f'<link rel="canonical" href="{url}">\n<meta property="og:url" content="{url}">\n'
    if title:
        block = re.sub(r"<title>.*?</title>", lambda m: f"<title>{esc(title)}</title>", block, count=1)
    for name, value in {
        "og:title": title, "twitter:title": title, "description": description,
        "og:description": description, "twitter:description": description,
    }.items():
        if value:
            pattern = rf'<meta (name|property)="{name}"[^>]*>'
            block = re.sub(pattern, lambda m: f'<meta {m[1]}="{name}" content="{esc(value)}">', block, count=1)
    if schema and index:
        block += f'<script type="application/ld+json" id="seo-schema">{json_ld({"@context": "https://schema.org", **schema})}</script>\n'
    return block + "</head>" + rest


def link(path, label):
    return f'<a href="{esc(path)}">{esc(label)}</a>'


def links(rows):
    return "<ul>" + "".join(f"<li>{link(path, label)}</li>" for path, label in rows) + "</ul>"


def add_content(page, content):
    page = re.sub(r"<!-- seo-links -->.*?<!-- /seo-links -->\n?", "", page, flags=re.S)
    section = "<!-- seo-links -->" + content + "<!-- /seo-links -->"
    before, end, after = page.rpartition("</main>")
    return before + section + "\n" + end + after


def directory(label, rows):
    return f'<details class="sec"><summary>{esc(label)}</summary>{links(rows)}</details>'


def content_page(template, body):
    """Use the shared site frame on content with no interactive page-specific renderer."""
    frame = template.split('<main class="wrap"', 1)[0]
    if '<base ' not in frame:
        frame = frame.replace('<head>', '<head>\n<base href="/">', 1)
    return frame + '<main class="wrap" id="main-content" tabindex="-1">' + body + "\n</main>\n</body>\n</html>\n"


def file_url(name):
    return "/" if name == "index" else "/" + name


LAST_UPDATED = re.compile(r'Last updated <time datetime="(\d{4}-\d{2}-\d{2})">')


def base_pages(site, dates=None):
    # Source metadata and the allowlist constrain eligibility. Account templates are excluded
    # independently of the overlapping account PR, including new pages under that source folder.
    account = {p.stem for p in (ROOT / "src/pages/account").rglob("*.html")}
    urls = []
    for path in sorted(site.glob("*.html")):
        name = path.stem
        if not re.fullmatch(r"[a-z0-9-]+", name):
            continue  # Search Console verification file.
        page = read(path)
        if "</head>" not in page or '<meta charset="utf-8">' not in page:
            continue
        eligible = (name in PUBLIC_PAGES and name not in account and name not in SHELLS
                    and 'content="noindex' not in page and 'http-equiv="refresh"' not in page)
        if eligible:
            urls.append(file_url(name))
            # Policy pages carry their own visible revision date; other shells have none.
            if dates is not None and (found := LAST_UPDATED.search(page)):
                dates[file_url(name)] = found[1]
        write(path, head(page, file_url(name) if eligible else None, index=eligible))
    return urls


def page_for(template, path, title, description, body, schema):
    page = content_page(template, f'<div class="page-head"><h1>{esc(title)}</h1></div><div class="prose">{body}</div>')
    return head(page, path, title=title + " · Investedia", description=description, schema=schema)


def _latest(value):
    """[year, value] for a single-value series, or the last numeric point of a [[year, value], ...] series."""
    if isinstance(value, list) and value and isinstance(value[0], list):
        value = next((p for p in reversed(value) if isinstance(p[1], (int, float))), None)
    return value if isinstance(value, list) and len(value) == 2 and isinstance(value[1], (int, float)) else None


def country_dossier(site, economy, names):
    """Data for the country dossier (V3 Global Economic Intelligence, owner pick E1, 9 Dec 2026), drawn on the page by
    assets/country-dossier.js. Only published files: World Bank snapshot, company directory, weekly briefs. Each value keeps
    its own year; nothing is estimated here."""
    import hashlib
    stats = economy["countries"]
    by_code = {code: name for name, code in names.items() if re.fullmatch(r"[A-Z]{2}", code)}
    sized = sorted(((c, _latest(s.get("gdp"))) for c, s in stats.items() if c in by_code), key=lambda r: -(r[1][1] if r[1] else 0))
    sized = [(c, g) for c, g in sized if g]
    rank = {c: i + 1 for i, (c, _) in enumerate(sized)}
    importance = json.loads(read(site / "data/asset-importance.json")).get("ranks", {}) if (site / "data/asset-importance.json").exists() else {}
    companies = {}
    for c in json.loads(read(site / "data/companies.json"))["companies"]:
        cc = (c.get("cc") or "").upper()
        if cc:
            ls = c.get("listings", [])
            # prominence from what the directory records (no market values here): importance rank, live-tracked listing,
            # premium board, a Wikipedia entry, number of sources; name only breaks ties
            best = (min([importance.get(l.get("s"), 10**6) for l in ls] or [10**6]), -any(l.get("tracked") for l in ls),
                    -any("premium" in str(l.get("board", "")).lower() for l in ls), -any("wikipedia" in str(x.get("url", "")) for x in c.get("sources", [])),
                    -len(c.get("sources", [])))
            companies.setdefault(cc, []).append((best, c["name"], c["slug"]))
    script = site / "assets/country-dossier.js"
    version = hashlib.sha256(script.read_bytes()).hexdigest()[:10] if script.exists() else ""
    world = stats.get("1W", {})

    def data(code):
        s = stats.get(code, {})
        here = next((i for i, (c, _) in enumerate(sized) if c == code), None)
        peers = []
        if here is not None:
            lo = max(0, min(here - 2, len(sized) - 6))
            for c, g in sized[lo:lo + 6]:
                growth = _latest(stats[c].get("growth"))
                peers.append({"cc": c.lower(), "name": "United States" if by_code[c] == "United States of America" else by_code[c], "gdp": g[1], "growth": growth[1] if growth else None})
        brief = None
        bf = site / f"assets/globe/briefs/{code.lower()}.json"
        if bf.exists():
            b = json.loads(read(bf))
            brief = {k: b.get(k) for k in ("from", "to", "n", "sources")}
            brief["lines"] = [{"x": l["x"], "id": l["id"]} for l in b.get("lines", [])[:3] if l.get("x") and l.get("id")]
        listed, seen = [], set()
        for row in sorted(companies.get(code, [])):
            if row[1].casefold() not in seen:
                seen.add(row[1].casefold()); listed.append(row)
        return {"cc": code.lower(), "name": "United States" if by_code[code] == "United States of America" else by_code[code], "globe_name": by_code[code],
                "source": economy.get("source"), "source_url": economy.get("source_url"), "license": economy.get("license"), "asof": str(economy.get("asof", ""))[:10],
                "gdp": _latest(s.get("gdp")), "gdppc": _latest(s.get("gdppc")), "infl": _latest(s.get("infl")), "unemp": _latest(s.get("unemp")), "pop": _latest(s.get("pop")),
                "growth": [p for p in s.get("growth", []) if isinstance(p, list) and isinstance(p[1], (int, float))],
                "world_growth": [p for p in world.get("growth", []) if isinstance(p, list) and isinstance(p[1], (int, float))],
                "rank": rank.get(code), "peers": peers, "company_count": len(listed),
                "companies": [{"name": n, "slug": sl} for _, n, sl in listed[:10]], "brief": brief}

    def block(code):
        payload = json_ld(data(code))  # every "<" escaped, so no value can close the script or open a comment
        return (f'<div id="country-dossier"></div><script type="application/json" id="cd-data">{payload}</script>'
                f'<script src="assets/country-dossier.js?v={version}" defer></script>')
    return block


def countries(site, template, articles):
    globe = site / "assets/globe"
    economy = json.loads(read(globe / "economy.json"))
    names = json.loads(read(globe / "iso.json"))
    briefs = json.loads(read(globe / "briefs/index.json"))
    covered = {item["cc"] for item in briefs["countries"]}
    dossier = country_dossier(site, economy, names)
    result = {}
    indicators = {"growth": "GDP growth", "infl": "Inflation", "unemp": "Unemployment"}
    for name, code in sorted(names.items()):
        if not re.fullmatch(r"[A-Z]{2}", code) or code.lower() in result:
            continue
        stats = economy["countries"].get(code, {})
        metrics = []
        for key, label in indicators.items():
            value = stats.get(key)
            if key == "growth" and value:
                value = next((point for point in reversed(value) if point[1] is not None), None)
            if value and isinstance(value[1], (int, float)):
                metrics.append(f'<li>{label} ({esc(value[0])}): {value[1]:.2f}%</li>')
        if len(metrics) < 2:
            continue
        cc = code.lower()
        name = "United States" if name == "United States of America" else name
        path = "/countries/" + cc
        title = f"{name} economy and market context"
        description = f"Explore World Bank economic indicators for {name}, with annual observations, sources and related Investedia coverage."
        body = '<div data-cd-dup><h2>Economic indicators</h2><ul>' + "".join(metrics) + '</ul>'
        growth = [(year, value) for year, value in stats.get("growth", [])
                  if isinstance(value, (int, float))]
        if len(growth) > 1:
            body += '<h2>Recent annual GDP growth</h2><table><thead><tr><th scope="col">Year</th><th scope="col">Growth</th></tr></thead><tbody>'
            body += "".join(f"<tr><th scope='row'>{esc(y)}</th><td>{v:.2f}%</td></tr>" for y, v in growth[-5:])
            body += "</tbody></table>"
        body += '</div>'
        if absolute_http(economy.get("source_url")):
            body += '<p>Source: ' + link(economy["source_url"], economy["source"]) + '.</p>'
        related = [(story_path(s), s["headline"]) for s in articles if s["country"] == code][:5]
        if related:
            body += "<h2>Related articles</h2>" + links(related)
        if cc in covered:
            body += f'<p>{link("/briefing?c=" + cc, name + " weekly country briefing")}</p>'
        body += f'<p>{link("/countries", "All countries")} · {link("/briefings", "Weekly country briefings")}</p><p>Not investment advice.</p>'
        page = content_page(template, dossier(code) + f'<div class="page-head"><h1>{esc(title)}</h1></div><div class="prose">{body}</div>')
        write(site / f"countries/{cc}.html", head(page, path, title=title + " · Investedia", description=description,
              schema={"@type": "WebPage", "name": title, "url": canonical(path), "about": {"@type": "Country", "name": name}}))
        result[cc] = name
    body = '<p>Explore country economic indicators from the World Bank and related Investedia coverage.</p>'
    body += links(("/countries/" + cc, name) for cc, name in result.items())
    body += f'<p>{link("/briefings", "Weekly country briefings")}</p>'
    write(site / "countries.html", page_for(template, "/countries", "Countries and economies",
          "World Bank economic indicators and market context by country.", body,
          {"@type": "CollectionPage", "name": "Countries and economies", "url": canonical("/countries")}))
    return result


def companies(site, country_names, dates=None):
    catalog = json.loads(read(site / "data/companies.json"))["companies"]
    result = []
    known = set()
    duplicates = []
    names = Counter(c["name"].casefold() for c in catalog if c.get("name") and c.get("slug") not in COMPANY_CANONICALS)
    for c in catalog:
        slug = c.get("slug", "")
        if not SLUG.fullmatch(slug):
            continue
        file = site / f"companies/{slug}.html"
        if not file.is_file():
            continue
        known.add(file)
        if slug in COMPANY_CANONICALS:
            duplicates.append((file, slug))
            continue
        description = plain(c.get("description"))
        sources = [s for s in c.get("sources", []) if s.get("name") and absolute_http(s.get("url"))]
        eligible = bool(public_record(c) and c.get("name") and len(description.split()) >= 12 and sources and c.get("listings"))
        page = read(file)
        path = "/companies/" + slug
        if not eligible:
            write(file, head(page, path, index=False))
            continue
        name = c["name"]
        label = f"{name} ({c['country']})" if names[name.casefold()] > 1 and c.get("country") else name
        title = f"{label} company profile · Investedia"
        org = {"@type": "Organization", "@id": canonical(path) + "#company", "name": name,
               "url": canonical(path), "description": description}
        if c.get("legal_name"):
            org["legalName"] = c["legal_name"]
        if absolute_http(c.get("website")):
            org["sameAs"] = [c["website"]]
        body = f'<div class="page-head"><h1>{esc(name)}</h1><p>{esc(description)}</p></div>'
        listing = ", ".join(f'{l["s"]} ({l["exchange"]})' if l.get("exchange") else l["s"]
                            for l in c["listings"] if l.get("s"))
        body += f'<p>{esc(listing)}</p><p>Sources: ' + ", ".join(link(s["url"], s["name"]) for s in sources) + ".</p>"
        body += f'<p>{link("/companies", "All companies")}</p>'
        cc = (c.get("cc") or "").lower()
        if cc in country_names:
            body += f'<p>{link("/countries/" + cc, country_names[cc] + " economic indicators")}</p>'
        initial = '<div id="co" data-view="page">'
        placeholder = '<div class="page-head"><h1>Company</h1></div>'
        page = re.sub(r"<!-- seo-company -->.*?<!-- /seo-company -->", placeholder, page, flags=re.S)
        if initial + placeholder not in page:
            raise ValueError(f"Missing company profile placeholder: {file}")
        page = page.replace(initial + placeholder, initial + "<!-- seo-company -->" + body + "<!-- /seo-company -->", 1)
        write(file, head(page, path, title=title, description=excerpt(description), schema=org))
        result.append((path, name))
        if dates is not None:
            # The profile's visible facts are its cited sources; use the newest recorded source check.
            from tools.seo_sitemap import latest
            dates[path] = latest(*(s.get("checked_at") for s in sources))
    eligible_paths = {path for path, _ in result}
    for file, slug in duplicates:
        target = "/companies/" + COMPANY_CANONICALS[slug]
        write(file, head(read(file), target, index=target in eligible_paths))
    for file in (site / "companies").glob("*.html"):
        if file not in known and file.name != "index.html":
            write(file, head(read(file), index=False))
    directory_html = directory("Company profile directory", sorted(result, key=lambda row: row[1].casefold()))
    file = site / "companies.html"
    write(file, add_content(read(file), directory_html))
    # Cloudflare redirects its explicit index path to a directory URL. Give it identical content and canonical.
    file = site / "companies/index.html"
    if file.exists():
        write(file, add_content(read(file), directory_html))
    return result


def public_education(site, template):
    # Load the same trusted source used by the browser. No parsing or copying of lesson prose.
    data = json.loads(subprocess.check_output(
        ["node", "-e", "global.window={}; require(process.argv[1]); console.log(JSON.stringify(window.LEARN))",
         str(site / "assets/learn.js")], encoding="utf-8"))
    glossary = []
    seen = set()
    for term, definition in data["glossary"]:
        slug = re.sub(r"[^a-z0-9]+", "-", term.lower()).strip("-")
        if not slug or not plain(definition) or slug in seen:
            continue
        seen.add(slug)
        glossary.append((slug, term, definition))
    gp = "/education/glossary"
    terms = [{"@type": "DefinedTerm", "name": term, "description": definition, "url": canonical(gp) + "#" + slug}
             for slug, term, definition in glossary]
    body = '<p>Definitions for investing, markets and finance.</p><dl>'
    body += "".join(f'<dt id="{slug}">{esc(term)}</dt><dd>{esc(definition)}</dd>' for slug, term, definition in glossary)
    body += f'</dl><p>{link("/education", "Investedia Library")}</p>'
    write(site / "education/glossary.html", page_for(template, gp, "Investing glossary",
          "Plain-English definitions of the investing and financial market terms used in the Investedia Library.",
          body, {"@type": "DefinedTermSet", "name": "Investing glossary", "url": canonical(gp), "hasDefinedTerm": terms}))

    lessons = []
    legacy_routes = {}
    for course in data["courses"]:
        if not SLUG.fullmatch(course["id"]) or not public_record(course):
            continue
        published = [(i, lesson) for i, lesson in enumerate(course["lessons"]) if lesson.get("body")
                     and public_record(lesson)]
        course_links = [(f'/education/lessons/{course["id"]}-{i + 1}', lesson["t"]) for i, lesson in published]
        for (i, lesson), (path, title) in zip(published, course_links):
            paragraphs = []
            for part in lesson["body"]:
                tag, text = ("h2", part[3:]) if part.startswith("## ") else (
                    ("blockquote", part[2:]) if part.startswith("> ") else ("p", part))
                paragraphs.append(f"<{tag}>{esc(text)}</{tag}>")
            description = excerpt(next((part for part in lesson["body"] if not part.startswith(("#", ">"))), course["d"]))
            schema = {"@type": "LearningResource", "name": title, "description": description,
                      "url": canonical(path), "learningResourceType": "Lesson", "inLanguage": "en",
                      "isPartOf": {"@type": "Course", "name": course["t"], "description": course["d"],
                                   "provider": {"@id": SITE + "/#org"}}}
            body = "".join(paragraphs)
            text = " ".join(lesson["body"])
            related_terms = [(gp + "#" + slug, term) for slug, term, _ in sorted(glossary, key=lambda row: -len(row[1]))
                             if re.search(r"(?<!\w)" + re.escape(term) + r"(?!\w)", text, re.I)][:3]
            if related_terms:
                body += "<h2>Related glossary terms</h2>" + links(related_terms)
            legacy = f'/lesson?c={course["id"]}&l={i}'
            body += f'<p>{link(legacy, "Open interactive lesson with progress and quiz")}</p>'
            body += "<h2>" + esc(course["t"]) + "</h2>" + links((p, label) for p, label in course_links if p != path)
            body += f'<p>{link(gp, "Investing glossary")} · {link("/education", "Investedia Library")}</p>'
            write(site / (path.lstrip("/") + ".html"), page_for(template, path, title, description, body, schema))
            lessons.append((path, title))
            legacy_routes[f"{course['id']}:{i}"] = {"path": path, "title": title, "description": description}
    ep = site / "education.html"
    page = head(read(ep), "/education", title="Investing courses, lessons and glossary · Investedia",
                description="Read Investing from Zero lessons, explore the course library and look up investing and financial terms.",
                schema={"@type": "CollectionPage", "name": "Investedia Library", "url": canonical("/education")})
    write(ep, add_content(page, '<section class="sec"><h2>Read lessons and definitions</h2>' + links([(gp, "Investing glossary"), *lessons]) + "</section>"))
    return [gp, *(p for p, _ in lessons)], len(glossary), legacy_routes


def withdrawn_ids():
    """Article IDs withdrawn from publication (owner rule, 9 Dec 2026). They never enter a sitemap."""
    file = ROOT / "tools/globe-news/archive-withdrawals.json"
    if not file.is_file():
        return set()
    data = json.loads(read(file))
    if data.get("schema") != "investedia.globe-archive-withdrawals/v1":
        raise ValueError("Unsupported archive withdrawals file")
    return {row["id"] for row in data.get("withdrawn", [])}


def story_path(article):
    return "/story?id=" + article["id"]


def article_record(data, article_id, iso, *, reviewed=False):
    if not isinstance(data, dict) or data.get("id") != article_id:
        return None
    if not public_record(data):
        return None
    headline = plain(data.get("headline"))
    source = data.get("source") or {}
    summary = plain(data.get("summary"))
    context = plain(data.get("why_moved") or data.get("why"))
    published = data.get("published_at") or ""
    if (not headline or (not reviewed and not data.get("market_moving")) or len(summary.split()) < 22 or len(context.split()) < 15
            or not source.get("name") or not absolute_http(source.get("url"))
            or not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})", published)):
        return None
    try:
        datetime.fromisoformat(published.replace("Z", "+00:00"))
    except ValueError:
        return None
    location = data.get("location") or {}
    # The reader page exists from ingestion and changes only when the record is re-processed.
    modified = [published, *(data.get(key) for key in ("retrieved_at", "backfilled_at") if isinstance(data.get(key), str))]
    return {"id": article_id, "headline": headline, "published": published, "source": source["url"],
            "modified": modified, "month": published[:7],
            "country": iso.get(location.get("country")), "country_name": location.get("country"),
            "text": headline + " " + summary + " " + context,
            "entities": [item for item in (data.get("entities") or []) + (data.get("impacts") or []) if isinstance(item, dict)]}


def pilot_articles(site, excluded=None):
    """Indexable news articles: the reviewed pilot list plus the reviewed publication manifest.

    ``excluded`` (optional dict) receives {article id: reason} for every selected ID that is dropped.
    """
    excluded = {} if excluded is None else excluded
    withdrawn = withdrawn_ids()
    globe = site / "assets/globe"
    iso = json.loads(read(globe / "iso.json"))
    archive = json.loads(read(globe / "library-days/ids.json"))
    bundles = {}
    articles, sources, headlines = [], set(), set()
    selected = json.loads(read(ROOT / "tools/seo-article-pilot.json"))
    publication_file = site / "assets/intelligence/seo-publication.json"
    reviewed = set()
    if publication_file.is_file():
        publication = json.loads(read(publication_file))
        if publication.get("schema") != "investedia.seo-publication.v1":
            raise ValueError("Unsupported SEO publication manifest")
        reviewed = {row["id"] for row in publication.get("articles", [])
                    if row.get("indexable") is True and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(row.get("reviewed_at", ""))) and public_record(row)}
        selected = list(dict.fromkeys([*selected, *sorted(reviewed)]))
    for article_id in selected:
        if not ARTICLE_ID.fullmatch(article_id):
            raise ValueError(f"Invalid pilot article ID: {article_id}")
        if article_id in withdrawn:
            excluded[article_id] = "withdrawn (tools/globe-news/archive-withdrawals.json)"
            continue
        single = globe / "library" / (article_id + ".json")
        if single.is_file():
            data = json.loads(read(single))
        elif re.fullmatch(r"\d{4}-\d{2}-\d{2}", archive.get(article_id, "")):
            day = archive[article_id]
            if day not in bundles:
                bundles[day] = json.loads(read(globe / "library-days" / (day + ".json")))
            data = bundles[day].get(article_id)
        else:
            excluded[article_id] = "article data not in the collected library"
            continue
        if article_id in reviewed and data.get("status") != "published":
            excluded[article_id] = "reviewed manifest entry is not published"
            continue
        row = article_record(data, article_id, iso, reviewed=article_id in reviewed)
        if not row:
            excluded[article_id] = "not public or below the article quality gate"
            continue
        u = urlsplit(row["source"])
        source = (u.hostname.removeprefix("www."), u.path.rstrip("/") or "/",
                  "&".join(part for part in u.query.split("&") if not part.lower().startswith(("utm_", "fbclid=", "gclid="))))
        headline = re.sub(r"\W+", " ", row["headline"].casefold()).strip()
        if source in sources or headline in headlines:
            excluded[article_id] = "duplicate source URL or headline of a listed article"
            continue
        sources.add(source)
        headlines.add(headline)
        articles.append(row)
    return sorted(articles, key=lambda a: (a["published"], a["id"]), reverse=True)


def profile_routes(company_routes):
    """Distinct company profiles among the companies sitemap's URLs: every profile once, the registry's browse pages left out."""
    return sorted({path for path in company_routes if not REGISTRY_PAGE.fullmatch(path)})


def company_profile_routes(site):
    """The company profiles generate() lists in the companies sitemap, computed read-only (no page is written).
    tools/site_stats.py publishes their number as the site's one company count (COUNTS.md); generate() writes the same
    number into the collected site's site-stats.json, so the homepage, /companies and the sitemap always agree."""
    sys.path.insert(0, str(ROOT))
    from tools import seo as package, seo_content, seo_history, seo_registry
    modules = {sys.modules[__name__], package}
    saved = {m: m.write for m in modules}
    for m in modules:
        m.write = lambda path, content: None
    try:
        template = read(site / "about.html")
        country_names = countries(site, template, pilot_articles(site))
        profiles = companies(site, country_names) + seo_content.expanded_companies(site, country_names)
        _, history_company_pages = seo_history.published_articles(site)
        registry, _ = seo_registry.generate(site, template, country_names, profiles,
                                            seo_history.company_identities(site, history_company_pages))
    finally:
        for m, w in saved.items():
            m.write = w
    return profile_routes([path for path, _ in profiles] + [path for path, _ in registry])


COMPANY_LIST = re.compile(r'<div id="co" data-view="list"[^>]*>')


def stamp_company_count(site, total, registry):
    """Write the one company count into the /companies page itself (data-companies / data-registry on the list root), so the
    page shows its count on first paint without waiting for site-stats.json. Pages: companies.html and its clean-URL copy."""
    tag = f'<div id="co" data-view="list" data-companies="{int(total)}" data-registry="{int(registry)}">'
    for file in (site / "companies.html", site / "companies/index.html"):
        if file.is_file():
            page = read(file)
            if not COMPANY_LIST.search(page):
                raise ValueError(f"Missing company list root: {file}")
            write(file, COMPANY_LIST.sub(tag, page, count=1))


def publish_company_count(site, company_routes):
    """Put the sitemap's company profile count (and its two parts) into the collected site's homepage numbers and into the
    /companies page."""
    routes = profile_routes(company_routes)
    file = site / "assets/globe/site-stats.json"
    stats = json.loads(read(file)) if file.is_file() else {}
    stats["companies"] = len(routes)
    stats["company_profiles"] = {"directory": sum(r.startswith("/companies/") for r in routes),
                                 "registry": sum(not r.startswith("/companies/") for r in routes)}
    write(file, json.dumps(stats, separators=(",", ":")))
    stamp_company_count(site, stats["companies"], stats["company_profiles"]["registry"])
    return len(routes)


def generate(site):
    sys.path.insert(0, str(ROOT))
    from tools import release_gate, seo_content, seo_history, seo_registry, seo_sitemap
    # URL -> data timestamp of its last content change. URLs without a real timestamp stay undated.
    dates = {}
    base = base_pages(site, dates)
    template = read(site / "about.html")
    articles = pilot_articles(site)
    country_names = countries(site, template, articles)
    company_profiles = companies(site, country_names, dates)
    education, glossary_count, legacy_routes = public_education(site, template)
    expanded, terms = seo_content.glossary(site, template)
    courses, module_routes, lesson_links = seo_content.completed_courses(site, template, terms)
    more_companies = seo_content.expanded_companies(site, country_names, dates)
    company_profiles.extend(more_companies)
    project_rows, country_projects, company_projects = seo_content.projects(site, template, country_names, company_profiles, dates)
    if expanded:
        education = [url for url in education if url != "/education/glossary"] + expanded
        glossary_count = len(terms)
    education.extend(courses)
    if expanded or courses:
        ep = site / "education.html"
        page = read(ep)
        page = page.replace("<!-- /seo-links -->", directory("Completed courses and glossary", [(url, url.rsplit('/', 1)[-1].replace('-', ' ')) for url in expanded + courses]) + "<!-- /seo-links -->")
        write(ep, page)
    for cc, related in country_projects.items():
        file = site / f"countries/{cc}.html"
        write(file, add_content(read(file), directory("Source-backed projects", related)))
    eligible_company_paths = {path for path, _ in company_profiles}
    for company in json.loads(read(site / "data/companies.json"))["companies"]:
        path = "/companies/" + company["slug"]
        if path not in eligible_company_paths:
            continue
        related = list(company_projects.get(path, []))
        cc = (company.get("cc") or "").lower()
        if cc in country_names:
            related.insert(0, ("/countries/" + cc, country_names[cc] + " economic indicators"))
        if related:
            file = site / (path.lstrip('/') + ".html")
            write(file, add_content(read(file), directory("Related context", related)))
    write(site / "assets/seo-education.json", json.dumps({"modules": module_routes, "legacy": legacy_routes, "terms": terms}, ensure_ascii=False, separators=(",", ":")))
    article_urls = [(story_path(a), a["headline"]) for a in articles]
    lookup = {}
    companies_data = json.loads(read(site / "data/companies.json"))["companies"]
    company_routes = {path for path, _ in company_profiles}
    by_ticker = {}
    for company in companies_data:
        route = "/companies/" + company["slug"]
        if route not in company_routes:
            continue
        for listing in company.get("listings", []):
            by_ticker.setdefault(listing.get("s", "").upper(), []).append((route, company["name"]))
    term_patterns = [(term, re.compile(r"(?<!\w)" + re.escape(term["label"]) + r"(?!\w)", re.I))
                     for term in sorted(terms.values(), key=lambda row: -len(row["label"]))]
    for a in articles:
        cc = (a["country"] or "").lower()
        entry = {"country": cc, "country_name": country_names[cc]} if cc in country_names else {}
        related = list(lesson_links.get(a["id"], []))
        for entity in a.get("entities", []):
            matches = by_ticker.get(str(entity.get("ticker") or entity.get("sym") or "").upper(), [])
            if len(matches) == 1:
                path, label = matches[0]
                related.append({"path": path, "label": label + " company profile"})
        related.extend({"path": path, "label": label + " project intelligence"} for path, label in country_projects.get(cc, [])[:2]
                       if label.casefold() in a.get("text", "").casefold())
        term_matches = 0
        for term, pattern in term_patterns:
            if pattern.search(a.get("text", "")):
                related.append({"path": term["path"], "label": term["label"]})
                term_matches += 1
                if term_matches == 3:
                    break
        entry["links"] = list({item["path"]: item for item in related}.values())[:8]
        lookup[a["id"]] = entry
    write(site / "assets/seo-articles.json", json.dumps(lookup, ensure_ascii=False, separators=(",", ":")) + "\n")

    sections = {
        "articles": [p for p, _ in article_urls],
        "companies": [p for p, _ in company_profiles],
        "countries": ["/countries", *("/countries/" + cc for cc in country_names)],
        "education": education,
        "pages": base,
        "projects": [path for path, _ in project_rows],
    }
    history_articles, history_company_pages = seo_history.published_articles(site)
    # Owner-published data reaches the site on its release-ledger approval date.
    ledger = release_gate.load() if Path(release_gate.LEDGER).is_file() else {}
    approved = {b["id"]: b.get("approved_at") for b in ledger.get("batches", []) if b.get("status") == "published"}
    registry, registry_routes = seo_registry.generate(site, template, country_names, company_profiles,
                                                      seo_history.company_identities(site, history_company_pages),
                                                      dates=dates, approved=approved)
    sections["companies"].extend(path for path, _ in registry)
    history = seo_history.generate(site, template, country_names, company_profiles, module_routes,
                                   history_articles, history_company_pages, registry_routes,
                                   {article["id"]: article for article in articles})
    if history:
        sections["history"] = history
    publish_company_count(site, sections["companies"])
    months = {}
    for a in articles:
        dates[story_path(a)] = seo_sitemap.latest(*a["modified"])
        months[story_path(a)] = a["month"]
    if articles:
        dates["/articles"] = seo_sitemap.latest(*(dates[story_path(a)] for a in articles), dates.get("/articles"))
    economy = json.loads(read(site / "assets/globe/economy.json"))
    for cc in country_names:
        brief = site / f"assets/globe/briefs/{cc}.json"
        week = json.loads(read(brief)).get("to") if brief.is_file() else None
        dates["/countries/" + cc] = seo_sitemap.latest(economy.get("asof"), week)
    dates["/countries"] = seo_sitemap.latest(economy.get("asof"))
    if history:
        by_year = {}
        for article_id, (_, row) in history_articles.items():
            day = seo_history.lastmod(approved.get(row.get("batch")), row)
            dates[seo_history.article_path(article_id)] = seo_sitemap.latest(day)
            by_year.setdefault(row["date"][:4], []).append(day)
        for url in history:  # year listings, including any paginated "/history/YYYY/page-N" routes
            if year := re.fullmatch(re.escape(seo_history.ROOT) + r"/(\d{4})(?:/page-\d+)?", url):
                dates[url] = seo_sitemap.latest(*by_year.get(year[1], []))
        dates[seo_history.ROOT] = seo_sitemap.latest(*(day for days in by_year.values() for day in days))
    shards = seo_sitemap.write(site, sections, {url: value for url, value in dates.items() if value}, months)

    history_link = [("/history", "Historical articles")] if history else []
    for name, additions in {
        "index": '<nav class="sec" aria-label="Explore Investedia">' +
                 links([("/articles", "All articles"), *history_link, ("/companies", "Company profiles"),
                        ("/countries", "Countries and economies"), ("/assets/globe/app?mode=projects", "Projects on the Globe"), ("/education", "Investedia Library")]) + "</nav>",
        "briefings": f'<p>{link("/countries", "Explore country economic indicators")}</p>',
        "articles": (links(history_link) if history_link else "") + directory("Selected market-moving articles", article_urls),
    }.items():
        file = site / f"{name}.html"
        write(file, add_content(read(file), additions))

    redirects = site / "_redirects"
    current = read(redirects) if redirects.exists() else ""
    marker = "# Canonical SEO aliases"
    existing = current.partition(marker)[0].rstrip()
    aliases = {
        "/index": "/", "/companies/": "/companies", "/companies/index.html": "/companies",
        "/companies/neimeth-international-pharmaceuticals-ng": "/companies/neimeth-international-pharmaceuticals",
    }
    for template in (ROOT / "src/pages").rglob("*.html"):
        meta = json.loads(read(template).splitlines()[0])
        if target := meta.get("redirect"):
            aliases["/" + template.stem] = file_url(Path(target).stem)
    rules = "".join(f"{old} {new} 301\n" for old, new in sorted(aliases.items()))
    write(redirects, existing + "\n\n" + marker + "\n" + rules)
    print("Sitemap URLs:", ", ".join(f"{key}={len(value)}" for key, value in sections.items()),
          f"| glossary definitions={glossary_count}")
    print("Sitemap files:", ", ".join(f"{s['file']}={s['urls']} ({s['dated']} dated)" for s in shards))
    return sections


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path, help="Collected public site directory, or docs for local testing")
    args = parser.parse_args()
    generate(args.site.resolve())


if __name__ == "__main__":
    main()
