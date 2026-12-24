"""Ownership wording never says more than the evidence (owner direction, 24 Dec 2026). Enforced on every published batch."""
import copy, importlib.util, json, pathlib, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("ownership_guard", ROOT / "tools/ownership_guard.py")
G = importlib.util.module_from_spec(spec); spec.loader.exec_module(G)
NOTE = G.SOURCE_NOTE
OK = {"id": "h1", "date": "2015-05-01", "headline": "Alpha became the owner of Beta (May 2015)", "summary": "On 1 May 2015, Alpha became an owner of Beta, according to Wikidata.",
      "body": ["On 1 May 2015, Alpha became an owner of Beta, according to Wikidata.", NOTE], "sources": [{"url": "https://www.wikidata.org/wiki/Q1"}], "background": None}
EV = {"owner": "Alpha", "target": "Beta", "class": "sole", "ended": None, "changed_later": None, "person": False, "hold": None}
MIN = {"headline": "Alpha became a shareholder of Beta (May 2015)", "summary": "On 1 May 2015, Alpha became a shareholder of Beta, according to Wikidata.",
       "body": ["On 1 May 2015, Alpha became a shareholder of Beta, according to Wikidata.", NOTE]}


def art(**k): return dict(copy.deepcopy(OK), **k)
def ev(**k): return dict(EV, **k)
def cls(c, **k): return ev(**{"class": c}, **k)
def minority(**k): return art(**dict(copy.deepcopy(MIN), **k))


class PublishedArticles(unittest.TestCase):
    def test_every_published_ownership_article_is_safe(self):
        e = G.load(); bad = {}; n = 0
        for r in G.bundle():
            n += 1; f = G.findings(r, e)
            if f: bad[r["id"]] = f
        self.assertEqual(bad, {}); self.assertGreater(n, 200)

    def test_no_private_individual_is_published_or_named_without_an_owner_decision(self):
        e = G.load()["articles"]; live = {r["id"] for r in G.bundle()}; people = {i for i, x in e.items() if x["person"] and not x.get("owner_approved")}
        self.assertTrue(people); self.assertEqual(people & live, set())
        for i in people: self.assertFalse({"owner", "target"} & set(e[i]), i)

    def test_a_finding_left_to_another_correction_excuses_only_that_finding(self):
        e = {"articles": {"h1": ev(ended="2020-03-01")}, "corrected_elsewhere": {"h1": {"finding": "relationship ended 2020-03-01 but the article does not say so", "reason": "r"}}}
        self.assertEqual(G.findings(art(), e), [])
        self.assertTrue(any("present-tense" in f for f in G.findings(art(body=OK["body"] + ["Alpha currently owns Beta."]), e)))
        self.assertTrue(G.findings(art(id="h2"), dict(e, articles={"h2": ev(ended="2020-03-01")})))
        for part in ("relationship ended", "r", ""): self.assertEqual(len(G.findings(art(), dict(e, corrected_elsewhere={"h1": {"finding": part, "reason": "r"}}))), 1, part)
        live, rows = G.load(), {r["id"]: r for r in G.bundle()}
        for i, x in live["corrected_elsewhere"].items():
            self.assertTrue(x["reason"], i); self.assertIn(x["finding"], G.check(rows[i], live["articles"][i]), f"{i}: no longer needed, remove the entry")

    def test_one_known_share_size_does_not_excuse_another(self):
        t = ["Alpha held 60% in 2015.", "Alpha held 70% in 2016."]; a, v = art(body=OK["body"] + t), ev(approved=t); f = G.check(a, v); self.assertEqual(len(f), 2)
        self.assertEqual(G.findings(a, {"articles": {"h1": v}, "corrected_elsewhere": {"h1": {"finding": f[0], "reason": "r"}}}), f[1:])


