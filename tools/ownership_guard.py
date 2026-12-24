#!/usr/bin/env python3
"""Ownership guard: no published ownership article may say more than its evidence.

Runs in CI through tests/test_ownership_guard.py on the public bundle. Every published `ownership-change` article needs an
entry in data/releases/ownership-evidence.json (owner, target, class of the recorded relationship, end date, hold reason); a new
batch without entries fails, and so does any headline, summary or body text that the entry does not support. Entries are produced by ownership_audit.py in the private docs repository.
usage: ownership_guard.py            check the public bundle (exit 1 on any finding)"""
import json, pathlib, re, sys, unicodedata, urllib.parse

ROOT = pathlib.Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "data/releases/ownership-evidence.json"
# What a headline may claim for each class of recorded relationship. "the owner" needs a recorded 100%.
ALLOWED = {
    "sole": ("became the owner of", "became the sole owner of", "became part of"),
    "sole_after_stake": ("became the sole owner of",),
    "majority": ("became the majority owner of",),
    "minority": ("became a shareholder of", "entered as a shareholder of"),
    "unknown": ("became an owner of",),
    "owner_parent_undated": ("became an owner of",),            # a dated ownership and an undated parent record are not one dated event
    "registered": ("became a registered shareholder of",),        # a register entry without a share size; its sentences are reviewed one by one
    "parent": ("became the parent company of",),
    "parent_only": ("became the parent company of",),
    "part_of": ("became part of",),
    "increase": ("increased its stake in",),
    "reduction": ("reduced its stake in",),
    "exit": ("ceased to be an owner of",),
}
MONTHS = "January February March April May June July August September October November December".split()
SOURCE_NOTE = "Dates come from Wikidata's structured record (CC0) and the reference cited there; the record does not give deal terms."
# A name must be a name: no second claim can hide inside it.
CLAIM_IN_NAME = re.compile(r"\b(?:became|become|acquir\w+|bought|took|takes|sold|merged|owns?|owned|owner|shareholder|controls?|controlled|increased|reduced|ceased|after|when|while)\b", re.I)
# In a quoted Wikidata description or industry line these words are an undated, unverified ownership claim.
OWNERSHIP_WORDS = re.compile(r"\b(?:own(?:s|ed|er|ers|ership|ing)?|acqui\w+|bought|buys|purchas\w+|took|takes|taken|takeover|control\w*|subsidiar\w+|parent|part of|belong\w*|merge\w*|sold|stakes?|sharehold\w+|majority|minority|division of|unit of|spun|joint venture)\b", re.I)
NAMES_FROM = ("SEC EDGAR", "the Czech commercial register", "GLEIF and Wikidata")
MAX_APPROVED = 400
PRESENT = re.compile(r"\b(?:currently|today|now (?:owns?|owned|part of|holds?)|still (?:owns?|holds?|owned)|remains? (?:a|an|the|part|owned|under)|belongs? to|"
                     r"(?:is|are) (?:now |currently |still )?(?:a |an |the )?(?:wholly[ -]owned|majority[ -]owned|owned|controlled|part of|(?:sole |majority |largest )?(?:owner|shareholder|parent|subsidiary)\b)|"
                     r"(?:owns|holds|controls) (?:a |an |the |all |\d))", re.I)
SHARE = re.compile(r"%|\bper ?cent\b|\bwholly[ -]owned\b|\ball (?:of the )?(?:outstanding )?shares\b|\b(?:half|(?:one|two|three)[ -](?:third|quarter)s?) of\b", re.I)
YEAR = re.compile(r"\b(?:19|20)\d\d\b")
REGISTER = ("ares.gov.cz", "or.justice.cz", "sec.gov", "gleif.org")


def norm(t): return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", t or "")).strip()   # no-break spaces, full-width digits and signs
def sentences(t): return [s for s in re.split(r"(?<=[.!?])\s+(?=[A-Z])", t) if s]


def on_host(url, hosts):
    """True only for a page ON one of the hosts, not a link that merely contains its name."""
    try: u = urllib.parse.urlsplit(url or "")
    except ValueError: return False
    return u.scheme in ("http", "https") and any(u.hostname == r or (u.hostname or "").endswith("." + r) for r in hosts)
def official(url): return on_host(url, REGISTER)


def long(d): return f"{int(d[8:10])} {MONTHS[int(d[5:7]) - 1]} {d[:4]}"
def when(d): return d[:4] if d[5:10] == "01-01" else f"{MONTHS[int(d[5:7]) - 1]} {d[:4]}"       # 1 January marks year precision


def expected(date, ev):
    """Everything an article may say for its evidence: (headlines, lead sentences, closing sentences). Built here, never matched loosely."""
    c, o, t, on = ev["class"], ev["owner"], ev["target"], f"On {long(date)}, "
    mon = f"({MONTHS[int(date[5:7]) - 1]} {date[:4]})"; part = "became part of"
    heads = {f"{t} {v} {o} {mon}" if v == part else f"{o} {v} {t} {mon}" for v in ALLOWED.get(c, ())}
    plain = f"{on}{o} became an owner of {t}, according to Wikidata."
    lead = {"sole": plain, "unknown": plain, "parent": plain[:-1] + f", which also records {o} as its parent organisation from that date.",
            "owner_parent_undated": plain[:-1] + f", which also records {o} as its parent organisation without a date.",
            "parent_only": f"{on}{o} became the parent organisation of {t}, according to Wikidata.", "part_of": f"{on}{o} became the parent organisation of {t}, according to Wikidata.",
            "reduction": f"{on}{o}'s stake in {t} was reduced, according to Wikidata."}.get(c)
    lead = {lead} if lead else set() if c == "registered" else {f"{on}{o} {v} {t}, according to Wikidata." for v in ALLOWED.get(c, ()) if v != part}
    what = "parent relationship" if c == "part_of" else "ownership"
    close = {f"Wikidata records a later change in this holding in {when(ev['changed_later'])}."} if ev.get("changed_later") else \
            {f"Wikidata records that this {what} ended in {when(ev['ended'])}."} if ev.get("ended") else set()
    return heads, lead, close


