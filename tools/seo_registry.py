"""Use the published company registry when its public profile route is present."""
from collections import defaultdict
import hashlib
import json
import re
from urllib.parse import quote

from tools import seo, seo_sitemap

COMPANY_ID = re.compile(r"(?:lei:[A-Z0-9]{20}|q:Q\d+|cik:\d{1,10})")
BUCKET = re.compile(r"b/[0-7][0-9a-f]-[0-9a-f]{10}\.json")


def path(company_id):
    return "/company?id=" + quote(company_id, safe="")


def generate(site, template, countries, company_profiles, company_pages, dates=None, approved=None):
    dates = {} if dates is None else dates
    approved = approved or {}
    index_file = site / "assets/companies-intel/index.json"
    if not index_file.is_file():
        return [], {}
    index = json.loads(seo.read(index_file))
    if not index.get("buckets") or not (site / "assets/company-intel.js").is_file():
        return [], {}
    if index.get("schema") != "investedia.companies-intel-bundle/v1":
        raise ValueError("Unsupported public company registry")
    published = {entry["id"] for entry in index["batches"]}
    matched = defaultdict(set)
    canonicals = dict(company_profiles)
    for slug, company_id in company_pages.items():
        slug = seo.COMPANY_CANONICALS.get(slug, slug)
        for route in ("/companies/" + slug, "/company?c=" + slug):
            if route in canonicals:
                matched[company_id].add(route)
    entries, routes, directory = {}, {}, []
    for key, file in index["buckets"].items():
        if not BUCKET.fullmatch(file) or file[2:4] != key:
            raise ValueError(f"Invalid public company registry shard: {file}")
        rows = json.loads(seo.read(index_file.parent / file))
        for company_id, company in rows.items():
            if company.get("published") is not True or company.get("batch") not in published or not seo.public_record(company):
                continue
            if (not COMPANY_ID.fullmatch(company_id) or company.get("id") != company_id
                    or f"{(hashlib.sha1(company_id.encode()).digest()[0] >> 1):02x}" != key):
                raise ValueError(f"Invalid published registry company ID: {company_id}")
            name = seo.plain(company.get("name"))
            cc = (company.get("iso2") or "").lower()
            if len(matched[company_id]) == 1:
                route = next(iter(matched[company_id]))
                entries[company_id] = {"canonical": route}
                routes[company_id] = (route, canonicals[route])
            elif name and not company.get("duplicate") and bool(company.get("country")):
                route = path(company_id)
                entries[company_id] = {"canonical": route}
                if cc in countries:
                    entries[company_id]["country"] = ["/countries/" + cc, countries[cc] + " economic indicators"]
                routes[company_id] = (route, name)
                directory.append((route, name))
                if approved.get(company.get("batch")):
                    # A registry profile goes live on its batch's release-ledger approval date.
                    dates[route] = approved[company["batch"]]

    seo.write(site / "assets/seo-registry.json", json.dumps(entries, ensure_ascii=False, separators=(",", ":")))
    directory.sort(key=lambda row: (row[1].casefold(), row[0]))
    pages = []
    for offset in range(0, len(directory), 500):
        number = offset // 500 + 1
        route = f"/companies/registry-{number}"
        title = f"Company registry · page {number}"
        description = "Browse published Investedia company profiles and their corporate identifiers."
        body = f'<p>{seo.link("/companies", "All companies")}</p>' + seo.links(directory[offset:offset + 500])
        seo.write(site / (route.lstrip("/") + ".html"), seo.page_for(template, route, title, description, body,
                  {"@type": "CollectionPage", "name": title, "description": description, "url": seo.canonical(route)}))
        pages.append((route, title))
        listed = [dates[r] for r, _ in directory[offset:offset + 500] if dates.get(r)]
        if listed:
            dates[route] = seo_sitemap.latest(*listed)
    if pages:
        hub = site / "companies.html"
        html = seo.read(hub)
        html = html.replace("<!-- /seo-links -->", seo.directory("Browse the company registry", pages) + "<!-- /seo-links -->", 1)
        seo.write(hub, html)
    return [*directory, *pages], routes
