"""Audit and link released records without rewriting the article archive.

Run python3 tools/build_relationships.py [--output DIRECTORY].
Article links are keyed by existing history shard and article ID. Company
events and facility claims also carry the original source URLs.
"""
import argparse
from collections import Counter, defaultdict
from datetime import date
import json
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
HISTORY = Path("assets/history")
MAX_BYTES = 1_000_000


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def cik(value):
    value = str(value)
    return value.zfill(10) if re.fullmatch(r"[0-9]{1,10}", value) and int(value) else None


def source_urls(article):
    return [s["url"] for s in article.get("sources") or []
            if isinstance(s.get("url"), str) and urlsplit(s["url"]).scheme == "https"
            and urlsplit(s["url"]).hostname]


def filing_url(urls, identifier):
    if not identifier:
        return None
    for url in urls:
        parts = urlsplit(url)
        path = re.fullmatch(r"/Archives/edgar/data/([0-9]+)/(?:[0-9]{18}/[^/]+|[0-9-]+\.txt)", parts.path)
        if parts.hostname == "www.sec.gov" and path and cik(path[1]) == identifier:
            return url
    return None


def project_url(urls, identifier):
    for url in urls:
        parts = urlsplit(url)
        if (parts.hostname == "projects.worldbank.org"
                and re.fullmatch(r"wb:P[0-9]{6}", identifier)
                and parts.path == "/en/projects-operations/project-detail/" + identifier[3:]):
            return url
        if (parts.hostname == "d-portal.org" and identifier.startswith("iati:")
                and parse_qs(parts.fragment).get("aid") == [identifier[5:]]):
            return url
    return None


def company_index(root, batches):
    profiles, ciks, qids = {}, defaultdict(set), defaultdict(set)
    for batch in sorted(batches):
        f = root / "data/company-intel" / (batch.split("/", 1)[1] + ".json")
        for company in read(f)["companies"]:
            if company.get("private") or company.get("duplicate") or company["status"] != "publication_ready":
                continue
            entity = company["id"]
            profiles[entity] = batch
            ids = company.get("ids") or {}
            identifier = cik(ids.get("cik"))
            if identifier:
                ciks[identifier].add(entity)
            qid = ids.get("wikidata")
            if qid and re.fullmatch(r"Q[1-9][0-9]*", qid):
                qids["q:" + qid].add(entity)
    return profiles, ciks, qids


def indicator_links(article, countries, observations, held):
    links = []
    for chart in article.get("macro_charts") or []:
        code = chart.get("indicator")
        url = chart.get("url") or ""
        parts = urlsplit(url)
        year = int(article["date"][:4])
        if (not code or code in held or parts.scheme != "https"
                or parts.hostname != "data.worldbank.org" or parts.path != f"/indicator/{code}"
                or chart.get("event_year") != year):
            continue
        for country in countries:
            if (parse_qs(parts.query).get("locations") == [country]
                    and (country, code, year) in observations
                    and any(str(y) == str(year) and value is not None for y, value in chart.get("points", []))):
                links.append({"country": country, "series": code, "period": year, "source": url})
    return links


def facility_links(rows, batch, profiles, qids, countries, audit):
    links = {}
    for row in rows:
        if row.get("private") or any(row.get(k) is None for k in ("la", "lo")):
            continue
        claims = row.get("owners_verified") or []
        audit["facility_rows"] += 1
        audit["facility_owner_candidates"] += len(row.get("owner_candidates") or [])
        audit["facility_source_claims"] += len(claims)
        verification = row.get("verification") or {}
        qid = verification.get("wikidata") or ""
        if not re.fullmatch(r"Q[1-9][0-9]*", qid):
            continue
        for claim in claims:
            role = claim.get("role")
            prop = {"owner": "P127", "operator": "P137"}.get(role)
            if not prop or claim.get("source") != f"Wikidata {qid} {prop} (CC0)":
                continue
            identifier = claim["id"]
            matches = qids.get(identifier, set()) | ({identifier} if identifier in profiles else set())
            if len(matches) != 1:
                audit["facility_claim_without_unique_profile"] += 1
                continue
            entity = next(iter(matches))
            key = row["id"], entity, role
            links[key] = {"id": row["id"], "batch": batch, "company": entity,
                          "company_ref": {"id": entity, "batch": profiles[entity]},
                          "source_company_id": identifier, "role": role,
                          "country": row.get("iso2") if row.get("iso2") in countries else None,
                          "source": f"https://www.wikidata.org/wiki/{qid}#{prop}",
                          "checked": verification.get("checked")}
    return [links[key] for key in sorted(links)]


