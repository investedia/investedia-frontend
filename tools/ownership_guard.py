#!/usr/bin/env python3
"""Ownership guard: no published ownership article may say more than its evidence.

Runs in CI through tests/test_ownership_guard.py on the public bundle. Every published `ownership-change` article needs an
entry in data/releases/ownership-evidence.json (class of the recorded relationship, end date, hold reason); a new batch
without entries fails. Entries are produced by ownership_audit.py in the private docs repository.
usage: ownership_guard.py            check the public bundle (exit 1 on any finding)"""
import datetime as dt, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "data/releases/ownership-evidence.json"
# What a headline may claim for each class of recorded relationship. "the owner" needs a recorded 100%.
ALLOWED = {
    "sole": ("became the owner of", "became the sole owner of", "became part of"),
    "sole_after_stake": ("became the sole owner of",),
    "majority": ("became the majority owner of",),
    "minority": ("became a shareholder of", "entered as a shareholder of"),
    "unknown": ("became an owner of",),
    "parent": ("became the parent company of",),
    "parent_only": ("became the parent company of",),
    "part_of": ("became part of",),
    "increase": ("increased its stake in",),
    "reduction": ("reduced its stake in",),
    "exit": ("ceased to be an owner of",),
}
VERBS = sorted({v for a in ALLOWED.values() for v in a}, key=len, reverse=True)
PRESENT = re.compile(r"\b(?:currently|today|now (?:owns?|owned|part of|holds?)|still (?:owns?|holds?|owned)|remains? (?:a|an|the|part|owned|under)|"
                     r"(?:is|are) (?:now |a |an |the )?(?:wholly[ -]owned|majority[ -]owned|owned|controlled|(?:sole |majority |largest )?(?:owner|shareholder|parent|subsidiary)\b)|"
                     r"(?:owns|holds|controls) (?:a |an |the |all |\d))", re.I)
SHARE = re.compile(r"\d(?:[.,]\d+)?\s?(?:%|per cent|percent)|\bwholly[ -]owned\b|\ball (?:of the )?(?:outstanding )?shares\b", re.I)
YEAR = re.compile(r"\b(?:19|20)\d\d\b")
REGISTER = ("ares.gov.cz", "or.justice.cz", "sec.gov", "gleif.org")


def day_ok(d):
    try: dt.date.fromisoformat(d); return True
    except (TypeError, ValueError): return False


def sentences(t): return [s for s in re.split(r"(?<=[.!?])\s+(?=[A-Z])", t or "") if s]


def check(a, ev, pending=()):
    """Findings for one published article row; [] when it is safe."""
    if not ev: return ["no ownership evidence entry: run the ownership audit before publishing"]
    out, body = [], a.get("body") or []
    if ev.get("hold"): out.append("held by the audit but published: " + ev["hold"])
    if ev.get("person") and a["id"] not in pending: out.append("names a private individual as owner without an owner decision")
    h = a["headline"]; verb = next((v for v in VERBS if v in h), None); waiting = ev.get("person") and a["id"] in pending
    if not waiting:
        if verb is None: out.append("headline uses no approved ownership wording")
        elif verb not in ALLOWED.get(ev["class"], ()): out.append(f"headline says '{verb}' but the evidence class is {ev['class']}")
        text = " ".join(body)
        if ev.get("ended") and not re.search(r"\bended\b|\blater change\b|\bto \d{1,2} \w+ (?:19|20)\d\d", text): out.append(f"relationship ended {ev['ended']} but the article does not say so")
        if ev.get("changed_later") and not re.search(r"\bended\b|\blater change\b", text): out.append(f"holding changed {ev['changed_later']} but the article does not say so")
    urls = " ".join(s.get("url") or "" for s in a.get("sources") or [])
    for s in sentences(" ".join([h + ".", a.get("summary") or ""] + body)):
        if s.startswith("Wikidata describes"): continue                       # quoted description, attributed
        if PRESENT.search(s): out.append("present-tense ownership: " + s[:90])
        if SHARE.search(s) and not (YEAR.search(s) and any(r in urls for r in REGISTER)): out.append("share size without a dated register or filing source: " + s[:90])
    bg = a.get("background") or {}
    if bg.get("text"):
        src = bg.get("sources") or []
        if not src: out.append("background without sources")
        for x in src:
            if not re.match(r"https?://", x.get("url") or "") or not x.get("licence") or str(x["licence"]).lower().startswith("hold"): out.append("background source without a link or an accepted licence")
        dated = YEAR.search(bg["text"])
        for s in sentences(bg["text"]):
            if PRESENT.search(s): out.append("present-tense ownership in background: " + s[:90])
            if SHARE.search(s) and not dated: out.append("undated share size in background: " + s[:90])
            if re.search(r"NON_PUBLIC|no parent|parent is (?:unknown|not known)", s, re.I): out.append("a GLEIF reporting exception must be described as one: " + s[:90])
        if any("gleif.org" in (x.get("url") or "") for x in src) and not re.search(r"\b(?:read|recorded|retrieved)\b[^.]*\b20\d\d\b", bg["text"] + " " + (bg.get("note") or "")): out.append("GLEIF fact without the date it was read")
    return out


def load(): return json.loads(EVIDENCE.read_text(encoding="utf-8"))


def findings(row, e):
    """check() for a published row, less the one finding another correction set is recorded as fixing (`corrected_elsewhere`)."""
    known = e.get("corrected_elsewhere", {}).get(row["id"], {}).get("finding")
    return [f for f in check(row, e["articles"].get(row["id"]), e.get("owner_decision_pending", ())) if not (known and f.startswith(known))]


def bundle():
    for f in sorted((ROOT / "assets/history/articles").glob("*.json")):
        for r in json.loads(f.read_text(encoding="utf-8"))["rows"]:
            if r.get("event_type") == "ownership-change": yield r


def main():
    e = load(); bad = n = 0
    for r in bundle():
        n += 1; f = findings(r, e)
        if f: bad += 1; print(r["id"], r["headline"]); [print("   -", x) for x in f]
    print(f"{n} published ownership articles, {bad} with findings"); return 1 if bad else 0


if __name__ == "__main__": sys.exit(main())
