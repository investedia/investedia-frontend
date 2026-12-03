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
    rows = [dict({k: v for k, v in c.items() if k not in ("_batch", "release", "private", "status")}, batch=bid, published=True)
            for c in json.load(open(f))["companies"] if not c.get("private") and not c.get("duplicate") and c.get("status") == "publication_ready"]
    b = json.dumps({"rows": rows}, ensure_ascii=False, separators=(",", ":")).encode()
    name = f"{bid.split('/', 1)[1]}-{hashlib.sha256(b).hexdigest()[:10]}.json"
    assert len(b) < 1_000_000, name
    (OUT / name).write_bytes(b); idx["batches"].append({"id": bid, "file": name, "rows": len(rows)})
(OUT / "index.json").write_text(json.dumps(idx, indent=1), encoding="utf-8")
print(json.dumps(idx["batches"]))