def check(a, ev):
    """Findings for one published article row; [] when it is safe. Text is safe only if it is one of the sentences expected() builds from the
    evidence, or a sentence recorded word for word in the entry's `approved` list after a review."""
    if not ev: return ["no ownership evidence entry: run the ownership audit before publishing"]
    out, body = [], [norm(p) for p in a.get("body") or []]
    if ev.get("hold"): out.append("held by the audit but published: " + ev["hold"])
    if ev.get("person") and not ev.get("owner_approved"): out.append("names a private individual as owner without an owner decision")
    if not ev.get("owner") or not ev.get("target"): return out + ["evidence entry does not name the owner and the target"]
    if ev["class"] in ("parent", "parent_only", "part_of") and ev.get("parent_date") != a["date"]:
        out.append("parent claim without a source that states the parent relationship on that date")
    for n in (ev["owner"], ev["target"]):
        if CLAIM_IN_NAME.search(n): out.append("ownership wording inside a name: " + n[:90])
    ev = dict(ev, owner=norm(ev["owner"]), target=norm(ev["target"])); approved = {norm(x) for x in ev.get("approved") or []}
    heads, lead, close = expected(a["date"], ev); h, summary = norm(a["headline"]), norm(a.get("summary"))
    if h not in heads: out.append(f"headline is not the approved wording for evidence class {ev['class']}: " + h[:120])
    if summary not in lead | approved: out.append(f"summary is not the approved wording for evidence class {ev['class']}: " + summary[:120])
    if any(len(x) > MAX_APPROVED for x in approved): out.append(f"approved text longer than {MAX_APPROVED} characters")
    today = re.search(r"\(now ([^()]+)\)$", ev["target"])                       # Wikidata's description is filed under today's name
    quoted, label = f"Wikidata describes {today[1] if today else ev['target']} as: ", "Recorded industry: "
    role = ev.get("names_role") if ev.get("names_role") in ("owner", "company") else "owner"
    names = {f"The {role}'s name is the one used on the event date, according to {ev['names_from']}."} if ev.get("names_from") in NAMES_FROM else set()
    if ev.get("names_from") and not names & set(body): out.append("names of the event date are used but the article does not say where they come from")
    for p in body:
        if p in lead | close | approved | names or p == SOURCE_NOTE: continue
        said = next((p[len(x):] for x in (quoted, label) if p.startswith(x)), None)
        if said and len(sentences(said)) == 1 and not OWNERSHIP_WORDS.search(said): continue                       # one quoted phrase, attributed, no ownership claim
        out.append(f"text not approved for evidence class {ev['class']}: " + p[:120])
    told = " ".join(p for p in body if p in approved)
    if close and not close & set(body) and not re.search(r"\bended on \d|\bto \d{1,2} \w+ (?:19|20)\d\d", told):
        out.append(f"holding changed {ev['changed_later']} but the article does not say so" if ev.get("changed_later") else f"relationship ended {ev['ended']} but the article does not say so")
    filed = any(official(s.get("url")) for s in a.get("sources") or [])
    for s in sentences(" ".join([h + ".", summary] + body)):
        if PRESENT.search(s): out.append("present-tense ownership: " + s[:90])
        if SHARE.search(s) and not (YEAR.search(s) and filed): out.append("share size without a dated register or filing source: " + s[:90])
    bg = a.get("background") or {}; text, note = norm(bg.get("text")), norm(bg.get("note"))
    if text:
        src = bg.get("sources") or []
        if not src: out.append("background without sources")
        for x in src:
            if not re.match(r"https?://", x.get("url") or "") or not x.get("licence") or str(x["licence"]).lower().startswith("hold"): out.append("background source without a link or an accepted licence")
        dated = YEAR.search(text)
        for s in sentences(text):
            if PRESENT.search(s): out.append("present-tense ownership in background: " + s[:90])
            if SHARE.search(s) and not (dated and any(official(x.get("url")) for x in src)): out.append("share size in background without a date and an official source: " + s[:90])
            if re.search(r"NON_PUBLIC|no parent|parent is (?:unknown|not known)", s, re.I): out.append("a GLEIF reporting exception must be described as one: " + s[:90])
        if any(on_host(x.get("url"), ("gleif.org",)) for x in src) and not re.search(r"\b(?:read|recorded|retrieved)\b[^.]*\b20\d\d\b", text + " " + note): out.append("GLEIF fact without the date it was read")
    return list(dict.fromkeys(out))                                            # the summary is repeated as the first body line


def findings(row, e):
    """check() for a published row, less the one finding another correction set is recorded as fixing: `corrected_elsewhere` holds its full text."""
    out, known = check(row, e["articles"].get(row["id"])), e.get("corrected_elsewhere", {}).get(row["id"], {}).get("finding")
    if known in out: out.remove(known)
    return out


def load(): return json.loads(EVIDENCE.read_text(encoding="utf-8"))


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
