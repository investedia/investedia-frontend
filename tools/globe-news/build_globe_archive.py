#!/usr/bin/env python3
"""Globe page archive: every published article with a place, 2000 to now, one compact file per year (per month for the big years).

Inputs (published files only, already served by the site):
  assets/globe/library-index/all-*.json   the article library (2016 to now)
  assets/history/library/all-*.json        the published history archive (2000 to now)
Output:
  assets/globe/archive/meta.json           per-month and per-year counts for the timeline, and "articles": the site's one
                                           count of unique published articles (exact duplicates excluded; COUNTS.md)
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

Safeguards (owner, 9 Dec 2026: never stop updating silently, never delete history because of incomplete input):
  - every input part its manifest lists must be present, readable and hold the counted rows (library-index/meta.json,
    history/index.json "library"); otherwise exit 3 and write nothing
  - an article already in the archive may only disappear if tools/globe-news/archive-withdrawals.json lists it
    (or it is an exact duplicate this build leaves out); otherwise exit 2 and write nothing, unless --allow-shrink
    (the ids it then drops are printed, so the run log records them)
  - a year or month file is removed only after the files replacing that period are written and read back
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



class InputError(Exception):
    pass


def _read(rel):
    path = os.path.join(ROOT, rel)
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        raise InputError(f"missing: {rel}")
    except (OSError, ValueError) as e:
        raise InputError(f"unreadable: {rel} ({e.__class__.__name__})")


def _rows(data):
    return data if isinstance(data, list) else data.get("rows") or data.get("articles") or []


def load_inputs():
    """(news rows, history rows), checked against the manifests that list them. Raises InputError if anything is missing,
    unreadable, empty or short, so a partial input can never shrink the archive."""
    meta = _read("assets/globe/library-index/meta.json")
    parts, total = meta.get("all_parts"), meta.get("total")
    if not isinstance(parts, int) or parts < 1 or not isinstance(total, int) or total < 1:
        raise InputError("assets/globe/library-index/meta.json has no all_parts/total")
    news = []
    for i in range(1, parts + 1):
        rows = _rows(_read(f"assets/globe/library-index/all-{i}.json"))
        if not rows:
            raise InputError(f"empty: assets/globe/library-index/all-{i}.json")
        news += rows
    if len(news) != total:
        raise InputError(f"library-index has {len(news)} rows, its meta.json counts {total}")
    unknown(glob.glob(os.path.join(ROOT, "assets/globe/library-index/all-*.json")),
            {f"all-{i}.json" for i in range(1, parts + 1)}, "assets/globe/library-index/meta.json all_parts")
    idx = _read("assets/history/index.json")
    lib = idx.get("library") or []
    if not lib:
        raise InputError("assets/history/index.json lists no library parts")
    unknown(glob.glob(os.path.join(ROOT, "assets/history/library/all-*.json")),
            {os.path.basename(e["file"]) for e in lib}, "assets/history/index.json library[]")
    hist = []
    for e in lib:
        rows = _rows(_read("assets/history/" + e["file"]))
        if len(rows) != e.get("rows"):
            raise InputError(f"assets/history/{e['file']} has {len(rows)} rows, index.json counts {e.get('rows')}")
        hist += rows
    want = (idx.get("library_meta") or {}).get("total")
    if not isinstance(want, int) or len(hist) != want:
        raise InputError(f"history library has {len(hist)} rows, index.json library_meta.total counts {want}")
    return news, hist


def unknown(paths, listed, manifest):
    """A part on disk that its manifest doesn't list means the manifest and the files are out of step: stop."""
    extra = sorted(os.path.basename(p) for p in paths if os.path.basename(p) not in listed)
    if extra:
        raise InputError(f"{', '.join(extra[:5])} not listed in {manifest}")


def withdrawals():
    """Ids that may leave the archive: tools/globe-news/archive-withdrawals.json (who withdrew what, when, and why)."""
    d = _read("tools/globe-news/archive-withdrawals.json")
    if d.get("schema") != "investedia.globe-archive-withdrawals/v1":
        raise InputError("tools/globe-news/archive-withdrawals.json: unknown schema")
    return {w["id"] for w in d.get("withdrawn", [])}


