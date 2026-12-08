"""Facilities bundle for the Globe (assets/facilities/), from batches the release ledger marks published.

    python3 tools/bundle_facilities.py
Source: data/facilities/<file>.json (copied from investedia-backend data/facilities/). Lazy layout for WebGL clustering:
  index.json                    sources (licence + attribution), counts, cluster and tile files
  c<z>-<hash>.json              precomputed clusters per zoom level z (grid 8 / 2 / 0.5 degrees): [lat, lon, count, kind]
  t/<row>_<col>-<hash>.json     full points per 15-degree tile, fetched only when the view zooms in there
Every point carries batch + published for the release gate; every source carries its attribution."""
import collections, hashlib, json, os, pathlib, shutil, sys
# Release 2c preview (python3 tools/bundle_facilities.py --preview-2c): GEM power (facilities/gem-power-2c) plus only the WRI plants
# that GEM does not cover replace the full WRI layer; pending_review batches in scope are drawn with published:false.
# Never deploy a --preview-2c build to production; the plain build keeps the published-only gate.
PREVIEW_2C = "--preview-2c" in sys.argv
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT, SRC = ROOT / "assets" / "facilities", ROOT / "data" / "facilities"
FILES = {"facilities/gem-power-2c": "gem-power", "facilities/wri-power-plants": "power-plants", "facilities/inegi-denue-mexico": "denue-mx",
         "facilities/ourairports": "sites-airports", "facilities/usgs-mrds-mines": "sites-mines-mrds"}
ATTR = {"facilities/gem-power-2c": "Global Energy Monitor, Global Integrated Power Tracker, September 2026 (CC BY 4.0); ownership: Global Energy Monitor, Global Energy Ownership Tracker, November 2026 (CC BY 4.0)",
        "facilities/wri-power-plants": "Global Power Plant Database, World Resources Institute (CC BY 4.0)",
        "facilities/inegi-denue-mexico": "DENUE, INEGI (Mexico)", "facilities/ourairports": "OurAirports (public domain)",
        "facilities/usgs-mrds-mines": "Mineral Resources Data System, USGS (public domain)"}
KINDS = ["power", "factory", "airport", "mine", "other"]
ledger = json.load(open(ROOT / "data/releases/ledger.json"))
meta = {b["id"]: b for b in ledger["batches"] if b.get("dataset") == "facilities"}
# Licence-held batches never enter this public repo or site, in any build (owner, 4 Dec 2026).
LICENCE_HELD = {"facilities/inegi-denue-mexico"}
live = [b for b in FILES if meta.get(b, {}).get("status") == "published" and b not in LICENCE_HELD]
# Release 2c (owner approved 8 Dec 2026): once gem-power-2c is published, GEM replaces the WRI plants it covers.
GEM_LIVE = "facilities/gem-power-2c" in live
if GEM_LIVE or PREVIEW_2C:
    gppd_keep = set(json.load(open(SRC / "dedupe-gem-gppd.json"))["gppd_kept"])
if PREVIEW_2C:
    live = [b for b in FILES if meta.get(b, {}).get("status") in ("published", "pending_review") and b not in LICENCE_HELD]
STATUS = {"operational": "o", "under_construction": "c", "announced": "a", "closed": "x", "historical_record": "x", "historical": "x"}
if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir(parents=True)
def put(stem, obj):
    b = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(); assert len(b) < 1_000_000, (stem, len(b))
    name = f"{stem}-{hashlib.sha256(b).hexdigest()[:10]}.json"; (OUT / name).parent.mkdir(parents=True, exist_ok=True); (OUT / name).write_bytes(b); return name
def load_src(stem):
    # raw sources over 40 MB are stored gzipped (8 Dec 2026: keep the repo under GitHub's 50 MB file limit)
    gz = SRC / (stem + ".json.gz")
    if gz.exists():
        import gzip
        return json.load(gzip.open(gz, "rt", encoding="utf-8"))
    return json.load(open(SRC / (stem + ".json")))
