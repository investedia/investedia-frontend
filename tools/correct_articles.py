#!/usr/bin/env python3
"""Apply owner-approved corrections to published historical articles, reversibly.

Input: data/releases/corrections/*.json {"date", "what", "items": [{id, headline, summary, body | body_keep_old + body_last,
date?, add_sources? (with `sources`, the full list afterwards), company_from?, company_to?, before_headline, before_summary?, before_body?}]}. The before texts are required
when the headline stays the same. For each id the raw record in data/historical-articles/<batch>/articles.json
gets the new headline, summary and body; a new `date` also moves the article's event (events/<day>.json), the macro chart's event
year, and the related-article copies of the headline and date in every batch. A company display name is changed together with the
"<name> headquarters" place. review_flags says it was corrected (the old headline stays in the manifest, never in a public file), so the change can be
reversed (git revert). Run tools/bundle_history.py and tools/globe-news/build_globe_archive.py afterwards and copy the docs mirror.
Needs the owner's per-set approval before it is merged or deployed."""
import glob, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / "data/historical-articles"
dump = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False)


def state(a, x):
    """"apply" or "done" for one record; exits when the record is not the text the manifest was written for.
    The headline decides when the correction changes it. When it does not, only the recorded before-text can prove what is being replaced."""
    after = a["headline"] == x["headline"] and a["summary"] == x["summary"] and a["body"] == x.get("body", a["body"])
    linked = {s.get("url") for s in a["sources"]} >= {s["url"] for s in x.get("add_sources", [])}
    if x["headline"] != x["before_headline"] and a["headline"] == x["headline"]: return "done"
    if a["headline"] != x["before_headline"]: sys.exit(f"{a['id']}: headline is neither the before nor the after text")
    if x["headline"] == x["before_headline"]:
        if after and linked: return "done"
        if "before_summary" not in x or "before_body" not in x: sys.exit(f"{a['id']}: a correction that keeps the headline needs before_summary and before_body")
    for k in ("summary", "body"):
        if "before_" + k in x and a[k] != x["before_" + k]: sys.exit(f"{a['id']}: {k} is not the text this correction was written for")
    return "apply"


