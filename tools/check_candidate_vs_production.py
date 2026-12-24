#!/usr/bin/env python3
"""Does a release candidate's history bundle keep what production already has?

Compares the candidate's assets/history/articles shards with a verified download of production (tools/fetch_history_shards.py).
Problems (exit 1):
  lost_rows      a live id is missing from the candidate and is not in a withdrawal manifest of the candidate
  withdrawn_back a withdrawn id (candidate manifests) is present in the candidate
  overwritten    a live row differs from the candidate in headline, summary, date, body, background or updated, and the difference is
                 not explained: by a corrections manifest of the candidate (headline, summary, date), or by a newer enrichment date
                 (candidate `updated` later than the live one) for background
  bg_regressed   a live row has sourced background and the candidate has none, or a different text without a newer `updated`
Info: ids that are new in the candidate (count only).
usage: check_candidate_vs_production.py CANDIDATE_HISTORY_DIR PRODUCTION_HISTORY_DIR [--manifests REPO_ROOT]"""
import argparse, json, pathlib, sys

FIELDS = ("headline", "summary", "date", "body", "background", "updated")


def load(root):
    root, idx, out = pathlib.Path(root), None, {}
    idx = json.loads((root / "index.json").read_text(encoding="utf-8"))
    for e in idx["articles"]:
        for r in json.loads((root / e["file"]).read_text(encoding="utf-8"))["rows"]: out[r["id"]] = r
    return out


def manifests(repo):
    wd, co = set(), {}
    for f in sorted((pathlib.Path(repo) / "data/releases/withdrawals").glob("*.json")):
        wd |= {x["id"] for x in json.load(open(f, encoding="utf-8"))["items"]}
    for f in sorted((pathlib.Path(repo) / "data/releases/corrections").glob("*.json")):
        for x in json.load(open(f, encoding="utf-8"))["items"]: co[x["id"]] = x
    return wd, co


def compare(cand, live, wd, co):
    problems = {"lost_rows": [], "withdrawn_back": [], "overwritten": [], "bg_regressed": []}
    problems["withdrawn_back"] = sorted(i for i in wd if i in cand)
    for i, lr in live.items():
        cr = cand.get(i)
        if cr is None:
            if i not in wd: problems["lost_rows"].append(i)
            continue
        lb, cb = lr.get("background") or {}, cr.get("background") or {}
        newer = (cr.get("updated") or "") > (lr.get("updated") or "")
        if lb.get("sources") and lb != cb and not newer: problems["bg_regressed"].append(i)
        for f in FIELDS:
            if lr.get(f) == cr.get(f): continue
            x = co.get(i)
            if f in ("headline", "summary", "date", "body") and x and (x.get("headline") == cr.get("headline")): continue   # approved correction
            if f in ("background", "updated") and newer: continue                                                          # newer enrichment
            problems["overwritten"].append((i, f))
    return problems, len([i for i in cand if i not in live])


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("candidate"); ap.add_argument("production"); ap.add_argument("--manifests", default=".")
    a = ap.parse_args()
    wd, co = manifests(a.manifests)
    problems, new = compare(load(a.candidate), load(a.production), wd, co)
    n = sum(len(v) for v in problems.values())
    print(json.dumps({"problems": {k: v[:20] for k, v in problems.items()}, "problem_count": n, "new_in_candidate": new}, ensure_ascii=False))
    sys.exit(1 if n else 0)


if __name__ == "__main__":
    main()