pts, src = [], []
for bid in live:
    d = load_src(FILES[bid]); rows = next(v for v in d.values() if isinstance(v, list)); n = 0
    for r in rows:
        la, lo = r.get("la", r.get("lat", r.get("latitude"))), r.get("lo", r.get("lon", r.get("longitude")))
        if la is None or lo is None or r.get("private"): continue
        if (PREVIEW_2C or GEM_LIVE) and bid == "facilities/wri-power-plants" and r["id"] not in gppd_keep: continue
        k = "power" if bid.endswith("power-plants") or bid.endswith("gem-power-2c") else r.get("kind") if r.get("kind") in KINDS else "other"
        info = r.get("fuel") or ", ".join(r.get("commodities") or []) or r.get("activity") or r.get("size") or ""
        cap = r.get("capacity_mw")
        pts.append({"id": r["id"], "n": r.get("name") or "", "k": KINDS.index(k), "la": round(la, 4), "lo": round(lo, 4), "c": r.get("iso2"),
                    "i": (f"{info} · {cap:g} MW" if cap else info)[:80], "s": len(src), "batch": bid,
                    "published": meta[bid].get("status") == "published",
                    "st": STATUS.get(r.get("status_code"), "o"),
                    "fl": (1 if r.get("location_accuracy") not in (None, "exact") else 0) | (2 if any(o.get("role", "owner") == "owner" for o in r.get("owners_verified") or []) else 0),
                    # owners of record only (8 Dec 2026): [id, name, share %]; parents (indirect holders through the GEM ownership chain)
                    # go to their own column so an indirect holding is never shown as direct ownership
                    "ov": [[o["id"], o.get("name") or o["id"], o.get("share")] for o in r.get("owners_verified") or [] if o.get("role", "owner") == "owner"],
                    "pv": [[o["id"], o.get("name") or o["id"], o.get("share")] for o in r.get("owners_verified") or [] if o.get("role") == "parent"],
                    # an operator role is never shown as ownership (8 Dec 2026); ID-linked operators go with the reported operators
                    "op": (r.get("operators_reported") or ([r["operator_name"]] if r.get("operator_name") else []))
                          + [o.get("name") or o["id"] for o in r.get("owners_verified") or [] if o.get("role") == "operator"],
                    "ou": [] if any(o.get("role", "owner") == "owner" for o in r.get("owners_verified") or []) else (r.get("owner_names_unverified") or ([r["owner_name"]] if r.get("owner_name") else [])),
                    "sl": r.get("status_display") or r.get("status"), "u": r.get("source_url"), "mw": cap}); n += 1
    src.append({"id": bid, "attribution": ATTR[bid], "licence": meta[bid].get("licence"), "points": n,
                "published": meta[bid].get("status") == "published", "reported": meta[bid].get("reported")})
idx = {"schema": "investedia.facilities-bundle/v1", "preview_2c": PREVIEW_2C,
       "status_codes": {"o": "operational", "c": "under construction", "a": "announced / planned", "x": "retired, closed or historical"},
       "flags": {"1": "approximate coordinates", "2": "owner of record verified by LEI or Wikidata ID (parents alone do not set it)"},
       "ownership_note": "owners_verified = owners of record [id, name, share %]; parents_verified = parent companies holding through the GEM ownership chain [id, name, effective share %]; shares as reported by GEM", "note": "Only batches the release ledger marks published. Locations as reported by each source.",
       "kinds": KINDS, "sources": src, "points": len(pts), "clusters": {}, "tiles": {}}
