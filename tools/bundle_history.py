"""Build the public historical bundle (assets/history/) from data/historical-articles/, using ONLY batches that
data/releases/ledger.json marks "published" (Release 2 data contract). Every shipped row carries id, batch
(ledger id "historical/<batch>"), published: true, attribution and no_paywall where set.

Output (content-hashed shards, each <= 1 MB; whole bundle <= 600 files):
  index.json                         list of published batches, shard files per kind
  articles/<year>-<n>-<hash>.json    full articles (body, context, chart, related, credits) by year
  search/<year>-<n>-<hash>.json      Universal Search rows (same row shape as integration/search.json)
  explorer/<year>-<hash>.json        Explorer rows
  seo/<year>-<n>-<hash>.json         SEO rows (published only); sitemap = every row canonical

usage: python3 tools/bundle_history.py [--ledger data/releases/ledger.json] [--out assets/history] [--src data/historical-articles]
With no published batch, the bundle holds only an empty index.json."""
import json, hashlib, pathlib, sys, collections, shutil
args = dict(zip(sys.argv[1::2], sys.argv[2::2]))
ROOT = pathlib.Path(__file__).resolve().parents[1]
LEDGER = ROOT / args.get("--ledger", "data/releases/ledger.json"); OUT = ROOT / args.get("--out", "assets/history"); SRC = ROOT / args.get("--src", "data/historical-articles")
MAX = 1_000_000; BUDGET = 600
ledger = json.load(open(LEDGER)) if LEDGER.exists() else {"batches": []}
live = {b["id"] for b in ledger["batches"] if b.get("status") == "published" and b.get("dataset") == "historical-articles"}
if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir(parents=True)
files, idx = [], {"schema": "investedia.history-bundle/v1", "batches": [], "articles": [], "search": [], "explorer": [], "seo": [],
                  "note": "Only batches the release ledger marks published. Not investment advice."}
def write(rel_stem, obj):
    b = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()
    h = hashlib.sha256(b).hexdigest()[:10]; name = f"{rel_stem}-{h}.json"; p = OUT / name
    p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(b); files.append(name); return name, len(b)
def shard(kind, key, rows):
    out, cur, size = [], [], 2
    for r in rows:
        s = len(json.dumps(r, ensure_ascii=False, separators=(",", ":")).encode()) + 1
        if cur and size + s > MAX - 200: out.append(cur); cur, size = [], 2
        cur.append(r); size += s
    if cur: out.append(cur)
    for n, part in enumerate(out):
        name, sz = write(f"{kind}/{key}-{n}", {"rows": part})
        assert sz <= MAX, (name, sz)
        idx[kind].append({"file": name, "key": key, "rows": len(part)})
        if kind == "articles":
            for a in part: SHARD_OF[a["id"]] = len(idx["articles"]) - 1
by_year, counts = collections.defaultdict(list), {}
SHARD_OF = {}
for env_p in sorted(SRC.glob("batch-*/articles.json")):
    bid = f"historical/{env_p.parent.name}"
    if bid not in live: continue
    env = json.load(open(env_p)); n = 0
    for a in env["articles"]:
        if a.get("editorial_status") == "editorial-hold": continue
        a = dict(a, batch=bid, published=True, editorial_status="published")
        by_year[a["date"][:4]].append(a); n += 1
    counts[bid] = n
search = json.load(open(SRC / "integration/search.json"))["rows"] if live else []
seo = json.load(open(SRC / "integration/seo.json")) if live else {"rows": []}
sy, ey = collections.defaultdict(list), collections.defaultdict(list)
ART = {a["id"]: a for y in by_year for a in by_year[y]}  # only published articles are indexed; dates follow the article
for y in by_year:  # drop links to articles that are not in this bundle
    by_year[y] = [dict(a, related=[x for x in a.get("related") or [] if x.get("id") in ART]) for a in by_year[y]]
for r in search:
    bid = f"historical/{r['batch']}"
    if bid in live and r.get("id") in ART:
        d = ART[r["id"]]["date"]; sy[d[:4]].append(dict(r, date=d, batch=bid, published=True, editorial_status="published"))
for y in sorted(by_year):
    shard("articles", y, by_year[y]); shard("search", y, sy[y])
    ey[y] = [{"id": a["id"], "batch": a["batch"], "published": True, "date": a["date"], "headline": a["headline"], "category": a["category"], "event_type": a["event_type"],
              "countries": a.get("countries", []), "location": a.get("location"), "related": [x.get("id") for x in a.get("related") or []][:8],
              "has_chart": bool(a.get("chart")), "attribution": a.get("attribution"), "no_paywall": (a.get("rights") or {}).get("no_paywall", False)} for a in by_year[y]]
    shard("explorer", y, ey[y])
ids = {a["id"] for y in by_year for a in by_year[y]}
if live:
    rows = [dict(r, published=True) for r in seo.get("rows", []) if r.get("id") in ids]
    idx["seo"] = []; byy = collections.defaultdict(list)
    for r in rows: byy[str(r.get("date", ""))[:4] or "x"].append(r)
    for y in sorted(byy): shard("seo", y, byy[y])
# find: one compact row per article for the /history page (timeline, globe, search, company histories); shard = article shard index
fr = []
for y in sorted(by_year):
    for a in by_year[y]:
        L = a.get("location") or {}
        fr.append([a["id"], a["date"], a["headline"], L.get("lat"), L.get("lon"), a["category"], L.get("country"), (a.get("countries") or [None])[0],
                   [[c["entity_id"], c.get("name") or c["entity_id"]] for c in a.get("companies") or [] if c.get("entity_id")][:4], SHARD_OF[a["id"]]])
if fr:
    out, cur, size = [], [], 2
    for r in fr:
        s_ = len(json.dumps(r, ensure_ascii=False, separators=(",", ":")).encode()) + 1
        if cur and size + s_ > MAX - 200: out.append(cur); cur, size = [], 2
        cur.append(r); size += s_
    if cur: out.append(cur)
    idx["find"] = []
    for n, part in enumerate(out):
        name, sz = write(f"find/all-{n}", {"cols": ["id", "date", "headline", "lat", "lon", "category", "country", "cc", "companies", "shard"], "rows": part})
        assert sz <= MAX, (name, sz); idx["find"].append({"file": name, "rows": len(part)})
idx["batches"] = [{"id": k, "articles": v} for k, v in sorted(counts.items())]
(OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1)); files.append("index.json")
assert len(files) <= BUDGET, f"{len(files)} files exceeds the {BUDGET}-file budget"
print(json.dumps({"published_batches": len(live), "articles": sum(counts.values()), "files": len(files), "out": str(OUT)}))