class Rules(unittest.TestCase):
    def finds(self, a, e, text): self.assertTrue(any(text in f for f in G.check(a, e)), G.check(a, e))

    def test_safe_articles_pass(self):
        self.assertEqual(G.check(art(), ev()), []); self.assertEqual(G.check(minority(), cls("minority")), [])
        self.assertEqual(G.check(art(body=OK["body"] + ["Wikidata describes Beta as: company in Prague.", "Recorded industry: retail."]), ev()), [])
    def test_new_article_without_evidence_fails(self): self.finds(art(), None, "no ownership evidence")
    def test_evidence_must_name_both_companies(self): self.finds(art(), {k: v for k, v in EV.items() if k != "owner"}, "does not name the owner")
    def test_the_owner_needs_a_recorded_100_percent(self):
        for c in ("unknown", "owner_parent_undated", "registered", "minority", "majority", "parent", "increase", "reduction", "exit"): self.finds(art(), cls(c), "evidence class " + c)
    def test_dated_parent_claim_needs_a_dated_parent_record(self):
        lead = "On 1 May 2015, Alpha became an owner of Beta, according to Wikidata, which also records Alpha as its parent organisation from that date."
        a = art(headline="Alpha became the parent company of Beta (May 2015)", summary=lead, body=[lead, NOTE])
        self.assertEqual(G.check(a, cls("parent", parent_date="2015-05-01")), [])
        for d in (None, "2019-12-17"): self.finds(a, cls("parent", parent_date=d), "parent claim without a source")
        self.finds(a, cls("owner_parent_undated"), "headline is not")
        lead = lead.replace("from that date", "without a date")
        self.assertEqual(G.check(art(headline="Alpha became an owner of Beta (May 2015)", summary=lead, body=[lead, NOTE]), cls("owner_parent_undated")), [])
    def test_register_entry_needs_reviewed_sentences(self):
        t = "On 1 May 2015, Alpha was entered in the Czech commercial register as a shareholder of Beta."
        a = art(headline="Alpha became a registered shareholder of Beta (May 2015)", summary=t, body=[t])
        self.assertEqual(G.check(a, cls("registered", approved=[t])), []); self.finds(a, cls("registered"), "summary is not")
    def test_minority_holder_is_not_a_parent(self): self.finds(minority(headline="Beta became part of Alpha (May 2015)"), cls("minority"), "headline is not")
    def test_summary_and_body_are_held_to_the_class_too(self):
        for t in ("On 1 May 2015, Alpha became the owner of Beta, according to Wikidata.", "Alpha acquired Beta outright and took control."):
            self.finds(minority(summary=t), cls("minority"), "summary is not")
        for t in ("Alpha bought Beta.", "Alpha took a majority stake.", "Alpha swallowed Beta whole.", "Wikidata describes Beta as: a shop. Alpha bought it.", "Recorded industry: retail. Alpha bought it."):
            self.finds(minority(body=MIN["body"] + [t]), cls("minority"), "text not approved")
    def test_quoted_description_carries_no_ownership_claim(self):
        for t in ("company acquired by Alpha in 2015; Alpha took full control.", "subsidiary of Alpha.", "retailer, majority-owned by Alpha.", "shop, part of Alpha Group.", "maker of parts, later sold to Alpha."):
            for lead in ("Wikidata describes Beta as: ", "Recorded industry: "): self.finds(minority(body=MIN["body"] + [lead + t]), cls("minority"), "text not approved")
        self.assertEqual(G.check(minority(body=MIN["body"] + ["Wikidata describes Beta as: former holding company in Prague."]), cls("minority")), [])
    def test_names_of_the_event_date_say_where_they_come_from(self):
        e, t = ev(names_from="SEC EDGAR"), "The owner's name is the one used on the event date, according to SEC EDGAR."
        self.finds(art(), e, "does not say where"); self.assertEqual(G.check(art(body=OK["body"] + [t]), e), [])
        self.finds(art(body=OK["body"] + [t]), ev(), "text not approved"); self.finds(art(), ev(names_from="a blog"), "does not say where")
    def test_company_name_of_the_event_date(self):
        lead = "On 1 May 2015, Alpha became an owner of Old Beta (now Beta), according to Wikidata."; t = "The company's name is the one used on the event date, according to GLEIF and Wikidata."
        a = art(headline="Alpha became the owner of Old Beta (now Beta) (May 2015)", summary=lead, body=[lead, "Wikidata describes Beta as: shop.", NOTE, t]); e = ev(target="Old Beta (now Beta)", names_from="GLEIF and Wikidata", names_role="company")
        self.assertEqual(G.check(a, e), []); self.finds(a, dict(e, names_role="owner"), "does not say where")
    def test_approved_text_has_a_length_limit(self): self.finds(art(), ev(approved=["x" * 401]), "approved text longer")
    def test_headline_carries_one_claim_only(self):
        for h in ("Alpha became the owner of Gamma and became a shareholder of Beta (May 2015)", "Alpha became a shareholder of Beta after it acquired Gamma (May 2015)", "Alpha became a shareholder of Beta (June 2015)"):
            self.finds(minority(headline=h), cls("minority"), "headline is not")
        self.finds(minority(headline="Alpha became a shareholder of Beta after it acquired Gamma (May 2015)"), cls("minority", target="Beta after it acquired Gamma"), "inside a name")
    def test_reviewed_sentence_passes_only_word_for_word(self):
        t = "The Czech commercial register showed Alpha as a shareholder from 1 May 2015 to 3 June 2020."
        e = cls("minority", ended="2020-06-03", approved=[t])
        self.assertEqual(G.check(minority(body=MIN["body"] + [t]), e), [])
        self.finds(minority(body=MIN["body"] + [t.replace("a shareholder", "the owner")]), e, "text not approved")
    def test_held_article_cannot_be_published(self): self.finds(art(), ev(hold="a recorded 4.99% is a portfolio holding"), "held by the audit")
    def test_private_individual_needs_an_owner_decision_and_is_still_checked(self):
        self.finds(art(), ev(person=True), "private individual"); self.assertEqual(G.check(art(), ev(person=True, owner_approved=True)), [])
        self.finds(art(), cls("majority", person=True, owner_approved=True), "evidence class majority")
        self.finds(art(), ev(person=True, owner_approved=True, ended="2020-03-01"), "ended 2020-03-01")
    def test_expired_relationship_is_disclosed(self):
        said = OK["body"] + ["Wikidata records that this ownership ended in March 2020."]
        self.finds(art(), ev(ended="2020-03-01"), "ended 2020-03-01"); self.finds(art(), ev(changed_later="2020-03-01"), "changed 2020-03-01")
        self.assertEqual(G.check(art(body=said), ev(ended="2020-03-01")), [])
        self.finds(art(body=said), ev(ended="2021-03-01"), "ended 2021-03-01"); self.finds(art(body=said), ev(), "text not approved")
    def test_present_tense(self):
        for t in ("Alpha currently owns Beta.", "Beta is a wholly owned subsidiary of Alpha.", "Beta remains part of Alpha.", "Alpha owns 60% of Beta.", "Beta is now owned by Alpha.",
                  "Beta is part of Alpha.", "Beta belongs to Alpha.", "Alpha owns\u00a0a stake in Beta.", "Wikidata describes Beta as: shop Alpha currently owns."):
            self.finds(art(body=OK["body"] + [t]), ev(approved=[t]), "present-tense")
    def test_share_size_needs_a_dated_official_source(self):
        ares = [{"url": "https://ares.gov.cz/x"}]
        for t in ("Alpha held 60% in 2015.", "Alpha held sixty per cent in 2015.", "Alpha held \uff16\uff10\uff05 in 2015.", "Alpha held two-thirds of Beta in 2015."):
            a, e = art(body=OK["body"] + [t]), ev(approved=[t])
            self.finds(a, e, "share size"); self.assertEqual(G.check(dict(a, sources=ares), e), [])
            for u in ("https://evil.example/sec.gov", "https://sec.gov.evil.example/x", "https://notsec.gov/x"): self.finds(dict(a, sources=[{"url": u}]), e, "share size")
        self.finds(art(body=OK["body"] + ["Alpha held 60%."], sources=ares), ev(approved=["Alpha held 60%."]), "share size")
        self.assertTrue(G.official("https://www.sec.gov/Archives/x"))
    def test_background_rules(self):
        s = {"url": "https://api.gleif.org/api/v1/lei-records/X", "licence": "CC0 1.0"}
        bg = lambda text, src=(s,), note="": art(background={"text": text, "note": note, "sources": list(src)})
        good = "GLEIF recorded Alpha as the parent that consolidated Beta in its accounts, read on 24 December 2026."
        self.assertEqual(G.check(bg(good), ev()), [])
        self.finds(bg("GLEIF names Alpha as the parent of Beta."), ev(), "without the date it was read")
        self.finds(bg("The parent is unknown (NON_PUBLIC), read on 24 December 2026."), ev(), "reporting exception")
        self.finds(bg(good, ()), ev(), "without sources")
        self.finds(bg(good, (dict(s, licence="hold"),)), ev(), "accepted licence")
        self.finds(bg("Beta belongs to Alpha."), ev(), "present-tense")
        for t, u in (("Alpha held 60% of Beta.", "https://www.sec.gov/x"), ("Alpha held 60% of Beta in 2015.", "https://evil.example/sec.gov")):
            self.finds(bg(t, ({"url": u, "licence": "public"},)), ev(), "share size in background")


if __name__ == "__main__": unittest.main()
