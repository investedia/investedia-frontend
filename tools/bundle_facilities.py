"""Facilities bundle for the Globe (assets/facilities/), from batches the release ledger marks published.

    python3 tools/bundle_facilities.py
Source: data/facilities/<file>.json (copied from investedia-backend data/facilities/). Lazy layout for WebGL clustering:
  index.json                    sources (licence + attribution), counts, cluster and tile files
  c<z>-<hash>.json              precomputed clusters per zoom level z (grid 8 / 2 / 0.5 degrees): [lat, lon, count, kind]
  t/<row>_<col>-<hash>.json     full points per 15-degree tile, fetched only when the view zooms in there
Every point carries batch + published for the release gate; every source carries its attribution."""
import collections, hashlib, json, pathlib, shutil
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT, SRC = ROOT / "assets" / "facilities", ROOT / "data" / "facilities"
FILES = {"facilities/wri-power-plants": "power-plants", "facilities/inegi-denue-mexico": "denue-mx",
         "facilities/ourairports": "sites-airports", "facilities/usgs-mrds-mines": "sites-mines-mrds"}
ATTR = {"facilities/wri-power-plants": "Global Power Plant Database, World Resources Institute (CC BY 4.0)",
        "facilities/inegi-denue-mexico": "DENUE, INEGI (Mexico)", "facilities/ourairports": "OurAirports (public domain)",
        "facilities/usgs-mrds-mines": "Mineral Resources Data System, USGS (public domain)"}
KINDS = ["power", "factory", "airport", "mine", "other"]
ledger = json.load(open(ROOT / "data/releases/ledger.json"))
meta = {b["id"]: b for b in ledger["batches"] if b.get("dataset") == "facilities"}
live = [b for b in FILES if meta.get(b, {}).get("status") == "published"]
if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir(parents=True)
def put(stem, obj):
    b = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(); assert len(b) < 1_000_000, (stem, len(b))
    name = f"{stem}-{hashlib.sha256(b).hexdigest()[:10]}.json"; (OUT / name).parent.mkdir(parents=True, exist_ok=True); (OUT / name).write_bytes(b); return name
pts, src = [], []
for bid in live:
    d = json.load(open(SRC / (FILES[bid] + ".json"))); rows = next(v for v in d.values() if isinstance(v, list)); n = 0
    for r in rows:
        la, lo = r.get("la", r.get("lat", r.get("latitude"))), r.get("lo", r.get("lon", r.get("longitude")))
        if la is None or lo is None or r.get("private"): continue
        k = "power" if bid.endswith("power-plants") else r.get("kind") if r.get("kind") in KINDS else "other"
        info = r.get("fuel") or ", ".join(r.get("commodities") or []) or r.get("activity") or r.get("size") or ""
        cap = r.get("capacity_mw")
        pts.append({"id": r["id"], "n": r.get("name") or "", "k": KINDS.index(k), "la": round(la, 4), "lo": round(lo, 4), "c": r.get("iso2"),
                    "i": (f"{info} · {cap:g} MW" if cap else info)[:80], "s": len(src), "batch": bid, "published": True}); n += 1
    src.append({"id": bid, "attribution": ATTR[bid], "licence": meta[bid].get("licence"), "points": n})
idx = {"schema": "investedia.facilities-bundle/v1", "note": "Only batches the release ledger marks published. Locations as reported by each source.",
       "kinds": KINDS, "sources": src, "points": len(pts), "clusters": {}, "tiles": {}}
if pts:
    for z, g in ((0, 8), (1, 2), (2, .5)):
        cell = collections.defaultdict(lambda: [0, 0, 0, collections.Counter()])
        for p in pts:
            c = cell[(int((p["la"] + 90) // g), int((p["lo"] + 180) // g))]; c[0] += p["la"]; c[1] += p["lo"]; c[2] += 1; c[3][p["k"]] += 1
        idx["clusters"][z] = put(f"c{z}", {"cols": ["lat", "lon", "count", "kind"], "rows": [[round(a / n, 3), round(b / n, 3), n, k.most_common(1)[0][0]] for a, b, n, k in cell.values()]})
    tiles = collections.defaultdict(list)
    for p in pts: tiles[f"{int((p['la'] + 90) // 15)}_{int((p['lo'] + 180) // 15)}"].append(p)
    for t, rows in sorted(tiles.items()):
        # Compact tiles (Globe session, 3 Dec 2026): one header per batch, then plain arrays [id, name, kind, lat, lon, country, info, source],
        # about 2.5x smaller than one object per point; the release gate still sees every batch id and published flag.
        # Positions only (lat, lon, kind), all the globe needs to draw; names and details stay in t/ for a later click.
        for i in range(0, len(rows), 5000):
            part, groups = rows[i:i + 5000], {}
            for p in part: groups.setdefault(p["batch"], []).append([p["id"], p["n"], p["k"], p["la"], p["lo"], p["c"], p["i"], p["s"]])
            idx["tiles"].setdefault(t, []).append(put(f"t/{t}-{i // 5000}", {"cols": ["id", "name", "kind", "lat", "lon", "country", "info", "source"],
                "groups": [{"batch": b, "published": True, "rows": g} for b, g in groups.items()]}))
    # Positions only (lat, lon, kind) per 30-degree tile: all the globe needs to draw; names and details stay in t/ for a later click.
    idx["pos_deg"], ptiles = 30, collections.defaultdict(dict)
    for p in pts: ptiles[f"{int((p['la'] + 90) // 30)}_{int((p['lo'] + 180) // 30)}"].setdefault(p["batch"], []).extend([p["la"], p["lo"], p["k"]])
    idx["pos"] = {t: put(f"p/{t}", {"cols": ["lat", "lon", "kind"], "groups": [{"batch": b, "published": True, "xy": v} for b, v in g.items()]}) for t, g in sorted(ptiles.items())}
(OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({"points": len(pts), "sources": [s["id"] for s in src], "files": sum(1 for _ in OUT.rglob("*.json"))}))
