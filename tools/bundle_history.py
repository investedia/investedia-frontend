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
_holds_p = ROOT / "data/releases/licence-holds.json"
_holds = json.load(open(_holds_p)) if _holds_p.exists() else {}
HELD_DRAFTS, HELD_SERIES = set(_holds.get("held_draft_ids", {})), set(_holds.get("held_series", []))
# Temporary editorial suppression (owner, 9 Dec 2026): verified generic boilerplate `background` sentences are left out of the
# PUBLIC bundle. The raw records are not touched; delete the entry and rebuild to restore. See data/releases/boilerplate-suppress.json.
_bp_p = ROOT / "data/releases/boilerplate-suppress.json"
BOILERPLATE = {e["text"]: e for e in json.load(open(_bp_p)).get("suppress", [])} if _bp_p.exists() else {}
SUPPRESSED = collections.Counter()
_fy_p = ROOT / "data/releases/corp-fy-revenue.json"
FY_REV = json.load(open(_fy_p))["revenue"] if _fy_p.exists() else {}
def fix_company_chart(a):
    """Annual revenue charts must use fiscal-year (10-K) figures only; quarterly drafts used to overwrite years."""
    c = a.get("chart")
    if not c or c.get("kind") != "company-results": return a
    cos = a.get("companies") or []
    rev = FY_REV.get(((cos[0] if cos else {}) or {}).get("page") or "") or {}
    pts = [[y, rev[y]] for y, _ in c.get("points") or [] if y in rev]
    if len(pts) < 2 or len(pts) != len(c.get("points") or []): return dict(a, chart=None)
    return dict(a, chart=dict(c, points=pts, title="Annual revenue (fiscal year, as reported)", source="US SEC EDGAR, XBRL company facts, annual reports (public domain)"))

# Public background shape (Editorial & Data Standards I1): text, kind, note and a slim source list. Evidence fields
# (data_urls, retrieved_at, locator, quote, review_ref, claims) stay in the raw record and are never published.
SLIM_SOURCE_KEYS = ("url", "publisher", "title", "published", "licence", "evidence_id")
def slim_background(bg):
    out = {k: bg[k] for k in ("text", "kind", "note") if k in bg}
    if isinstance(bg.get("sources"), list):
        out["sources"] = [{k: x[k] for k in SLIM_SOURCE_KEYS if k in x and x[k] is not None} for x in bg["sources"] if isinstance(x, dict)]
    return out
_ENR = SRC.parent / "releases/history-enrichment-ledger.json"
ENRICHED = json.load(open(_ENR, encoding="utf-8")) if _ENR.exists() else {}
by_year, counts = collections.defaultdict(list), {}
SHARD_OF = {}
for env_p in sorted(SRC.glob("batch-*/articles.json")):
    bid = f"historical/{env_p.parent.name}"
    if bid not in live: continue
    env = json.load(open(env_p)); n = 0
    for a in env["articles"]:
        if a.get("editorial_status") == "editorial-hold": continue
        if a.get("draft_id") in HELD_DRAFTS: continue  # licence hold (data/releases/licence-holds.json)
        a = dict(a, batch=bid, published=True, editorial_status="published")
        if a.get("macro_charts"): a["macro_charts"] = [c for c in a["macro_charts"] if c.get("indicator") not in HELD_SERIES]
        a = fix_company_chart(a)
        _bg = (a.get("background") or {}).get("text")
        if _bg in BOILERPLATE:
            a = dict(a, background=None); SUPPRESSED[_bg] += 1
        elif isinstance(a.get("background"), dict):
            a = dict(a, background=slim_background(a["background"]))
            # `updated` = the date sourced background was added (data/releases/history-enrichment-ledger.json); only rows whose
            # background has sources carry it, so a sitemap lastmod can move when the page text really changed.
            if a["background"].get("sources") and a["id"] in ENRICHED: a["updated"] = ENRICHED[a["id"]]
        by_year[a["date"][:4]].append(a); n += 1
    counts[bid] = n
_bundled = {a["id"] for y in by_year for a in by_year[y]}
for y in by_year:  # drop related links to articles that are not in this bundle (held or dropped ones)
    by_year[y] = [dict(a, related=[x for x in a.get("related") or [] if x.get("id") in _bundled]) for a in by_year[y]]
