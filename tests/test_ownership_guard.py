"""Ownership wording never says more than the evidence (owner direction, 24 Dec 2026). Enforced on every published batch."""
import copy, importlib.util, json, pathlib, unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("ownership_guard", ROOT / "tools/ownership_guard.py")
G = importlib.util.module_from_spec(spec); spec.loader.exec_module(G)
OK = {"id": "h1", "headline": "Alpha became the owner of Beta (May 2015)", "summary": "On 1 May 2015, Alpha became an owner of Beta, according to Wikidata.",
      "body": ["On 1 May 2015, Alpha became an owner of Beta, according to Wikidata."], "sources": [{"url": "https://www.wikidata.org/wiki/Q1"}], "background": None}
EV = {"class": "sole", "ended": None, "changed_later": None, "person": False, "hold": None}


def art(**k): return dict(copy.deepcopy(OK), **k)
def ev(**k): return dict(EV, **k)


class PublishedArticles(unittest.TestCase):
    def test_every_published_ownership_article_is_safe(self):
        e = G.load(); bad = {}; n = 0
        for r in G.bundle():
            n += 1; f = G.findings(r, e)
            if f: bad[r["id"]] = f
        self.assertEqual(bad, {}); self.assertGreater(n, 200)

    def test_pending_owner_decisions_are_only_private_individuals(self):
        e = G.load()
        for i in e["owner_decision_pending"]: self.assertTrue(e["articles"][i]["person"], i)


    def test_a_finding_left_to_another_correction_excuses_only_that_finding(self):
        e = {"articles": {"h1": ev(ended="2020-03-01")}, "corrected_elsewhere": {"h1": {"finding": "relationship ended 2020-03-01", "reason": "r"}}}
        self.assertEqual(G.findings(art(), e), [])
        self.assertTrue(any("present-tense" in f for f in G.findings(art(body=OK["body"] + ["Alpha currently owns Beta."]), e)))
        self.assertTrue(G.findings(art(id="h2"), dict(e, articles={"h2": ev(ended="2020-03-01")})))
        for i, x in G.load()["corrected_elsewhere"].items(): self.assertTrue(x["finding"] and x["reason"], i)


class Rules(unittest.TestCase):
    def finds(self, a, e, text): self.assertTrue(any(text in f for f in G.check(a, e)), G.check(a, e))

    def test_safe_article_passes(self): self.assertEqual(G.check(art(), ev()), [])
    def test_new_article_without_evidence_fails(self): self.finds(art(), None, "no ownership evidence")
    def test_the_owner_needs_a_recorded_100_percent(self):
        for c in ("unknown", "minority", "majority", "parent", "increase"): self.finds(art(), ev(**{"class": c}), "evidence class is " + c)
    def test_a_reduced_stake_is_not_an_acquisition(self):
        self.finds(art(), ev(**{"class": "reduction"}), "evidence class is reduction"); self.finds(art(), ev(**{"class": "exit"}), "evidence class is exit")
    def test_minority_holder_is_not_a_parent(self): self.finds(art(headline="Beta became part of Alpha (May 2015)"), ev(**{"class": "minority"}), "became part of")
    def test_held_article_cannot_be_published(self): self.finds(art(), ev(hold="a recorded 4.99% is a portfolio holding"), "held by the audit")
    def test_private_individual_needs_an_owner_decision(self): self.finds(art(), ev(person=True), "private individual")
    def test_expired_relationship_is_disclosed(self):
        self.finds(art(), ev(ended="2020-03-01"), "ended 2020-03-01")
        self.assertEqual(G.check(art(body=OK["body"] + ["Wikidata records that this ownership ended in March 2020."]), ev(ended="2020-03-01")), [])
    def test_present_tense(self):
        for t in ("Alpha currently owns Beta.", "Beta is a wholly owned subsidiary of Alpha.", "Beta remains part of Alpha.", "Alpha owns 60% of Beta.", "Beta is now owned by Alpha."):
            self.finds(art(body=OK["body"] + [t]), ev(), "present-tense")
    def test_percentage_needs_a_dated_official_source(self):
        t = ["The Czech commercial register showed Alpha as holder of 100% from 1 May 2015 to 3 June 2020."]
        self.finds(art(body=OK["body"] + t), ev(), "share size")
        self.assertEqual(G.check(art(body=OK["body"] + t, sources=[{"url": "https://ares.gov.cz/x"}]), ev()), [])
        self.finds(art(body=OK["body"] + ["Alpha held 60%."], sources=[{"url": "https://ares.gov.cz/x"}]), ev(), "share size")
    def test_background_rules(self):
        s = {"url": "https://api.gleif.org/api/v1/lei-records/X", "licence": "CC0 1.0"}
        bg = lambda text, src=(s,), note="": art(background={"text": text, "note": note, "sources": list(src)})
        good = "GLEIF recorded Alpha as the parent that consolidated Beta in its accounts, read on 24 December 2026."
        self.assertEqual(G.check(bg(good), ev()), [])
        self.finds(bg("GLEIF names Alpha as the parent of Beta."), ev(), "without the date it was read")
        self.finds(bg("The parent is unknown (NON_PUBLIC), read on 24 December 2026."), ev(), "reporting exception")
        self.finds(bg(good, ()), ev(), "without sources")
        self.finds(bg(good, (dict(s, licence="hold"),)), ev(), "accepted licence")
        self.finds(bg("Alpha held 60% of Beta.", ({"url": "https://www.sec.gov/x", "licence": "public"},)), ev(), "undated share size")


if __name__ == "__main__": unittest.main()
