#!/usr/bin/env python3
"""Withdraw published historical articles (editorial-hold), reversibly.

Input: a withdrawal manifest JSON {"date", "what", "owner_approval", "items": [{"id", "reason"}]}.
For each id: sets editorial_status to "editorial-hold" and appends the reason to review_flags in the batch's articles.json,
removes its event from the batch's events/ files, records the change in the batch manifest (corrections, published_count)
and lowers the batch count in data/releases/ledger.json. The bundler skips editorial-hold articles, so run
tools/bundle_history.py and tools/globe-news/build_globe_archive.py afterwards and copy the docs mirror.
Reverse: `git revert` the withdrawal commit (the event rows removed from events/ are only in git history; the Globe archive
builder reads events/, which is why they are removed), then rebuild. Do not mirror raw data into docs/ (only
docs/assets/history and docs/assets/globe/archive are mirrored).
Needs the owner's per-set approval before it is merged or deployed."""
import argparse, collections, glob, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / "data/historical-articles"
dump = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("manifest")
    ap.add_argument("--check", action="store_true", help="report only, change nothing")
    args = ap.parse_args()
    man = json.load(open(args.manifest, encoding="utf-8"))
    items = {x["id"]: x["reason"] for x in man["items"]}
    if len(items) != len(man["items"]): sys.exit("duplicate ids in the withdrawal manifest")
    by_batch = collections.defaultdict(list)
    for f in sorted(SRC.glob("batch-*/articles.json")):
        env = json.load(open(f, encoding="utf-8"))
        hit = [a for a in env["articles"] if a["id"] in items]
        if hit: by_batch[f.parent.name].append((f, env, hit))
    found = {a["id"] for v in by_batch.values() for _, _, hit in v for a in hit}
    if found != set(items): sys.exit("ids not found in any batch: " + ", ".join(sorted(set(items) - found)))
    ledger_p = ROOT / "data/releases/ledger.json"
    ledger = json.load(open(ledger_p, encoding="utf-8"))
    summary = {}
    for batch, parts in by_batch.items():
        (f, env, hit), = parts
        newly = [a for a in hit if a.get("editorial_status") != "editorial-hold"]
        summary[batch] = len(newly)
        if args.check: continue
        for a in newly:
            a["editorial_status"] = "editorial-hold"
            a.setdefault("review_flags", []).append(f"withdrawn {man['date']}: {items[a['id']]}")
        f.write_text(dump(env), encoding="utf-8")
        for ev in sorted((f.parent / "events").glob("*.json")):
            d = json.load(open(ev, encoding="utf-8"))
            keep = [e for e in d["events"] if e["id"] not in {a["id"] for a in newly}]
            if len(keep) != len(d["events"]):
                if keep: d["events"] = keep; ev.write_text(dump(d), encoding="utf-8")
                else: ev.unlink()
        mp = f.parent / "manifest.json"
        m = json.load(open(mp, encoding="utf-8"))
        m.setdefault("corrections", []).append({"date": man["date"], "what": f"{len(newly)} articles withdrawn (editorial-hold): {man['what']}", "ids": sorted(a["id"] for a in newly)})
        m["published_count"] = m.get("published_count", m["count"]) - len(newly)
        mp.write_text(json.dumps(m, indent=1, ensure_ascii=False), encoding="utf-8")
        for b in ledger["batches"]:
            if b["id"] == f"historical/{batch}": b["count"] -= len(newly)
    if not args.check: ledger_p.write_text(json.dumps(ledger, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"checked": args.check, "withdrawn_per_batch": summary, "total": sum(summary.values())}))


if __name__ == "__main__":
    main()
