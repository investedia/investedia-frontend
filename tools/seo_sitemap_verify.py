"""Verify sitemap coverage against the pages' own canonical tags.

Built site (the collected deploy folder after tools/seo.py):
    python3 tools/seo_sitemap_verify.py site [--classify] [--sample N]
Hosted site (production or a preview), read-only GET requests on a bounded sample:
    python3 tools/seo_sitemap_verify.py --base https://www.investedia.com --sample 60

Built-site checks: every child of the index exists on the canonical host, holds at most 50,000 URLs and
50 MB, lists no URL twice (also across files), every <lastmod> is a valid W3C date that is not in the
future, and every child's <lastmod> in the index is the newest of its URLs. Every listed static page has a
self-referencing canonical and og:url and no noindex. Query URLs served by Pages Functions are checked
against the same publication manifests the edge uses to decide canonical and indexing (story, history,
company registry). Coverage: every article ID in the news library index is listed exactly once, or is
reported with the reason it is excluded. Exit code 1 when anything fails.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import json
import random
import re
import sys
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools import seo, seo_sitemap, seo_validate  # noqa: E402

NS = "{" + seo.NS + "}"
HOST = urlsplit(seo.SITE).netloc
LIMIT_URLS = 50000
LIMIT_BYTES = 50 * 1024 * 1024
NOT_SELECTED = "not selected for indexing: no editorial review yet (the reader page serves noindex)"


def parse(data):
    """[(loc, lastmod or None)] of a sitemap or sitemap index document."""
    root = ET.fromstring(data)
    return [(node.findtext(NS + "loc"), node.findtext(NS + "lastmod")) for node in root
            if node.tag in (NS + "url", NS + "sitemap")]


def check_rows(name, rows, size, now, issues):
    if len(rows) > LIMIT_URLS:
        issues.append(f"{name}: {len(rows)} URLs (limit {LIMIT_URLS})")
    if size > LIMIT_BYTES:
        issues.append(f"{name}: {size} bytes (limit {LIMIT_BYTES})")
    for loc, modified in rows:
        parts = urlsplit(loc or "")
        if parts.scheme != "https" or parts.netloc != HOST or parts.fragment:
            issues.append(f"{name}: non-canonical host or scheme: {loc}")
        if modified is not None and (not seo_sitemap.W3C.fullmatch(modified) or seo_sitemap.w3c(modified, now) is None):
            issues.append(f"{name}: invalid or future lastmod {modified!r} for {loc}")


def library_ids(site):
    folder = site / "assets/globe/library-index"
    meta = json.loads(seo.read(folder / "meta.json")) if (folder / "meta.json").is_file() else {}
    if (folder / "all.json").is_file():
        rows = json.loads(seo.read(folder / "all.json"))
    else:
        rows = [row for n in range(1, int(meta.get("all_parts") or 0) + 1)
                for row in json.loads(seo.read(folder / f"all-{n}.json"))]
    return [row["id"] for row in rows]


def load_article(site, article_id, ids, bundles):
    globe = site / "assets/globe"
    single = globe / "library" / (article_id + ".json")
    if single.is_file():
        return json.loads(seo.read(single))
    day = ids.get(article_id)
    if not day:
        return None
    if day not in bundles:
        bundles.clear()  # bounded memory: day bundles are read in order
        bundles[day] = json.loads(seo.read(globe / "library-days" / (day + ".json")))
    return bundles[day].get(article_id)


def coverage(site, listed, classify=False):
    """{id: reason} for every library article that is not in an article sitemap, plus totals."""
    universe = library_ids(site)
    counts = Counter(universe)
    excluded = {}
    seo.pilot_articles(site, excluded)
    reasons, gate = {}, Counter()
    ids = json.loads(seo.read(site / "assets/globe/library-days/ids.json"))
    iso = json.loads(seo.read(site / "assets/globe/iso.json"))
    unselected = [i for i in counts if i not in listed and i not in excluded]
    for article_id in counts:
        if article_id in listed:
            continue
        reasons[article_id] = excluded.get(article_id, NOT_SELECTED)
    if classify:
        bundles = {}
        for article_id in sorted(unselected, key=lambda i: (ids.get(i, ""), i)):
            data = load_article(site, article_id, ids, bundles)
            if data is None:
                gate["article body not in the collected site (R2 only)"] += 1
            elif seo.article_record(data, article_id, iso):
                gate["passes the automatic quality gate"] += 1
            else:
                gate["below the automatic quality gate or not public"] += 1
    return {
        "library_articles": len(counts),
        "library_duplicate_ids": sum(1 for n in counts.values() if n > 1),
        "listed": len([i for i in counts if i in listed]),
        "listed_outside_library_index": sorted(set(listed) - set(counts)),
        "excluded": len(reasons),
        "excluded_by_reason": dict(Counter(reasons.values()).most_common()),
        "unselected_quality_gate": dict(gate) if classify else None,
    }, reasons


def verify_built(site, sample=None, classify=False, seed=17):
    now = datetime.now(timezone.utc)
    issues = []
    index_rows = parse(seo.read(site / "sitemap.xml"))
    check_rows("sitemap.xml", index_rows, (site / "sitemap.xml").stat().st_size, now, issues)
    children, all_urls, lastmod = {}, [], {}
    for loc, child_mod in index_rows:
        path = urlsplit(loc).path
        if not re.fullmatch(r"/sitemap-[a-z0-9-]+\.xml", path) or not (site / path[1:]).is_file():
            issues.append(f"index lists a missing or unexpected child: {loc}")
            continue
        file = site / path[1:]
        rows = parse(file.read_bytes())
        check_rows(path[1:], rows, file.stat().st_size, now, issues)
        dated = [m for _, m in rows if m]
        if child_mod != seo_sitemap.latest(*dated, now=now):
            issues.append(f"index lastmod {child_mod} differs from newest URL lastmod in {path[1:]}")
        children[path[1:]] = {"urls": len(rows), "dated": len(dated), "lastmod": child_mod, "bytes": file.stat().st_size}
        all_urls.extend(loc for loc, _ in rows)
        lastmod.update(rows)
    for url, count in Counter(all_urls).items():
        if count > 1:
            issues.append(f"listed {count} times: {url}")
    stray = sorted(p.name for p in site.glob("sitemap-*.xml") if p.name not in children)
    if stray:
        issues.append(f"child sitemaps not in the index: {stray[:5]}")

    # Canonical checks: every static page; a deterministic sample of edge-rendered URLs if requested.
    manifests = {"articles": json.loads(seo.read(site / "assets/seo-articles.json"))}
    registry_file = site / "assets/seo-registry.json"
    manifests["registry"] = json.loads(seo.read(registry_file)) if registry_file.is_file() else {}
    history_shards = {p.stem: json.loads(seo.read(p)) for p in (site / "assets/seo-history").glob("*.json")}
    company_shards = {}
    urls = sorted(set(all_urls))
    if sample:
        random.Random(seed).shuffle(urls)
        urls = urls[:sample]
    canonical = Counter()
    for url in urls:
        parts = urlsplit(url)
        query = parse_qs(parts.query)
        path = parts.path
        kind = "static"
        if path == "/story":
            kind, ok = "story (edge)", list(query) == ["id"] and query["id"][0] in manifests["articles"]
        elif path == "/history" and query:
            article_id = query.get("id", [""])[0]
            key = f"{int(article_id[1:3], 16) >> 2:02x}" if re.fullmatch(r"h[0-9a-f]{10}", article_id) else ""
            kind, ok = "history (edge)", list(query) == ["id"] and article_id in history_shards.get(key, {})
        elif path == "/company" and "id" in query:
            kind = "company registry (edge)"
            ok = manifests["registry"].get(query["id"][0], {}).get("canonical") == url.removeprefix(seo.SITE)
        elif path == "/company":
            slug = query.get("c", [""])[0]
            key = slug[:1] if slug[:1].isalpha() else "_"
            if key not in company_shards:
                file = site / f"assets/seo-companies/{key}.json"
                company_shards[key] = json.loads(seo.read(file)) if file.is_file() else {}
            kind, ok = "company expanded (edge)", "path" in company_shards[key].get(slug, {})
        elif parts.query:
            ok = False
        else:
            file = site / ("index.html" if path == "/" else path.lstrip("/") + ".html")
            ok = file.is_file()
            if ok:
                head = seo_validate.Head(seo.read(file))
                ok = (head.canonicals == [url] and head.meta.get("og:url") == url
                      and "noindex" not in head.meta.get("robots", ""))
        canonical[(kind, ok)] += 1
        if not ok:
            issues.append(f"{kind}: sitemap URL is not self-canonical and indexable: {url}")

    listed = {parse_qs(urlsplit(u).query)["id"][0] for u in all_urls if urlsplit(u).path == "/story"}
    totals, _ = coverage(site, listed, classify)
    if totals["library_articles"] and totals["listed_outside_library_index"]:
        issues.append(f"listed articles missing from the library index: {totals['listed_outside_library_index'][:5]}")
    sections = Counter()
    for name, info in children.items():
        sections[re.sub(r"-(\d{4}-\d{2}|\d+)(-\d+)?\.xml$|\.xml$", "", name.removeprefix("sitemap-"))] += info["urls"]
    return {
        "ok": not issues, "issues": issues[:40], "issue_count": len(issues),
        "sitemap_urls": len(all_urls), "children": children, "urls_by_section": dict(sections),
        "with_lastmod": sum(1 for u in all_urls if lastmod.get(u)),
        "canonical_checks": {f"{kind}: {'ok' if ok else 'FAIL'}": n for (kind, ok), n in sorted(canonical.items())},
        "article_coverage": totals,
    }


def verify_hosted(base, sample=60, seed=17, timeout=20):
    """Read-only check of a hosted deployment: sitemap URLs return 200, are self-canonical and indexable."""
    base = base.rstrip("/")
    now = datetime.now(timezone.utc)

    def get(url, rebase=True):
        parts = urlsplit(url)
        target = (base + parts.path + ("?" + parts.query if parts.query else "")) if rebase else url
        request = Request(target, headers={"User-Agent": "investedia-sitemap-verifier/1"})
        with urlopen(request, timeout=timeout) as response:  # follows redirects; compare the final URL
            return response.status, response.geturl(), dict(response.headers), response.read(60 * 1024 * 1024)

    issues = []
    _, _, _, data = get(seo.SITE + "/sitemap.xml")
    index_rows = parse(data)
    check_rows("sitemap.xml", index_rows, len(data), now, issues)
    urls, children = [], {}
    for loc, child_mod in index_rows:
        _, _, _, body = get(loc)
        rows = parse(body)
        check_rows(urlsplit(loc).path, rows, len(body), now, issues)
        children[urlsplit(loc).path[1:]] = {"urls": len(rows), "dated": sum(1 for _, m in rows if m), "lastmod": child_mod}
        urls.extend(u for u, _ in rows)
    dupes = [u for u, n in Counter(urls).items() if n > 1]
    if dupes:
        issues.append(f"{len(dupes)} URLs listed more than once, e.g. {dupes[:3]}")
    # Sample across sections so a small sample still covers every URL type.
    by_kind = {}
    for url in sorted(set(urls)):
        parts = urlsplit(url)
        kind = parts.path if parts.query else "/" + parts.path.strip("/").split("/")[0] + ("/*" if parts.path.count("/") > 1 else "")
        by_kind.setdefault(kind, []).append(url)
    rng = random.Random(seed)
    per = max(1, sample // max(1, len(by_kind)))
    chosen = [u for rows in by_kind.values() for u in rng.sample(rows, min(per, len(rows)))]
    rest = sorted(set(urls) - set(chosen))
    chosen += rng.sample(rest, max(0, min(len(rest), sample - len(chosen))))
    results = Counter()
    for url in chosen:
        try:
            status, final, headers, body = get(url)
        except Exception as error:  # noqa: BLE001 - reported, not raised
            issues.append(f"{url}: {error}")
            results["error"] += 1
            continue
        head = seo_validate.Head(body.decode("utf-8", "replace"))
        robots = (headers.get("X-Robots-Tag") or headers.get("x-robots-tag") or "") + head.meta.get("robots", "")
        problems = [text for ok, text in (
            (status == 200, f"HTTP {status}"),
            (urlsplit(final).path == urlsplit(base + urlsplit(url).path).path, f"redirected to {final}"),
            (head.canonicals == [url], f"canonical {head.canonicals}"),
            ("noindex" not in robots, "noindex"),
        ) if not ok]
        results["ok" if not problems else "fail"] += 1
        if problems:
            issues.append(f"{url}: {', '.join(problems)}")
    apex = None
    if urlsplit(base).netloc == HOST:
        # Owner decision D10: the apex submission is redundant once the apex redirects to this index.
        try:
            apex = get("https://" + HOST.removeprefix("www.") + "/sitemap.xml", rebase=False)[1]
        except Exception as error:  # noqa: BLE001
            apex = f"error: {error}"
    return {"ok": not issues, "issues": issues[:40], "issue_count": len(issues), "sitemap_urls": len(urls),
            "apex_sitemap_resolves_to": apex,
            "unique_urls": len(set(urls)), "with_lastmod": sum(c["dated"] for c in children.values()),
            "children": children, "sampled": len(chosen), "sample_results": dict(results)}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("site", nargs="?", type=Path, help="Collected site folder after tools/seo.py")
    parser.add_argument("--base", help="Hosted origin to check instead, e.g. https://www.investedia.com")
    parser.add_argument("--sample", type=int, help="Check a deterministic sample of N URLs")
    parser.add_argument("--classify", action="store_true",
                        help="Also test unselected library articles against the automatic quality gate (slow)")
    args = parser.parse_args()
    if bool(args.site) == bool(args.base):
        parser.error("give a site folder or --base")
    report = (verify_hosted(args.base, args.sample or 60) if args.base
              else verify_built(args.site.resolve(), args.sample, args.classify))
    print(json.dumps(report, indent=1, sort_keys=True))
    sys.exit(0 if report["ok"] else 1)


if __name__ == "__main__":
    main()