search = json.load(open(SRC / "integration/search.json"))["rows"] if live else []
seo = json.load(open(SRC / "integration/seo.json")) if live else {"rows": []}
sy, ey = collections.defaultdict(list), collections.defaultdict(list)
# Release 2 (3 Dec): search rows are built from the bundled articles themselves (so removed or re-dated articles
# and batches missing from integration/search.json stay consistent); company links come from integration rows.
integ = {r["id"]: r for r in search}
for y in by_year:
    for a in by_year[y]:
        b = integ.get(a["id"], {}); L = a.get("location") or {}
        cos = [c for c in a.get("companies") or [] if c.get("entity_id")]
        sy[y].append({"id": a["id"], "type": "historical-article", "title": a["headline"], "summary": a.get("summary") or (a.get("body") or [""])[0],
            "date": a["date"], "url": f"/history?id={a['id']}", "explorer": f"research#event/{a['id']}", "category": a["category"],
            "event_type": a["event_type"], "countries": a.get("countries", []), "place": L.get("place"),
            "company_ids": b.get("company_ids", [c["entity_id"] for c in cos]), "company_names": b.get("company_names", [c.get("name") for c in cos if c.get("name")]),
            "group_ids": b.get("group_ids", []), "attribution": a.get("attribution"), "no_paywall": (a.get("rights") or {}).get("no_paywall", False),
            "batch": a["batch"], "published": True, "editorial_status": "published",
            **({"disclosure": a["disclosure"]} if a.get("ai_written") and a.get("disclosure") else {})})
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
# Release 2 (3 Dec): public company timelines for company pages, from bundled (published) articles only.
# companies/t<hex>-<hash>.json: {entity_id: {"name", "events": [[date, id, title, event_type], ...]}}, 16 buckets by sha1(id);
# companies/pages-<hash>.json: company page slug -> entity_id (integration/company-pages.json, slugs with >=1 bundled event).
if live:
    tl = collections.defaultdict(lambda: {"name": None, "events": []})
    for y in by_year:
        for a in by_year[y]:
            for c in a.get("companies") or []:
                e = c.get("entity_id")
                if not e: continue
                t = tl[e]; t["name"] = t["name"] or c.get("name"); t["events"].append([a["date"], a["id"], a["headline"], a["event_type"]])
    buckets = collections.defaultdict(dict)
    for e, t in tl.items():
        t["events"].sort(); buckets[hashlib.sha1(e.encode()).hexdigest()[0]][e] = t
    idx["companies"] = {"buckets": {}, "pages": None}
    for k in sorted(buckets):
        name, sz = write(f"companies/t{k}", buckets[k]); assert sz <= MAX, (name, sz); idx["companies"]["buckets"][k] = name
    cp = (json.load(open(SRC / "integration/company-pages.json")).get("pages", {}) if (SRC / "integration/company-pages.json").exists() else {})
    pages = {slug: v["id"] for slug, v in cp.items() if v.get("id") in tl}
    idx["companies"]["pages"] = write("companies/pages", pages)[0]
    # Identity only (slug -> company id, no article content), for every resolved company page whether or not it has a
    # published event, so that withdrawing or holding an article never changes which registry row is the same company
    # as a directory profile (D25, 21 Dec: Komercni banka was counted twice once its only article was withdrawn).
    idx["companies"]["identities"] = write("companies/identities", {slug: v["id"] for slug, v in sorted(cp.items()) if v.get("id")})[0]
    idx["companies"]["entities"] = len(tl); idx["companies"]["slugs"] = len(pages)
# Release 2b: News article library rows (articles.html / news.html), same compact shape as library-index/all-*.json
# {id, h, c, t, s, n, g, la, lo} plus hist: 1. Original publication dates; never merged into the live feed.
# Region (g) follows the news library's own country -> region assignment (library-index), else none.
if live:
    REGN = collections.defaultdict(collections.Counter)
    for f in sorted((ROOT / "assets/globe/library-index").glob("all-*.json")):
        try:
            for r in json.load(open(f)):
                if r.get("n") and r.get("g"): REGN[r["n"]][r["g"]] += 1
        except Exception: pass
    reg = {k: v.most_common(1)[0][0] for k, v in REGN.items()}
    lib = []
    for y in sorted(by_year, reverse=True):
        for a in sorted(by_year[y], key=lambda a: a["date"], reverse=True):
            L = a.get("location") or {}; cn = L.get("country")
            lib.append({"id": a["id"], "h": a["headline"], "c": a["category"], "t": a["date"] + "T12:00:00Z", "s": a.get("attribution") or "",
                        "n": cn, "g": reg.get(cn), "la": L.get("lat"), "lo": L.get("lon"), "p": L.get("place"), "hist": 1})
    # 1,000-row shards in date order (newest first) so a page needs one or two small files; plus per-date counts
    # (days: [[date, rows], ...], newest first) so the All collection can place historical rows among news pages exactly.
    idx["library"] = []
    for i in range(0, len(lib), 1000):
        name, sz = write(f"library/all-{i // 1000}", lib[i:i + 1000]); assert sz <= MAX, (name, sz); idx["library"].append({"file": name, "rows": len(lib[i:i + 1000])})
    dc = collections.Counter(r["t"][:10] for r in lib)
    idx["library_days"] = write("library/days", sorted(dc.items(), reverse=True))[0]
    cats = collections.Counter(r["c"] for r in lib); regs = collections.Counter(r["g"] for r in lib if r["g"])
    idx["library_meta"] = {"total": len(lib), "categories": dict(cats), "regions": dict(regs), "first": lib[-1]["t"] if lib else None,
                          "last": lib[0]["t"] if lib else None}  # newest date: the All collection skips historical files for newer pages
idx["batches"] = [{"id": k, "articles": v} for k, v in sorted(counts.items())]
(OUT / "index.json").write_text(json.dumps(idx, ensure_ascii=False, indent=1)); files.append("index.json")
assert len(files) <= BUDGET, f"{len(files)} files exceeds the {BUDGET}-file budget"
print(json.dumps({"published_batches": len(live), "articles": sum(counts.values()), "files": len(files), "out": str(OUT),
                  "background_suppressed": sum(SUPPRESSED.values())}))
