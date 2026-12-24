#!/usr/bin/env python3
"""Does a release candidate's history bundle keep what production already has?

Compares the candidate's assets/history/articles shards with a verified download of production (tools/fetch_history_shards.py).
EVERY field of a live row is compared. Problems (exit 1):
  production_empty  the production set has no rows (a wrong or failed download must never pass)
  lost_rows         a live id is missing from the candidate and is not in a withdrawal manifest of the candidate
  withdrawn_back    a withdrawn id (candidate manifests) is present in the candidate
  overwritten       any field of a live row differs and the difference is not explained by:
                      - a corrections manifest of the candidate, and only when the candidate value EQUALS the manifest value
                        (derived: review_flags, and `related` entries that only carry a corrected headline or drop a withdrawn id);
                      - a newer enrichment date (candidate `updated` later than the live one) for background and updated,
                        and then only if sourced background text remains (or the id is a listed retraction)
  bg_regressed      a live row has sourced background and the candidate has none or an unsourced one (unless the id is an
                    explicitly listed retraction), or a different text without a newer `updated`
Info: ids that are new in the candidate (count only).
usage: check_candidate_vs_production.py CANDIDATE_HISTORY_DIR PRODUCTION_HISTORY_DIR [--manifests REPO_ROOT] [--retract ID ...]"""
import argparse, json, pathlib, sys

DERIVED = ("review_flags",)   # rewritten by tools/correct_articles.py for a corrected id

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


def sourced(bg):
    return bool(bg and isinstance(bg, dict) and (bg.get("text") or "").strip() and bg.get("sources"))


def renamed_related(rel, co, wd=frozenset()):
    """live `related` entries of a corrected article show its new headline (tools/correct_articles.py copies it)."""
    out = []
    for e in rel or []:
        if isinstance(e, dict) and e.get("id") in wd: continue                                          # a withdrawn article leaves the list
        x = co.get(e.get("id")) if isinstance(e, dict) else None
        out.append(dict(e, headline=x["headline"]) if x and e.get("headline") == x.get("before_headline") else e)
    return out


def compare(cand, live, wd, co, retract=frozenset()):
    problems = {"production_empty": [], "lost_rows": [], "withdrawn_back": [], "overwritten": [], "bg_regressed": []}
    if not live: problems["production_empty"].append("no production rows")
    problems["withdrawn_back"] = sorted(i for i in wd if i in cand)
    for i, lr in live.items():
        cr = cand.get(i)
        if cr is None:
            if i not in wd: problems["lost_rows"].append(i)
            continue
        lb, cb = lr.get("background") or {}, cr.get("background") or {}
        newer = (cr.get("updated") or "") > (lr.get("updated") or "")
        gone = i in retract
        if sourced(lb) and lb != cb and not gone and (not newer or not sourced(cb)): problems["bg_regressed"].append(i)
        x = co.get(i) or {}
        for f in sorted(set(lr) | set(cr)):
            if lr.get(f) == cr.get(f): continue
            if f in x and f not in ("id",) and not f.startswith("before_") and cr.get(f) == x[f]: continue   # approved correction value
            if f == "related" and renamed_related(lr.get(f), co, wd) == cr.get(f): continue                    # only corrected headlines changed
            if f in DERIVED and x: continue                                                              # derived from a correction
            if f in ("background", "updated"):
                if gone: continue                                                                           # listed retraction
                if newer and (f == "updated" or sourced(cb) or not sourced(lb)): continue                    # newer enrichment
            problems["overwritten"].append((i, f))
    return problems, len([i for i in cand if i not in live])


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("candidate"); ap.add_argument("production"); ap.add_argument("--manifests", default="."); ap.add_argument("--retract", nargs="*", default=[])
    a = ap.parse_args()
    wd, co = manifests(a.manifests)
    problems, new = compare(load(a.candidate), load(a.production), wd, co, frozenset(a.retract))
    n = sum(len(v) for v in problems.values())
    print(json.dumps({"problems": {k: v[:20] for k, v in problems.items()}, "problem_count": n, "new_in_candidate": new}, ensure_ascii=False))
    sys.exit(1 if n else 0)


if __name__ == "__main__":
    main()