def previous_ids(out):
    """Ids per period in the archive as it stands, from its own meta.json; None on a first build."""
    mp = os.path.join(out, "meta.json")
    if not os.path.exists(mp):
        return None
    with open(mp, encoding="utf-8") as f:
        meta = json.load(f)
    prev = {}
    for y in meta.get("years", {}):
        for name in meta.get("split", {}).get(y, [y]):
            try:
                with open(os.path.join(out, name + ".json"), encoding="utf-8") as f:
                    prev[name] = {r[0] for r in json.load(f)["rows"]}
            except (OSError, ValueError, KeyError):
                raise InputError(f"the current archive file {name}.json is missing or unreadable, so a shrink can't be ruled out")
    return prev


def full_pointers():
    """Where each article's full published version lives (history shards, library day bundles, library files)."""
    ptr = {}
    idx = _read("assets/history/index.json")
    find, shards = idx.get("find") or [], idx.get("articles") or []
    if not find or not shards:
        raise InputError("assets/history/index.json lists no find or articles parts")
    unknown(glob.glob(os.path.join(ROOT, "assets/history/find/all-*.json")),
            {os.path.basename(e["file"]) for e in find}, "assets/history/index.json find[]")
    held, heads = defaultdict(set), {}
    for e in find:
        d = _read("assets/history/" + e["file"])
        rows = d.get("rows") if isinstance(d, dict) else None
        if not rows or len(rows) != e.get("rows"):
            raise InputError(f"assets/history/{e['file']} has {len(rows or [])} rows, index.json counts {e.get('rows')}")
        i = d["cols"].index("shard")
        for r in rows:
            if not isinstance(r[i], int) or not 0 <= r[i] < len(shards):
                raise InputError(f"assets/history/{e['file']}: {r[0]} points to shard {r[i]}, index.json has {len(shards)}")
            ptr[r[0]] = "h%d" % r[i]
            heads[r[0]] = r[2]
            held[r[i]].add(r[0])
    # A pointer is only written if its shard really holds the article: a repacked bundle with a stale find index stops here.
    for n, ids in held.items():
        have = {r.get("id") for r in _rows(_read("assets/history/" + shards[n]["file"]))}
        if not ids <= have:
            raise InputError(f"history shard {n} ({shards[n]['file']}) lacks {len(ids - have)} articles that find points to it")
    ids = os.path.join(ROOT, "assets/globe/library-days/ids.json")
    if os.path.exists(ids):
        with open(ids, encoding="utf-8") as f:
            for rid, day in json.load(f).items():
                ptr.setdefault(rid, day)  # a date for now; turned into a day offset per row below
    for path in glob.glob(os.path.join(ROOT, "assets/globe/library/*.json")):
        ptr.setdefault(os.path.basename(path)[:-5], "L")
    return ptr, heads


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
    try:
        news, hist = load_inputs()
        allowed = withdrawals()
        ptr, heads = full_pointers()
        stale = [r.get("id") for r in hist if r.get("id") in heads and (r.get("h") or "").strip() != heads[r["id"]]]
        if stale:
            raise InputError(f"{len(stale)} history library headlines differ from assets/history/find (e.g. {stale[0]}): the history bundle is half rebuilt")
    except InputError as e:
        print(f"input error, nothing written: {e}")
        sys.exit(3)
    seen, years, published = set(), defaultdict(list), set()
    mapnames, news_ids, filled_country, renamed, richness = map_countries(), set(), 0, 0, {}
    sources = [("n", r) for r in news] + [("h", r) for r in hist]
    for tag, r in sources:
        rid, head, t = r.get("id"), (r.get("h") or "").strip(), r.get("t")
        if rid and head:
            published.add(rid)  # every published article counts once, with or without a place on the map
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
    # safety: an article already in the archive may only leave it if the withdrawal list names it (or it is a duplicate left out below)
    try:
        prev = previous_ids(outs[0])
    except InputError as e:
        print(f"input error, nothing written: {e}")
        sys.exit(3)
    if prev is not None:
        now_ids = {r[1] for y in years for r in years[y]}
        gone = {}
        for period, ids in sorted(prev.items()):
            lost = ids - now_ids - allowed - set(dropped)
            if lost:
                gone[period] = sorted(lost)
        if gone:
            n = sum(len(v) for v in gone.values())
            detail = "; ".join(f"{k}: {len(v)} ({', '.join(v[:5])}{' …' if len(v) > 5 else ''})" for k, v in gone.items())
            if "--allow-shrink" not in sys.argv:
                print(f"refusing to write: {n} articles already in the archive are missing from the input and not on the withdrawal list "
                      f"(tools/globe-news/archive-withdrawals.json): {detail}. Add real withdrawals to that list, or rerun with --allow-shrink")
                sys.exit(2)
            print(f"--allow-shrink: {n} articles leave the archive without a listed withdrawal: " + ", ".join(i for v in gone.values() for i in v))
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
    # The site's one article count (homepage, Cloudflare site-stats Function, tools/site_stats.py; see COUNTS.md):
    # unique published articles = distinct ids across the news library and the history library, minus the exact
    # duplicates left out above. "total" stays the number of rows on the Globe (articles with a place).
    counts = {"library_rows": len(news) + len(hist), "unique_ids": len(published), "duplicates": len(dropped),
              "without_place": len(published - seen)}
    meta = {"schema": "investedia.globe-archive/v1", "total": total, "articles": len(published) - len(dropped), "counts": counts,
            "first": first, "last": last, "years": per_year, "split": split, "months": dict(sorted(months.items()))}
    put("meta.json", json.dumps(meta, separators=(",", ":")))
    put("duplicates.json", json.dumps({"schema": "investedia.globe-archive-duplicates/v1", "rule": "news articles with the same source, headline, day and place; the one that opens a full article, then has a picture, then more sources, then the lowest id is kept",
                                      "dropped": dict(sorted(dropped.items()))}, separators=(",", ":")))
    cp = company_places()
    put("company-places.json", json.dumps({"schema": "investedia.globe-company-places/v1", "source": "Wikidata (CC0) P159 headquarters location and P625 coordinates, via assets/globe/companies-wd.json",
                                           "places": cp}, ensure_ascii=False, separators=(",", ":")))
    if not CHECK:  # read back everything this build stands for before any old file goes away
        for o in outs:
            got = 0
            for name in sorted(n for n in wanted if re.fullmatch(r"(\d{4}|\d{4}-\d{2})\.json", n)):
                try:
                    with open(os.path.join(o, name), encoding="utf-8") as f:
                        got += len(json.load(f)["rows"])
                except (OSError, ValueError, KeyError):
                    print(f"write check failed: {o}/{name}; no file removed")
                    sys.exit(4)
            if got != total:
                print(f"write check failed: {o} holds {got} articles, this build has {total}; no file removed")
                sys.exit(4)

    def replaced(name):  # the period a stale file covered is now covered by files just written (or has no articles left)
        y = name[:4]
        if len(name) == 9:  # YYYY.json -> its month files
            return y not in per_year or all(m + ".json" in wanted for m in split.get(y, [])) and y in split
        return f"{y}.json" in wanted or name[:7] not in months

    for o in outs:  # files of an older layout or a withdrawn month go away
        for name in sorted(os.listdir(o)) if os.path.isdir(o) else []:
            if re.fullmatch(r"(\d{4}|\d{4}-\d{2})\.json", name) and name not in wanted:
                if not replaced(name):
                    print(f"kept {name}: nothing written replaces it")
                    continue
                if CHECK:
                    changed.append(name + " (stale)")
                else:
                    os.remove(os.path.join(o, name))
                    changed.append(name + " (removed)")
    full = sum(1 for y in years for r in years[y] if r[-1])
    print(f"{len(published) - len(dropped)} unique published articles; {total} on the Globe, {len(per_year)} years, {min(per_year)}-{max(per_year)}; {full} with a full article to open; {len(split)} years stored by month; {renamed} country names matched to the map, {filled_country} countries and {filled_region} regions filled, {len(dropped)} exact duplicates left out")
    names = sorted(set(changed))
    print(("out of date: " if CHECK else "written: ") + (", ".join(names) if len(names) <= 12 else f"{len(names)} files, e.g. {names[0]}, {names[-1]}") if names else ("up to date: " if CHECK else "written: ") + "nothing changed")
    if CHECK and changed:
        sys.exit(1)


if __name__ == "__main__":
    main()
