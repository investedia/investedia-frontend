"""Split assets/globe/companies-wd.json into a slim globe index + per-country detail files (lazy loading).

Index keeps what the globe and list need (id, name, country, city, coordinates, sector, listed, logo file);
descriptions, websites and the AI flag move to assets/globe/companies-wd-detail/<cc>.json, fetched when a company is opened.

Usage: python3 tools/companies/split_wd.py [IN_JSON] [OUT_DIR]
"""
import json
import sys
from collections import defaultdict
from pathlib import Path

src = Path(sys.argv[1] if len(sys.argv) > 1 else "assets/globe/companies-wd.json")
out = Path(sys.argv[2] if len(sys.argv) > 2 else "assets/globe")
d = json.load(open(src))
DETAIL = ("d", "da", "w")
index, det = [], defaultdict(dict)
LK = {"c": [], "cc": [], "r": [], "s": []}
def lk(key, v):
    t = LK[key]
    if v not in t:
        t.append(v)
    return t.index(v)
for c in d["companies"]:
    # compact row: [qid, name, country#, cc#, region#, city, lat, lon, sector#, industry, listed, logo]
    index.append([c["q"], c.get("n"), lk("c", c.get("c")), lk("cc", c.get("cc")), lk("r", c.get("r")), c.get("city"),
                  None if c.get("la") is None else round(c["la"], 3), None if c.get("lo") is None else round(c["lo"], 3),
                  lk("s", c.get("s")), c.get("i"), c.get("l", 0), c.get("lg")])
    x = {k: c[k] for k in DETAIL if c.get(k)}
    if x:
        det[(c.get("cc") or "xx").lower()][c["q"]] = x
meta = {k: v for k, v in d.items() if k != "companies"}
json.dump({**meta, "format": "rows", "lazy_details": "companies-wd-detail/<cc>.json", "lookups": LK,
           "fields": ["q", "n", "c", "cc", "r", "city", "la", "lo", "s", "i", "l", "lg"], "rows": index}, open(out / "companies-wd-index.json", "w"),
          ensure_ascii=False, separators=(",", ":"))
(out / "companies-wd-detail").mkdir(exist_ok=True)
for cc, v in det.items():
    json.dump(v, open(out / "companies-wd-detail" / f"{cc}.json", "w"), ensure_ascii=False, separators=(",", ":"))
print("index", len(index), (out / "companies-wd-index.json").stat().st_size, "bytes;", len(det), "detail files")
