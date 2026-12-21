"""Build history discovery from the owner-published public article bundle."""
from collections import defaultdict
from datetime import date
import json
import re

from tools import release_gate, seo

ARTICLE_ID = re.compile(r"h[0-9a-f]{10}")
ARTICLE_SHARD = re.compile(r"articles/\d{4}-\d+-[0-9a-f]{10}\.json")
ROOT = "/history"


def article_path(article_id):
    return ROOT + "?id=" + article_id


def lastmod(approved_day, row):
    """Sitemap lastmod of a history page: the later of the batch approval date and the date sourced background was
    added to the row (`updated`, from data/releases/history-enrichment-ledger.json). None when neither exists."""
    days = [d for d in (approved_day, row.get("updated")) if d]
    return max(days) if days else None


def published_articles(site):
    root = site / "assets/history"
    index_file = root / "index.json"
    if not index_file.is_file():
        return {}, {}
    index = json.loads(seo.read(index_file))
    if index.get("schema") != "investedia.history-bundle/v1":
        raise ValueError("Unsupported public history bundle")
    batches = {batch["id"] for batch in index["batches"]}
    holds = release_gate.load_licence_holds()
    held_ids = release_gate.held_history_ids(holds)
    held_drafts = set(holds.get("held_draft_ids", {}))
    withdrawn = seo.withdrawn_ids()
    articles, identities = {}, set()
    for shard in index["articles"]:
        file = shard["file"]
        if not ARTICLE_SHARD.fullmatch(file):
            raise ValueError(f"Invalid public history article shard: {file}")
        for row in json.loads(seo.read(root / file))["rows"]:
            if row.get("id") in held_ids or row.get("draft_id") in held_drafts:
                raise ValueError(f"Licence-held article in public history shard: {file}")
            if (row.get("id") in withdrawn or row.get("published") is not True or row.get("editorial_status") != "published"
                    or row.get("batch") not in batches or not seo.public_record(row)):
                continue
            article_id = row["id"]
            headline = seo.plain(row.get("headline"))
            if (not ARTICLE_ID.fullmatch(article_id) or not headline
                    or not any(seo.plain(p) for p in row.get("body", []))
                    or not any(s.get("name") and seo.absolute_http(s.get("url")) for s in row.get("sources", []))):
                raise ValueError(f"Published history article lacks crawlable content: {article_id}")
            event_date = date.fromisoformat(row["date"]).isoformat()
            if event_date != row["date"]:
                raise ValueError(f"Invalid history event date: {article_id}")
            identity = (event_date, re.sub(r"\W+", " ", headline.casefold()).strip())
            if article_id in articles or identity in identities:
                raise ValueError(f"Duplicate published history article: {article_id}")
            identities.add(identity)
            articles[article_id] = (file, row)
    pages = index.get("companies", {}).get("pages")
    if pages and re.fullmatch(r"companies/pages-[0-9a-f]{10}\.json", pages):
        return articles, json.loads(seo.read(root / pages))
    return articles, {}


def company_identities(site, company_pages):
    """Directory slug -> company id for every resolved company, published events or not (identity only). Used to match
    registry rows to directory profiles; falls back to the published company pages when the bundle has no identity map."""
    root = site / "assets/history"
    index_file = root / "index.json"
    if not index_file.is_file():
        return dict(company_pages)
    name = json.loads(seo.read(index_file)).get("companies", {}).get("identities")
    if not (name and re.fullmatch(r"companies/identities-[0-9a-f]{10}\.json", name)):
        return dict(company_pages)
    return {**json.loads(seo.read(root / name)), **company_pages}