if pts:
    for z, g in ((0, 8), (1, 2), (2, .5)):
        cell = collections.defaultdict(lambda: [0, 0, 0, collections.Counter()])
        for p in pts:
            c = cell[(int((p["la"] + 90) // g), int((p["lo"] + 180) // g))]; c[0] += p["la"]; c[1] += p["lo"]; c[2] += 1; c[3][p["k"]] += 1
        idx["clusters"][z] = put(f"c{z}", {"cols": ["lat", "lon", "count", "kind"], "rows": [[round(a / n, 3), round(b / n, 3), n, k.most_common(1)[0][0]] for a, b, n, k in cell.values()]})
    tiles = collections.defaultdict(list)
    for p in pts: tiles[f"{int((p['la'] + 90) // 30)}_{int((p['lo'] + 180) // 30)}"].append(p)
    COLS = ["id", "name", "kind", "lat", "lon", "country", "info", "source", "status", "flags", "owners_verified", "operators_reported",
            "ownership_unconfirmed", "status_reported", "url", "parents_verified"]
    def chunk(t, i, part):
        groups = {}
        for p in part: groups.setdefault((p["batch"], p["published"]), []).append(
            [p["id"], p["n"], p["k"], p["la"], p["lo"], p["c"], p["i"], p["s"], p["st"], p["fl"], p["ov"], p["op"], p["ou"], p["sl"], p["u"], p["pv"]])
        return {"cols": COLS, "groups": [{"batch": b, "published": pub, "rows": g} for (b, pub), g in groups.items()]}
    # Detail tiles per 30-degree tile in tile order (same order as p/), cut at about 900 KB (Globe session, 4 Dec 2026).
    for t, rows in sorted(tiles.items()):
        part, size, i = [], 0, 0
        for p in rows:
            n = len(json.dumps([p["id"], p["n"], p["i"], p["ov"], p["op"], p["ou"], p["sl"], p["u"], p["pv"]], ensure_ascii=False).encode()) + 40
            if part and size + n > 850_000:
                idx["tiles"].setdefault(t, []).append(put(f"t/{t}-{i}", chunk(t, i, part))); part, size, i = [], 0, i + 1
            part.append(p); size += n
        if part: idx["tiles"].setdefault(t, []).append(put(f"t/{t}-{i}", chunk(t, i, part)))
    # Positions only (lat, lon, kind) per 30-degree tile: all the globe needs to draw; names and details stay in t/ for a later click.
    # Compact positions (Globe session, 8 Dec 2026; lossless): points sorted along a Morton (Z-order) curve so neighbours sit together, then per group
    # la/lo = differences between consecutive points in 1/10,000 degree (sources carry at most 4 decimals) and m = kind + 5 * status + 20 * flags.
    # About 40% smaller as served (Brotli) than lat/lon floats. The s/ sidecar below uses the same order.
    def morton(p):
        x, y, z = int(round(p["lo"] * 1e4)) + 1800000, int(round(p["la"] * 1e4)) + 900000, 0
        for b in range(22): z |= ((x >> b) & 1) << (2 * b) | ((y >> b) & 1) << (2 * b + 1)
        return z
    pts.sort(key=morton)
    idx["pos_deg"], ptiles = 30, collections.defaultdict(dict)
    # xy per point: lat, lon, kind, status (o/c/a/x), flags (bit 1 approximate, bit 2 owner verified), as agreed with the Globe session.
    for p in pts: ptiles[f"{int((p['la'] + 90) // 30)}_{int((p['lo'] + 180) // 30)}"].setdefault((p["batch"], p["published"]), []).extend([p["la"], p["lo"], p["k"], p["st"], p["fl"]])
    # Filter sidecar s/<tile> (Globe session, 4 Dec 2026): same groups and point order as p/<tile>; loaded only when a filter is used.
    # cc = index into "countries", ow = 3 verified owner, 2 operator reported, 1 ownership unconfirmed, 0 none; mw = capacity rounded.
    sgroups = collections.defaultdict(dict)
    for p in pts: sgroups[f"{int((p['la'] + 90) // 30)}_{int((p['lo'] + 180) // 30)}"].setdefault((p["batch"], p["published"]), []).append(p)
    ccl = sorted({p["c"] or "??" for p in pts})
    # One combined sidecar instead of one per tile (owner 8 Dec 2026: the first ownership/country/capacity filter fetched 56 files and took 9-22 s on a slow line).
    # co = country index * 4 + ownership class (3 verified owner, 2 operator reported, 1 ownership unconfirmed, 0 none); mw = capacity rounded.
    # Groups keep batch/published (release gate). Split into more files only if one would pass the 1 MB guard (e.g. GEM at ~190k sites).
    sides = {t: [{"batch": b, "published": pub, "co": [ccl.index(p["c"] or "??") * 4 + (3 if p["ov"] else 2 if p["op"] else 1 if p["ou"] else 0) for p in v],
        "mw": [round(p["mw"] or 0) for p in v]} for (b, pub), v in g.items()] for t, g in sorted(sgroups.items())}
    parts, cur, size = [], {}, 0
    for t, v in sides.items():
        n = len(json.dumps(v, separators=(",", ":"))) + len(t) + 4
        if cur and size + n > 985_000: parts.append(cur); cur, size = {}, 0
        cur[t] = v; size += n
    if cur: parts.append(cur)
    idx["side_all"] = [put(f"s/all-{k}", {"countries": ccl, "tiles": part}) for k, part in enumerate(parts)]
    STC = {"o": 0, "c": 1, "a": 2, "x": 3}
    def dgroup(b, pub, v):
        la, lo, m, pla, plo = [], [], [], 0, 0
        for q in range(0, len(v), 5):
            y, x = int(round(v[q] * 1e4)), int(round(v[q + 1] * 1e4)); assert abs(y / 1e4 - v[q]) < 1e-9 and abs(x / 1e4 - v[q + 1]) < 1e-9, "more than 4 decimals"
            la.append(y - pla); lo.append(x - plo); pla, plo = y, x; m.append(v[q + 2] + 5 * STC[v[q + 3]] + 20 * v[q + 4])
        return {"batch": b, "published": pub, "la": la, "lo": lo, "m": m}
    idx["pos_enc"] = "d4"
    idx["pos"] = {t: put(f"p/{t}", {"enc": "d4", "groups": [dgroup(b, pub, v) for (b, pub), v in g.items()]}) for t, g in sorted(ptiles.items())}
(OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({"points": len(pts), "sources": [s["id"] for s in src], "files": sum(1 for _ in OUT.rglob("*.json"))}))
