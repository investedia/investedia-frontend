#!/usr/bin/env python3
"""Globe page archive: every published article with a place, 2000 to now, one compact file per year (per month for the big years).

Inputs (published files only, already served by the site):
  assets/globe/library-index/all-*.json   the article library (2016 to now)
  assets/history/library/all-*.json        the published history archive (2000 to now)
Output:
  assets/globe/archive/meta.json           per-month and per-year counts for the timeline
  assets/globe/archive/duplicates.json     news articles left out because they repeat another from the same source, headline, day and place (id -> kept id)
  assets/globe/archive/company-places.json Wikidata headquarters coordinates of the companies history articles name, by Wikidata id
  assets/globe/archive/YYYY.json           small years: {"y", "src": [source names], "rows": [[id, headline, category,
                                           minutes since 1970, lat, lon, place, country, source index, region, full]]}
                                           full = where the full article is published, so the Globe page can open it:
                                           "h<n>" history shard n (assets/history/index.json articles[n]),
                                           "d<k>" library-days file k days from the row's UTC date, "L" assets/globe/library/<id>.json
  assets/globe/archive/YYYY-MM.json        the same, one month; used for years with 2,500+ articles (meta.json "split" lists them)
The Globe page (assets/globe/app.html and its embedded globe) loads a year only when the timeline reaches it.
The homepage globe never loads these files. One library: rows carry no news/history label.

Usage: python tools/globe-news/build_globe_archive.py [repo root] [--check] [--allow-shrink]
It is deterministic and writes only files whose content changed, so it can run after every robot run.
"""
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
CHECK = "--check" in sys.argv  # report what would change and exit 1 if the archive is out of date; writes nothing
ROOT = os.path.abspath(ARGS[0] if ARGS else os.path.join(os.path.dirname(__file__), "..", ".."))
SPLIT_MIN = 2500  # a year with this many articles or more is stored as month files
CATS = {"economy", "companies", "markets", "geopolitics", "commodities", "technology", "crypto"}


# Country names as the Globe's map spells them (assets/globe/countries-50m.json). The map tints and selects a country by matching an article's
# country string to these, so a different spelling ("United States", "Türkiye", "Czech Republic") leaves that country untinted.
COUNTRY_ALIAS = {
    "United States": "United States of America", "Türkiye": "Turkey", "Bosnia and Herzegovina": "Bosnia and Herz.", "North Macedonia": "Macedonia",
    "the United Kingdom": "United Kingdom", "Cote d'Ivoire": "Côte d'Ivoire", "Solomon Islands": "Solomon Is.", "Central African Republic": "Central African Rep.",
    "DR Congo": "Dem. Rep. Congo", "Democratic Republic of the Congo": "Dem. Rep. Congo", "Dominican Republic": "Dominican Rep.", "Equatorial Guinea": "Eq. Guinea",
    "Sao Tome and Principe": "São Tomé and Principe", "Republic of the Congo": "Congo", "South Sudan": "S. Sudan", "US Virgin Islands": "U.S. Virgin Is.",
    "Northern Mariana Islands": "N. Mariana Is.", "Marshall Islands": "Marshall Is.", "Eswatini": "eSwatini", "the Czech Republic": "Czechia", "Czech Republic": "Czechia",
    "The Gambia": "Gambia", "The Bahamas": "Bahamas", "Cape Verde": "Cabo Verde", "the Netherlands": "Netherlands", "Cook Islands": "Cook Is.", "Faroe Islands": "Faeroe Is.",
    "Naoero": "Nauru", "Antigua and Barbuda": "Antigua and Barb.", "French Polynesia": "Fr. Polynesia", "Saint Vincent and the Grenadines": "St. Vin. and Gren.",
    "Saint Kitts and Nevis": "St. Kitts and Nevis", "Cayman Islands": "Cayman Is.", "the Philippines": "Philippines", "Turks and Caicos Islands": "Turks and Caicos Is.",
    "the United Arab Emirates": "United Arab Emirates", "ER": "Eritrea", "PW": "Palau", "NR": "Nauru",
}