def main():
    man = json.load(open(sys.argv[1], encoding="utf-8"))
    items = {x["id"]: x for x in man["items"]}
    files = {f: json.load(open(f, encoding="utf-8")) for f in sorted(SRC.glob("batch-*/articles.json"))}
    found, moved = {}, []
    for f, env in files.items():
        for a in env["articles"]:
            x = items.get(a["id"])
            if x:
                found[a["id"]] = f
                if state(a, x) == "done": continue                     # already applied, or edited again since: never touched
                old_date = a["date"]
                a["headline"], a["summary"] = x["headline"], x["summary"]
                old = a["body"]
                a["body"] = x["body"] if "body" in x else [x["summary"]] + [old[i] for i in x["body_keep_old"]] + [x["body_last"]]
                for s in x.get("add_sources", []):
                    if s["url"] not in {y.get("url") for y in a["sources"]}: a["sources"].append(s)
                if "sources" in x and a["sources"] != x["sources"]: sys.exit(f"{a['id']}: the sources do not end up as the manifest lists them")
                if x.get("company_from"):
                    for c in a.get("companies", []):
                        if c["name"] == x["company_from"]: c["name"] = x["company_to"]
                    p = a.get("location", {}).get("place", "")
                    if p.startswith(x["company_from"]): a["location"]["place"] = x["company_to"] + p[len(x["company_from"]):]
                if x.get("date") and x["date"] != old_date:
                    a["date"] = x["date"]
                    for mc in a.get("macro_charts", []):
                        if mc.get("event_year") == int(old_date[:4]): mc["event_year"] = int(x["date"][:4])
                    moved.append((a["id"], old_date, x["date"]))
                a.setdefault("review_flags", []).append(f"corrected {man['date']}; the old text is in data/releases/corrections")
    if set(found) != set(items): sys.exit("ids not found: " + ", ".join(sorted(set(items) - set(found))))
    for env in files.values():                                   # related-article copies in every batch
        for a in env["articles"]:
            for r in a.get("related") or []:
                x = items.get(r.get("id"))
                if x: r["headline"] = x["headline"]; r["date"] = x.get("date", r.get("date"))
    for f, env in files.items(): f.write_text(dump(env), encoding="utf-8")
    by_id = {a["id"]: a for env in files.values() for a in env["articles"]}
    for f in sorted({found[i] for i in found}):                  # events: title, cos, day file
        ev_dir = f.parent / "events"
        for ev in sorted(ev_dir.glob("*.json")):
            d = json.load(open(ev, encoding="utf-8")); changed = False; keep = []
            for e in d["events"]:
                x = items.get(e["id"])
                if x:
                    e = dict(e, title=x["headline"])
                    if x.get("company_from"): e["cos"] = [x["company_to"] if n == x["company_from"] else n for n in e.get("cos", [])]
                    if (loc := e.get("loc")) and loc.get("place", "").startswith(x.get("company_from") or "\0"): e["loc"] = dict(loc, place=x["company_to"] + loc["place"][len(x["company_from"]):])
                    changed = True
                if x and by_id[e["id"]]["date"] != d["day"]:
                    e = dict(e, at=by_id[e["id"]]["date"] + "T12:00:00Z"); changed = True
                    nd = ev_dir / (by_id[e["id"]]["date"] + ".json")
                    t = json.load(open(nd, encoding="utf-8")) if nd.exists() else {"schema": d["schema"], "day": by_id[e["id"]]["date"], "historical": True, "published": d.get("published", False), "events": []}
                    t["events"] = [q for q in t["events"] if q["id"] != e["id"]] + [e]; nd.write_text(dump(t), encoding="utf-8")
                    e = None
                if e is not None:
                    keep.append(e)
                else: changed = True
            if changed:
                if keep: d["events"] = keep; ev.write_text(dump(d), encoding="utf-8")
                else: ev.unlink()
    integ = SRC / "integration"
    def cut(text, limit):                                        # word-boundary cut with an ellipsis, like the existing SEO rows
        text = " ".join(text.split())
        if len(text) <= limit: return text
        c = text[:limit - 1]
        return (c[:c.rfind(" ")] if " " in c else c).rstrip(" ,;:") + "\u2026"
    seo_p = integ / "seo.json"; seo = json.load(open(seo_p, encoding="utf-8"))
    for r in seo["rows"]:
        x = items.get(r["id"])
        if not x: continue
        a = by_id[r["id"]]
        r["title"] = cut(a["headline"], 57) + " | Investedia" if len(a["headline"]) + 12 > 70 else a["headline"] + " | Investedia"
        r["description"] = cut(a["summary"], 152)
        j = r["jsonld"]; j["headline"] = a["headline"]
        if "about" in j: j["about"]["name"] = a["headline"]; j["about"]["startDate"] = a["date"]
    seo_p.write_text(dump(seo), encoding="utf-8")
    sp = integ / "search.json"; sd = json.load(open(sp, encoding="utf-8"))
    for r in sd["rows"]:
        x = items.get(r["id"])
        if not x: continue
        a = by_id[r["id"]]
        r.update(title=a["headline"], summary=a["summary"], date=a["date"])
        if x.get("company_from"):
            r["company_names"] = [x["company_to"] if n == x["company_from"] else n for n in r.get("company_names", [])]
            if r.get("place", "").startswith(x["company_from"]): r["place"] = x["company_to"] + r["place"][len(x["company_from"]):]
    sp.write_text(dump(sd), encoding="utf-8")
    print(json.dumps({"corrected": len(items), "date_moves": moved}))


if __name__ == "__main__":
    main()