def build(root, output):
    history = root / HISTORY
    ledger = read(root / "data/releases/ledger.json")["batches"]
    public = defaultdict(set)
    for row in ledger:
        if row["status"] == "published" and row.get("approved_by") and row.get("approved_at") and not row.get("hold"):
            public[row["dataset"]].add(row["id"])
    holds = read(root / "data/releases/licence-holds.json")
    held_drafts, held_series = set(holds["held_draft_ids"]), set(holds["held_series"])
    index = read(history / "index.json")
    articles, files, extra_countries = {}, defaultdict(dict), {}
    for shard in index["articles"]:
        name = Path(shard["file"]).name
        for article in read(history / shard["file"])["rows"]:
            if (article["batch"] in public["historical-articles"] and article.get("published") is True
                    and article.get("editorial_status") not in {"editorial-hold", "awaiting_owner_approval"}
                    and article.get("draft_id") not in held_drafts):
                if article["id"] in articles:
                    raise ValueError(f"Duplicate released article ID: {article['id']}")
                articles[article["id"]] = (article, name)
    profiles, ciks, qids = company_index(root, public["company-registry"])
    country_codes = {code for code in read(root / "assets/globe/iso.json").values()
                     if re.fullmatch(r"[A-Z]{2}", code)}
    observations = set()
    for country in sorted(country_codes):
        path = root / f"assets/globe/economy-history/{country}.json"
        if path.exists():
            snapshot = read(path)
            if snapshot.get("country") == country and snapshot.get("frequency") == "annual":
                observations.update((country, s["code"], year)
                                    for s in snapshot["series"].values()
                                    for year, value in s["values"] if value is not None)

    audit = Counter(articles=len(articles), company_profiles=len(profiles), country_indicator_observations=len(observations))
    catalog = root / "assets/globe/library-index/meta.json"
    if catalog.exists():
        audit["news_catalog_rows_with_publication_timestamps"] = read(catalog)["total"]
    timelines, groups = defaultdict(list), defaultdict(dict)
    for identity, (article, filename) in articles.items():
        urls = source_urls(article)
        day = date.fromisoformat(article["date"])
        if day.isoformat() != article["date"]:
            raise ValueError(f"Invalid event date: {identity}")
        if not urls:
            audit["articles_without_source_url"] += 1
            continue
        countries = sorted(set(article.get("countries") or []) & country_codes)
        indicators = indicator_links(article, countries, observations, held_series)
        if len(countries) > 1:
            extra_countries[identity] = {"batch": article["batch"], "countries": countries}
        if countries:
            files[filename][identity] = {"batch": article["batch"], "date": article["date"], "countries": countries,
                                         "country_source": urls[0]}
        audit["article_country_links"] += len(countries)
        audit["articles_without_country_code"] += not countries
        if indicators:
            files[filename][identity]["indicators"] = indicators
            audit["article_indicator_links"] += len(indicators)
        for project in article.get("projects") or []:
            identifier = project.get("id") or ""
            if url := project_url(urls, identifier):
                groups[identifier][identity] = (day, url)
        existing = {c.get("entity_id") for c in article.get("companies") or []}
        added = set()
        for company in article.get("companies") or []:
            identifier = cik(company.get("cik"))
            matches = ciks.get(identifier, set())
            url = filing_url(urls, identifier)
            if not company.get("entity_id") and identifier:
                audit["unresolved_article_cik_rows"] += 1
            if len(matches) != 1 or not url:
                continue
            entity = next(iter(matches))
            if company.get("entity_id") not in (None, entity):
                audit["conflicting_article_cik_rows"] += 1
                continue
            groups[f"cik:{identifier}"][identity] = (day, url)
            if entity not in existing and entity not in added:
                timelines[entity].append({"id": identity, "batch": article["batch"], "date": article["date"],
                                          "title": article["headline"], "type": article["event_type"],
                                          "cik": identifier, "source": url,
                                          "identity_source": f"https://data.sec.gov/submissions/CIK{identifier}.json",
                                          "company_ref": {"id": entity, "batch": profiles[entity]}})
                added.add(entity)
                audit["new_company_timeline_events"] += 1

    related = defaultdict(dict)
    for key, group in sorted(groups.items()):
        for identity, (day, url) in group.items():
            prior = {r["id"] for r in articles[identity][0].get("related") or []}
            for target, (target_day, target_url) in group.items():
                distance = abs((day - target_day).days)
                is_company = key.startswith("cik:")
                if target == identity or target in prior or (is_company and distance > 365):
                    continue
                other = articles[target][0]
                candidate = (is_company, distance, target, {
                    "id": target, "date": other["date"], "batch": other["batch"],
                    "shared_id": key, "source": url, "related_source": target_url})
                prior_candidate = related[identity].get(target)
                if prior_candidate is None or candidate[:3] < prior_candidate[:3]:
                    related[identity][target] = candidate
    related_links = {}
    for identity, candidates in related.items():
        if candidates:
            article = articles[identity][0]
            rows = [row for _, _, _, row in sorted(candidates.values())[:4]]
            related_links[identity] = {"batch": article["batch"], "date": article["date"], "rows": rows}
            audit["new_related_article_links"] += len(rows)

    facility_batch = "facilities/wri-power-plants"
    claims = facility_links(read(root / "data/facilities/power-plants.json")["facilities"], facility_batch,
                            profiles, qids, country_codes, audit) if facility_batch in public["facilities"] else []
    # The other facility sources contain no verified owner IDs. Count their released inputs for the audit.
    for batch, name in (("facilities/ourairports", "sites-airports"), ("facilities/usgs-mrds-mines", "sites-mines-mrds")):
        if batch in public["facilities"]:
            audit["facility_rows"] += len(read(root / f"data/facilities/{name}.json")["facilities"])
    audit["facility_owner_links"] = sum(row["role"] == "owner" for row in claims)
    audit["facility_operator_links"] = sum(row["role"] == "operator" for row in claims)
    audit["company_timelines_enriched"] = len(timelines)
    slugs = read(root / "data/historical-articles/integration/company-pages.json")["pages"]
    paths = {f"articles/{name}": links for name, links in files.items() if links}
    paths["related.json"] = related_links
    paths["companies.json"] = {
        "events": {key: sorted(rows, key=lambda row: (row["date"], row["id"])) for key, rows in timelines.items()},
        "pages": {slug: value["id"] for slug, value in slugs.items() if value["id"] in timelines},
    }
    paths["facilities.json"] = claims
    paths["article-countries.json"] = extra_countries
    audit["articles_with_multiple_countries"] = len(extra_countries)
    for name, data in paths.items():
        payload = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
        if len(payload) > MAX_BYTES:
            raise ValueError(f"Relationship file exceeds {MAX_BYTES} bytes: {name}")
        path = output / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(payload)
    # A rebuilt release must never leave links behind for removed/renamed article shards.
    for path in (output / "articles").glob("*.json"):
        if f"articles/{path.name}" not in paths:
            path.unlink()
    return dict(sorted(audit.items()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / HISTORY / "relationships")
    args = parser.parse_args()
    print(json.dumps(build(ROOT, args.output), indent=2))
