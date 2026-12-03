"""Company-registry release bundle: writes assets/companies-intel/ from batches the release ledger marks published.

    python3 tools/bundle_companies.py
Source: data/company-intel/<batch>.json (copied from investedia-backend data/company-intel/release/). Internal fields
(_batch, release lane, private flags) are dropped; each record carries batch + published for the release gate.
"""
import collections, hashlib, json, pathlib, shutil
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT, SRC = ROOT / "assets" / "companies-intel", ROOT / "data" / "company-intel"
ledger = json.load(open(ROOT / "data/releases/ledger.json"))
live = [b["id"] for b in ledger["batches"] if b.get("dataset") == "company-registry" and b.get("status") == "published"]
if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir(parents=True)
idx = {"schema": "investedia.companies-intel-bundle/v1", "note": "Only batches the release ledger marks published. Not investment advice.", "batches": []}
ALL = []
for bid in live:
    f = SRC / (bid.split("/", 1)[1] + ".json")
    if not f.exists(): continue
    rows = [dict({k: v for k, v in c.items() if k not in ("_batch", "release", "private", "status", "source_file")}, batch=bid, published=True)
            for c in json.load(open(f))["companies"] if not c.get("private") and not c.get("duplicate") and c.get("status") == "publication_ready"]
    idx["batches"].append({"id": bid, "rows": len(rows)}); ALL.extend(rows)
# Release 2b: one lazy-loadable layout for every published batch: 128 buckets by sha1(id) first byte >> 1 (about 250 KB each), so a
# page fetches index.json plus one bucket for one company. Search rows (id, name, country, industry) in names-<n>.json.
B = collections.defaultdict(dict)
for r in ALL: B["%02x" % (int(hashlib.sha1(r["id"].encode()).hexdigest()[:2], 16) >> 1)][r["id"]] = r
def put(stem, obj):
    b = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode(); assert len(b) < 1_000_000, stem
    name = f"{stem}-{hashlib.sha256(b).hexdigest()[:10]}.json"; (OUT / name).parent.mkdir(parents=True, exist_ok=True); (OUT / name).write_bytes(b); return name
idx["buckets"] = {k: put(f"b/{k}", B[k]) for k in sorted(B)}
ind = lambda v: v if isinstance(v, str) else ", ".join(x for x in v if isinstance(x, str))[:80] if isinstance(v, list) else (v or {}).get("name") if isinstance(v, dict) else None
# Directory index (Release 2b, for the directory redesign and search): one row per company, lazily loaded in shards.
# Timeline counts and page slugs come from the published history bundle (assets/history companies buckets + pages).
TL, SLUG = {}, {}
try:
    hi = json.load(open(ROOT / "assets/history/index.json")).get("companies") or {}
    for f in (hi.get("buckets") or {}).values():
        for e, t in json.load(open(ROOT / "assets/history" / f)).items(): TL[e] = len(t.get("events") or [])
    if hi.get("pages"): SLUG = {v: k for k, v in json.load(open(ROOT / "assets/history" / hi["pages"])).items()}
except Exception: pass
def drow(r):
    hq = r.get("hq") or {}; L = r.get("listings") or []; l0 = L[0] if L and isinstance(L[0], dict) else {}
    return [r["id"], SLUG.get(r["id"]), r.get("name") or r.get("legal_name"), r.get("iso2"), r.get("country"), r.get("sector") if isinstance(r.get("sector"), str) else ind(r.get("sector")),
            ind(r.get("industry")), [hq.get("lat"), hq.get("lon"), hq.get("city")] if hq.get("lat") is not None else None, l0.get("ticker") or l0.get("s"), TL.get(r["id"], 0)]
rows_d = [drow(r) for r in ALL]
idx["directory"] = {"cols": ["id", "slug", "name", "cc", "country", "sector", "industry", "hq", "symbol", "timeline"],
                    "files": [put(f"directory-{i // 5000}", {"rows": rows_d[i:i + 5000]}) for i in range(0, len(rows_d), 5000)]}
idx["companies"] = len(ALL)
(OUT / "index.json").write_text(json.dumps(idx, indent=1), encoding="utf-8")
print(json.dumps(idx["batches"]))
