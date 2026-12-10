#!/usr/bin/env python3
"""Globe page archive: every published article with a place, 2000 to now, one compact file per year.

Inputs (published files only, already served by the site):
  assets/globe/library-index/all-*.json   the article library (2016 to now)
  assets/history/library/all-*.json        the published history archive (2000 to now)
Output:
  assets/globe/archive/meta.json           per-month and per-year counts for the timeline
  assets/globe/archive/YYYY.json           {"y", "src": [source names], "rows": [[id, headline, category,
                                           minutes since 1970, lat, lon, place, country, source index, region, full]]}
                                           full = where the full article is published, so the Globe page can open it:
                                           "h<n>" history shard n (assets/history/index.json articles[n]),
                                           "d<k>" library-days file k days from the row's UTC date, "L" assets/globe/library/<id>.json
The Globe page (assets/globe/app.html and its embedded globe) loads a year only when the timeline reaches it.
The homepage globe never loads these files. One library: rows carry no news/history label.

Usage: python tools/globe-news/build_globe_archive.py [repo root]
"""
import glob
import json
import os
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone

ROOT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", ".."))
CATS = {"economy", "companies", "markets", "geopolitics", "commodities", "technology", "crypto"}


def rows_from(pattern):
    for path in sorted(glob.glob(os.path.join(ROOT, pattern))):
        if os.path.basename(path) == "all.json":
            continue  # the combined copy of the library parts
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        yield from (data if isinstance(data, list) else data.get("rows") or data.get("articles") or [])


def full_pointers():
    """Where each article's full published version lives (history shards, library day bundles, library files)."""
    ptr = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "assets/history/find/all-*.json"))):
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
        i = d["cols"].index("shard")
        for r in d["rows"]:
            ptr[r[0]] = "h%d" % r[i]
    ids = os.path.join(ROOT, "assets/globe/library-days/ids.json")
    if os.path.exists(ids):
        with open(ids, encoding="utf-8") as f:
            for rid, day in json.load(f).items():
                ptr.setdefault(rid, day)  # a date for now; turned into a day offset per row below
    for path in glob.glob(os.path.join(ROOT, "assets/globe/library/*.json")):
        ptr.setdefault(os.path.basename(path)[:-5], "L")
    return ptr


def main():
    seen, years, ptr = set(), defaultdict(list), full_pointers()
    for r in list(rows_from("assets/globe/library-index/all-*.json")) + list(rows_from("assets/history/library/all-*.json")):
        rid, head, t = r.get("id"), (r.get("h") or "").strip(), r.get("t")
        la, lo = r.get("la"), r.get("lo")
        if not rid or rid in seen or not head or not t or not isinstance(la, (int, float)) or not isinstance(lo, (int, float)):
            continue
        try:
            ts = datetime.fromisoformat(t.replace("Z", "+00:00")).astimezone(timezone.utc)
        except ValueError:
            continue
        if not (-90 <= la <= 90 and -180 <= lo <= 180) or ts.year < 2000:
            continue
        seen.add(rid)
        cat = r.get("c") if r.get("c") in CATS else "economy"
        full = ptr.get(rid, "")
        if len(full) == 10 and full[4] == "-":  # library-days date
            try:
                full = "d%d" % (datetime.fromisoformat(full).date() - ts.date()).days
            except ValueError:
                full = ""
        years[ts.year].append((int(ts.timestamp() // 60), rid, head, cat, round(la, 3), round(lo, 3), r.get("p") or "", r.get("n") or "", r.get("s") or "", r.get("g") or "", full))

    out = os.path.join(ROOT, "assets", "globe", "archive")
    os.makedirs(out, exist_ok=True)
    months, per_year, total = Counter(), {}, 0
    for y in sorted(years):
        rows = sorted(years[y])
        src, sidx, packed = [], {}, []
        for m, rid, head, cat, la, lo, place, country, s, g, full in rows:
            if s not in sidx:
                sidx[s] = len(src)
                src.append(s)
            packed.append([rid, head, cat, m, la, lo, place, country, sidx[s], g] + ([full] if full else []))
            months[datetime.fromtimestamp(m * 60, timezone.utc).strftime("%Y-%m")] += 1
        with open(os.path.join(out, f"{y}.json"), "w", encoding="utf-8") as f:
            json.dump({"y": y, "src": src, "rows": packed}, f, ensure_ascii=False, separators=(",", ":"))
        per_year[str(y)] = len(rows)
        total += len(rows)
    first = min(m for y in years for m, *_ in years[y])
    last = max(m for y in years for m, *_ in years[y])
    meta = {"schema": "investedia.globe-archive/v1", "total": total, "first": first, "last": last,
            "years": per_year, "months": dict(sorted(months.items()))}
    with open(os.path.join(out, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, separators=(",", ":"))
    full = sum(1 for y in years for r in years[y] if r[-1])
    print(f"{total} articles, {len(per_year)} years, {min(per_year)}-{max(per_year)}; {full} with a full article to open")


if __name__ == "__main__":
    main()
