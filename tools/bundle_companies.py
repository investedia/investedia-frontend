"""Company-registry release bundle: writes assets/companies-intel/ from batches the release ledger marks published.

    python3 tools/bundle_companies.py
Source: data/company-intel/<batch>.json (copied from investedia-backend data/company-intel/release/). Internal fields
(_batch, release lane, private flags) are dropped; each record carries batch + published for the release gate.
"""
import hashlib, json, pathlib, shutil
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT, SRC = ROOT / "assets" / "companies-intel", ROOT / "data" / "company-intel"
ledger = json.load(open(ROOT / "data/releases/ledger.json"))
live = [b["id"] for b in ledger["batches"] if b.get("dataset") == "company-registry" and b.get("status") == "published"]
if OUT.exists(): shutil.rmtree(OUT)
OUT.mkdir(parents=True)
idx = {"schema": "investedia.companies-intel-bundle/v1", "note": "Only batches the release ledger marks published. Not investment advice.", "batches": []}
for bid in live:
    f = SRC / (bid.split("/", 1)[1] + ".json")
    if not f.exists(): continue
    rows = [dict({k: v for k, v in c.items() if k not in ("_batch", "release", "private", "status", "source_file")}, batch=bid, published=True)
            for c in json.load(open(f))["companies"] if not c.get("private") and not c.get("duplicate") and c.get("status") == "publication_ready"]
    # Release 2b: batches over 1 MB are split into parts (files[]); "file" stays the first part for older readers.
    parts, cur, size = [], [], 12
    for r in rows:
        n = len(json.dumps(r, ensure_ascii=False, separators=(",", ":")).encode()) + 1
        if cur and size + n > 990_000: parts.append(cur); cur, size = [], 12
        cur.append(r); size += n
    parts.append(cur)
    names = []
    for i, part in enumerate(parts):
        b = json.dumps({"rows": part}, ensure_ascii=False, separators=(",", ":")).encode()
        stem = bid.split('/', 1)[1] + (f"-{i}" if len(parts) > 1 else "")
        name = f"{stem}-{hashlib.sha256(b).hexdigest()[:10]}.json"
        assert len(b) < 1_000_000, name
        (OUT / name).write_bytes(b); names.append(name)
    idx["batches"].append({"id": bid, "file": names[0], "files": names, "rows": len(rows)})
(OUT / "index.json").write_text(json.dumps(idx, indent=1), encoding="utf-8")
print(json.dumps(idx["batches"]))