# Regions for countries the vote below can't settle or gets wrong, as the Globe app's own table (tools/globe-news/build.py, World Bank regions)
# gives them. Taiwan: the library marks its rows "eu", so a vote would copy that mistake.
REGION_FIX = {"Taiwan": "asia", "Hong Kong": "asia", "Macao": "asia", "N. Mariana Is.": "asia", "Palau": "asia",
              "São Tomé and Principe": "af", "Eritrea": "af", "U.S. Virgin Is.": "latam"}


def map_countries():
    """Map country name -> bounding box (west, south, east, north) of its shapes in assets/globe/countries-50m.json."""
    path = os.path.join(ROOT, "assets/globe/countries-50m.json")
    with open(path, encoding="utf-8") as f:
        rows = json.load(f)
    boxes = {}
    for e in rows:
        xs, ys = [], []
        for ring in e[3:]:
            x = y = 0
            for k in range(0, len(ring) - 1, 2):
                x += ring[k]; y += ring[k + 1]; xs.append(x / 50); ys.append(y / 50)
        boxes[e[0]] = (min(xs), min(ys), max(xs), max(ys)) if xs else None
    return boxes


def inside(box, la, lo, pad=1.0):
    """The point is within the country's bounding box (plus about 100 km), so a place that only shares a country's name is not filled."""
    return bool(box) and box[1] - pad <= la <= box[3] + pad and box[0] - pad <= lo <= box[2] + pad


def shrink_problem(before, now):
    """Why a rebuild looks like lost input rather than ordinary withdrawals, or None.
    before: the current meta.json; now: Counter of articles per month ("YYYY-MM") about to be written.
    A few withdrawn articles pass (the Globe must drop them); a month that loses 10% and 20+ articles, or the total losing 1%, does not."""
    old_months, old_total = before.get("months") or {}, before.get("total") or 0
    total = sum(now.values())
    if old_total and total < 0.99 * old_total:
        return f"{total} articles, the archive has {old_total} (more than 1% fewer)"
    for m, n in sorted(old_months.items()):
        lost = n - now.get(m, 0)
        if lost >= 20 and lost > 0.1 * n:
            return f"{m} would have {now.get(m, 0)} articles, the archive has {n}"
    return None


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


def company_places():
    """Headquarters coordinates for companies named in history articles, by Wikidata id only (no name matching).
    A history article names a company with a Wikidata id (match "identifier"); assets/globe/companies-wd.json carries that company's
    headquarters city and coordinates from Wikidata (CC0). Those coordinates draw the article's orange line on the Globe page."""
    wd = {}
    path = os.path.join(ROOT, "assets/globe/companies-wd.json")
    names = set()
    idx = os.path.join(ROOT, "assets/globe/companies-wd-index.json")
    if os.path.exists(idx):
        with open(idx, encoding="utf-8") as f:
            names = {c.lower() for c in json.load(f).get("lookups", {}).get("c", [])}
    city_states = {"singapore", "hong kong", "macau", "macao", "monaco", "luxembourg", "vatican city"}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for c in json.load(f).get("companies", []):
                la, lo, city = c.get("la"), c.get("lo"), (c.get("city") or "").strip()
                if not (c.get("q") and isinstance(la, (int, float)) and isinstance(lo, (int, float)) and -90 <= la <= 90 and -180 <= lo <= 180):
                    continue
                low = city.lower()
                if low and low not in city_states and (low in names or low == (c.get("c") or "").lower()):
                    continue  # the "city" is a country name: the point is the country's centre, not a headquarters
                wd[c["q"]] = [round(la, 4), round(lo, 4), city]
    places = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "assets/history/articles/*.json"))):
        with open(path, encoding="utf-8") as f:
            for a in json.load(f).get("rows", []):
                for c in a.get("companies") or []:
                    q = c.get("qid")
                    if q and c.get("match") == "identifier" and q in wd:
                        places[q] = wd[q]
    return dict(sorted(places.items()))


