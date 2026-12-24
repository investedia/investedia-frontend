#!/usr/bin/env python3
"""Archive SEO consistency on a COLLECTED site (the folder the deploy builds, after tools/seo.py), against the approved manifests.

  withdrawn  (data/releases/withdrawals/*.json): the id is in no history sitemap, no history lookup shard (entry or link), no article,
             search, explorer, seo or find shard, no `related` list of another article, no Globe archive file.
  corrected  (data/releases/corrections/*.json): the id is in a history sitemap exactly once at /history?id=<id>; its SEO row has the
             canonical https://www.investedia.com/history?id=<id>, the corrected headline in jsonld (headline and about.name), the corrected
             date in about.startDate, a title that starts with the headline (or its cut) and a description taken from the summary; its search
             row carries the corrected headline and date; its lookup entry points at a shard that holds it; no old headline remains anywhere.
Usage: seo_archive_consistency.py SITE_DIR   (exit 1 with a list of problems; 0 when clean)"""
import glob, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CANON = "https://www.investedia.com/history?id="


def manifests():
    wd, co = {}, {}
    for f in sorted((ROOT / "data/releases/withdrawals").glob("*.json")):
        for x in json.load(open(f, encoding="utf-8"))["items"]: wd[x["id"]] = x
    for f in sorted((ROOT / "data/releases/corrections").glob("*.json")):
        for x in json.load(open(f, encoding="utf-8"))["items"]: co[x["id"]] = x
    return wd, co


def rows(path):
    d = json.loads(path.read_text(encoding="utf-8"))
    return d["rows"] if isinstance(d, dict) and "rows" in d else d


def check(site, wd, co):
    site, problems = pathlib.Path(site), []
    hist = site / "assets/history"
    idx = json.loads((hist / "index.json").read_text(encoding="utf-8"))
    sitemap = "".join(p.read_text(encoding="utf-8") for p in sorted(site.glob("sitemap-history-*.xml")))
    locs = re.findall(r"<loc>([^<]+)</loc>", sitemap)
    # all shard texts by kind, once
    kinds = {k: [(e["file"], (hist / e["file"]).read_text(encoding="utf-8")) for e in idx.get(k, []) if isinstance(e, dict) and "file" in e]
             for k in ("articles", "search", "explorer", "seo", "find")}
    lookup = {}
    for p in sorted((site / "assets/seo-history").glob("*.json")): lookup.update(json.loads(p.read_text(encoding="utf-8")))
    archive = [(p.name, p.read_text(encoding="utf-8")) for p in sorted((site / "assets/globe/archive").glob("*.json"))]
    art_rows = {}
    for f, t in kinds["articles"]:
        for r in json.loads(t)["rows"]: art_rows[r["id"]] = (f, r)
    related_of = {}
    for aid, (f, r) in art_rows.items():
        for rel in r.get("related") or []: related_of.setdefault(rel.get("id"), []).append(aid)
    seo_rows = {r["id"]: r for f, t in kinds["seo"] for r in json.loads(t)["rows"]}
    search_rows = {r["id"]: r for f, t in kinds["search"] for r in json.loads(t)["rows"]}
    link_targets = {href for entry in lookup.values() for href, _ in entry.get("links", [])}

    for i in wd:
        if CANON + i in locs: problems.append(f"withdrawn {i}: in a history sitemap")
        if i in lookup: problems.append(f"withdrawn {i}: has a history lookup entry")
        if "/history?id=" + i in link_targets: problems.append(f"withdrawn {i}: linked from another page's related links")
        for kind, items in kinds.items():
            for f, t in items:
                if i in t: problems.append(f"withdrawn {i}: present in {f}")
        for name, t in archive:
            if i in t: problems.append(f"withdrawn {i}: present in Globe archive {name}")
    for i, x in co.items():
        if locs.count(CANON + i) != 1: problems.append(f"corrected {i}: sitemap has it {locs.count(CANON + i)} times")
        r = seo_rows.get(i)
        if not r: problems.append(f"corrected {i}: no SEO row"); continue
        j = r["jsonld"]
        if r["canonical"] != CANON + i: problems.append(f"corrected {i}: canonical {r['canonical']}")
        if j.get("headline") != x["headline"] or j.get("about", {}).get("name") != x["headline"]: problems.append(f"corrected {i}: jsonld headline differs")
        if x.get("date") and j.get("about", {}).get("startDate") != x["date"]: problems.append(f"corrected {i}: jsonld startDate {j.get('about', {}).get('startDate')}")
        head = r["title"].replace(" | Investedia", "").rstrip("…").rstrip()
        if not x["headline"].startswith(head): problems.append(f"corrected {i}: SEO title does not start the headline")
        if not x["summary"].startswith(r["description"].rstrip("…").rstrip()[:60]): problems.append(f"corrected {i}: SEO description is not from the summary")
        s = search_rows.get(i)
        if not s or s["title"] != x["headline"] or (x.get("date") and s["date"] != x["date"]): problems.append(f"corrected {i}: search row differs")
        e = lookup.get(i)
        if not e or i not in art_rows or e["file"] != art_rows[i][0]: problems.append(f"corrected {i}: lookup entry does not point at the shard that holds it")
        for kind, items in kinds.items():
            for f, t in items:
                if x["before_headline"] != x["headline"] and x["before_headline"] in t: problems.append(f"corrected {i}: old headline still in {f}")
        for name, t in archive:
            if x["before_headline"] != x["headline"] and x["before_headline"] in t: problems.append(f"corrected {i}: old headline in Globe archive {name}")
    return problems


def main():
    wd, co = manifests()
    problems = check(sys.argv[1], wd, co)
    print(json.dumps({"withdrawn_checked": len(wd), "corrected_checked": len(co), "problems": problems[:50], "problem_count": len(problems)}, ensure_ascii=False))
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