def generate(site, template, countries, company_profiles, modules, articles, company_pages, registry, news):
    if not articles:
        return []
    hub = site / "history.html"
    company_routes = dict(company_profiles)
    # Use the release's resolved company IDs and link only to eligible canonical profiles.
    company_by_id = defaultdict(list)
    for slug, company_id in company_pages.items():
        slug = seo.COMPANY_CANONICALS.get(slug, slug)
        for path in ("/companies/" + slug, "/company?c=" + slug):
            if path in company_routes:
                company_by_id[company_id].append(path)
                break

    by_year, backlinks, shards = defaultdict(list), defaultdict(list), defaultdict(dict)
    for article_id, (file, row) in sorted(articles.items(), key=lambda item: (item[1][1]["date"], item[0]), reverse=True):
        path = article_path(article_id)
        label = f"{row['date']} · {row['headline']}"
        year = row["date"][:4]
        by_year[year].append((path, label))
        related = {}
        for cc in dict.fromkeys(code.lower() for code in row.get("countries", [])):
            if cc in countries:
                related["/countries/" + cc] = countries[cc] + " economic indicators"
        for company in row.get("companies", []):
            identity = company.get("entity_id")
            paths = set(company_by_id.get(identity, []))
            if identity in registry:
                target, name = registry[identity]
                related[target] = name + " company profile"
            elif len(paths) == 1:
                target = next(iter(paths))
                related[target] = company_routes[target] + " company profile"
        for item in row.get("education", []):
            if lesson := modules.get(item["id"]):
                related[lesson["path"]] = lesson["title"]
        for target in related:
            backlinks[target].append((path, row["headline"]))
        for item in row.get("related", [])[:4]:
            if item["id"] != article_id and item["id"] in articles:
                related[article_path(item["id"])] = articles[item["id"]][1]["headline"]
        for item in row.get("news_links", []):
            if item["id"] in news:
                related[seo.story_path(news[item["id"]])] = news[item["id"]]["headline"]
        related[ROOT + "/" + year] = "Historical articles from " + year
        key = f"{int(article_id[1:3], 16) >> 2:02x}"
        shards[key][article_id] = {"file": file, "links": list(related.items())}

    for key, entries in shards.items():
        seo.write(site / f"assets/seo-history/{key}.json", json.dumps(entries, ensure_ascii=False, separators=(",", ":")))

    year_links = [(ROOT + "/" + year, year) for year in by_year]
    for year, rows in by_year.items():
        path = ROOT + "/" + year
        title = "Historical articles from " + year
        description = f"Read source-backed Investedia articles about economic, company and market events in {year}."
        body = f'<p>{seo.link(ROOT, "Historical articles and interactive timeline")}</p>'
        body += seo.links(rows) + '<p>Not investment advice.</p>'
        seo.write(site / (path.lstrip("/") + ".html"), seo.page_for(template, path, title, description, body,
                  {"@type": "CollectionPage", "name": title, "description": description, "url": seo.canonical(path)}))

    title = "Historical articles"
    description = f"Explore {len(articles):,} source-backed historical articles from {min(by_year)} to {max(by_year)}."
    page = seo.head(seo.read(hub), ROOT, title=title + " · Investedia", description=description,
                    schema={"@type": "CollectionPage", "name": title, "description": description, "url": seo.canonical(ROOT)})
    seo.write(hub, seo.add_content(page, seo.directory("Browse historical articles by year", year_links)))
    registry_file = site / "assets/seo-registry.json"
    if registry_file.is_file():
        entries = json.loads(seo.read(registry_file))
        for entry in entries.values():
            if entry["canonical"].startswith("/company?id=") and entry["canonical"] in backlinks:
                entry["history"] = backlinks[entry["canonical"]][:3]
        seo.write(registry_file, json.dumps(entries, ensure_ascii=False, separators=(",", ":")))
    for path, rows in backlinks.items():
        if "?" in path:
            continue
        file = site / (path.lstrip("/") + ".html")
        page = re.sub(r"<!-- seo-history-links -->.*?<!-- /seo-history-links -->", "", seo.read(file), flags=re.S)
        section = "<!-- seo-history-links -->" + seo.directory("Related historical articles", rows[:3]) + "<!-- /seo-history-links -->"
        if "<!-- /seo-links -->" in page:
            page = page.replace("<!-- /seo-links -->", section + "<!-- /seo-links -->", 1)
        else:
            page = seo.add_content(page, section)
        seo.write(file, page)
    return [ROOT, *(path for path, _ in year_links), *(article_path(id_) for id_ in articles)]