def main():
    seen, years, ptr = set(), defaultdict(list), full_pointers()
    mapnames, news_ids, filled_country, renamed, richness = map_countries(), set(), 0, 0, {}
    sources = [("n", r) for r in rows_from("assets/globe/library-index/all-*.json")] + [("h", r) for r in rows_from("assets/history/library/all-*.json")]
    for tag, r in sources:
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
        place, country = r.get("p") or "", r.get("n") or ""
        fixed = COUNTRY_ALIAS.get(country, country)
        if fixed != country:
            renamed += 1
            country = fixed
        if not country and COUNTRY_ALIAS.get(place, place) in mapnames and inside(mapnames[COUNTRY_ALIAS.get(place, place)], la, lo):
            country = COUNTRY_ALIAS.get(place, place)  # no country, but the place is a country and the point lies in it (St. Helena, California is not Saint Helena)
            filled_country += 1
        if tag == "n":
            news_ids.add(rid)
        if tag == "n":
            richness[rid] = (bool(r.get("i")), int(r.get("k") or 0) if str(r.get("k") or "0").isdigit() else 0)
        years[ts.year].append((int(ts.timestamp() // 60), rid, head, cat, round(la, 3), round(lo, 3), place, country, r.get("s") or "", r.get("g") or "", full))

    # region: a country whose articles (10 or more) agree 90% on one region gives that region to its articles without one
    votes = defaultdict(Counter)
    for y in years:
        for row in years[y]:
            if row[7] and row[9]:
                votes[row[7]][row[9]] += 1
    region_of = {c: v.most_common(1)[0][0] for c, v in votes.items() if sum(v.values()) >= 10 and v.most_common(1)[0][1] >= .9 * sum(v.values())}
    region_of.update(REGION_FIX)
    filled_region = 0
    for y in years:
        for i, row in enumerate(years[y]):
            if row[7] in REGION_FIX and row[9] and row[9] != REGION_FIX[row[7]]:
                years[y][i] = row[:9] + (REGION_FIX[row[7]],) + row[10:]  # a wrong region carried in the library (Taiwan "eu")
                filled_region += 1
            elif not row[9] and row[7] in region_of:
                years[y][i] = row[:9] + (region_of[row[7]],) + row[10:]
                filled_region += 1

    # exact duplicates among news articles: same source, headline, day and place (the same story from other publishers is kept)
    groups = defaultdict(list)
    for y in years:
        for row in years[y]:
            if row[1] in news_ids:
                groups[(row[2].lower(), row[0] // 1440, row[8], row[6])].append(row)
    dropped = {}
    for g in groups.values():
        if len(g) > 1:
            g.sort(key=lambda row: (not row[10], not richness.get(row[1], (0, 0))[0], -richness.get(row[1], (0, 0))[1], row[1]))
            # keep the one that opens a full article, then the one with a picture, then the one more sources carry, then the lowest id
            for row in g[1:]:
                dropped[row[1]] = g[0][1]
    if dropped:
        for y in years:
            years[y] = [row for row in years[y] if row[1] not in dropped]

    outs = [os.path.join(ROOT, "assets", "globe", "archive")]
    mirror = os.path.join(ROOT, "docs", "assets", "globe")
    if os.path.isdir(mirror):
        outs.append(os.path.join(mirror, "archive"))  # the website's mirror copy stays identical
    # safety: a partial or moved input must not delete months that the robot would then commit
    try:
        with open(os.path.join(outs[0], "meta.json"), encoding="utf-8") as f:
            before = json.load(f)
    except (OSError, ValueError):
        before = {}
    now = Counter(datetime.fromtimestamp(r[0] * 60, timezone.utc).strftime("%Y-%m") for y in years for r in years[y])
    problem = shrink_problem(before, now)
    if problem and "--allow-shrink" not in sys.argv:
        print("refusing to write: " + problem + "; rerun with --allow-shrink if that is intended")
        sys.exit(2)
    if not CHECK:
        for o in outs:
            os.makedirs(o, exist_ok=True)
    months, per_year, split, total, wanted = Counter(), {}, {}, 0, set()
    changed = []

    def put(name, text):
        wanted.add(name)
        for o in outs:
            path = os.path.join(o, name)
            if os.path.exists(path):
                with open(path, encoding="utf-8") as f:
                    if f.read() == text:
                        continue  # unchanged: nothing is rewritten, so a robot run touches only the months that changed
            if CHECK:
                changed.append(name)
                continue
            tmp = path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(text)
            os.replace(tmp, path)  # atomic: a crash never leaves a half-written file for the robot to commit
            changed.append(name)

    def pack(rows):
        src, sidx, packed = [], {}, []
        for m, rid, head, cat, la, lo, place, country, s, g, full in rows:
            if s not in sidx:
                sidx[s] = len(src)
                src.append(s)
            packed.append([rid, head, cat, m, la, lo, place, country, sidx[s], g] + ([full] if full else []))
            months[datetime.fromtimestamp(m * 60, timezone.utc).strftime("%Y-%m")] += 1
        return src, packed

    for y in sorted(years):
        rows = sorted(years[y])
        if len(rows) >= SPLIT_MIN:  # a big year is stored as one file per month, so a window loads (and a robot run rewrites) only the months it needs
            by_month = defaultdict(list)
            for r in rows:
                by_month[datetime.fromtimestamp(r[0] * 60, timezone.utc).strftime("%Y-%m")].append(r)
            split[str(y)] = sorted(by_month)
            for mk in sorted(by_month):
                src, packed = pack(by_month[mk])
                put(f"{mk}.json", json.dumps({"y": y, "m": mk, "src": src, "rows": packed}, ensure_ascii=False, separators=(",", ":")))
        else:
            src, packed = pack(rows)
            put(f"{y}.json", json.dumps({"y": y, "src": src, "rows": packed}, ensure_ascii=False, separators=(",", ":")))
        per_year[str(y)] = len(rows)
        total += len(rows)
    first = min(m for y in years for m, *_ in years[y])
    last = max(m for y in years for m, *_ in years[y])
    meta = {"schema": "investedia.globe-archive/v1", "total": total, "first": first, "last": last,
            "years": per_year, "split": split, "months": dict(sorted(months.items()))}
    put("meta.json", json.dumps(meta, separators=(",", ":")))
    put("duplicates.json", json.dumps({"schema": "investedia.globe-archive-duplicates/v1", "rule": "news articles with the same source, headline, day and place; the one that opens a full article, then has a picture, then more sources, then the lowest id is kept",
                                      "dropped": dict(sorted(dropped.items()))}, separators=(",", ":")))
    cp = company_places()
    put("company-places.json", json.dumps({"schema": "investedia.globe-company-places/v1", "source": "Wikidata (CC0) P159 headquarters location and P625 coordinates, via assets/globe/companies-wd.json",
                                           "places": cp}, ensure_ascii=False, separators=(",", ":")))
    for o in outs:  # files of an older layout or a withdrawn month go away
        for name in sorted(os.listdir(o)) if os.path.isdir(o) else []:
            if re.fullmatch(r"(\d{4}|\d{4}-\d{2})\.json", name) and name not in wanted:
                if CHECK:
                    changed.append(name + " (stale)")
                else:
                    os.remove(os.path.join(o, name))
                    changed.append(name + " (removed)")
    full = sum(1 for y in years for r in years[y] if r[-1])
    print(f"{total} articles, {len(per_year)} years, {min(per_year)}-{max(per_year)}; {full} with a full article to open; {len(split)} years stored by month; {renamed} country names matched to the map, {filled_country} countries and {filled_region} regions filled, {len(dropped)} exact duplicates left out")
    names = sorted(set(changed))
    print(("out of date: " if CHECK else "written: ") + (", ".join(names) if len(names) <= 12 else f"{len(names)} files, e.g. {names[0]}, {names[-1]}") if names else ("out of date: " if CHECK else "written: ") + "nothing changed")
    if CHECK and changed:
        sys.exit(1)


if __name__ == "__main__":
    main()
