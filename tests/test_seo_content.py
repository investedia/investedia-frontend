import json
import tempfile
import unittest
from pathlib import Path

from tools import seo, seo_content, seo_measure


class PublicContentAdapters(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.site = Path(temp.name)
        self.template = seo.read(seo.ROOT / 'about.html')

    def put(self, path, value):
        seo.write(self.site / path, json.dumps(value))

    def test_expanded_terms_have_real_targets_and_private_terms_are_omitted(self):
        self.put('assets/intelligence/glossary/index.json', [{'slug':'inflation'}, {'slug':'private-term'}])
        self.put('assets/intelligence/glossary/i.json', {'inflation': {
            'term':'Inflation', 'plain':'A sustained increase in the general price level.',
            'example':'A labelled teaching example.', 'related':[{'slug':'private-term'}]}})
        self.put('assets/intelligence/glossary/p.json', {'private-term': {'term':'Private', 'plain':'Draft.', 'draft':True}})
        urls, terms = seo_content.glossary(self.site, self.template)
        self.assertEqual(urls, ['/education/glossary','/education/glossary/i'])
        self.assertEqual(list(terms), ['inflation'])
        self.assertIn('id="inflation"', seo.read(self.site / 'education/glossary/i.html'))
        self.assertNotIn('private-term', seo.read(self.site / 'education/glossary/i.html'))
        self.assertIn('<base href="/">', seo.read(self.site / 'education/glossary/i.html'))

    def test_only_complete_courses_expose_lessons_and_assessments_stay_interactive(self):
        self.put('assets/intelligence/curriculum.json', {'tracks':[{'courses':[
            {'number':15,'title':'Rates','lessons':1}, {'number':19,'title':'Energy','lessons':2}]}]})
        self.put('assets/intelligence/lessons.json', {
            'reading-rates': {'course':15,'title':'Reading rates','body':['A complete supplied lesson.'],'article':'article-one'},
            'rates-final': {'course':15,'title':'Final','body':['Assessment.'],'assessment':True},
            'energy-first': {'course':19,'title':'Unfinished course','body':['One lesson.']}})
        urls, routes, articles = seo_content.completed_courses(self.site,self.template,{})
        self.assertIn('/education/lessons/reading-rates',urls)
        self.assertEqual(set(routes),{'reading-rates'})
        self.assertIn('article-one',articles)
        self.assertNotIn('/education/lessons/rates-final',urls)
        self.assertNotIn('/education/lessons/energy-first',urls)

    def test_company_expansion_keeps_dynamic_paths_and_filters_private_records(self):
        self.put('data/companies.json',{'companies':[]})
        self.put('data/companies-more.json',{'companies':[{'slug':'example-company'},{'slug':'private-company'}]})
        self.put('assets/globe/iso.json',{'Belgium':'BE'})
        self.put('data/companies-more/e.json',{'example-company':{
            'name':'Example company', 'country':'Belgium',
            'description':'This synthetic company profile contains a sufficiently descriptive passage for an isolated eligibility regression fixture.',
            'sources':[{'name':'Fixture source','url':'https://example.test/source'}]}})
        self.put('data/companies-more/p.json',{'private-company':{'private':True}})
        seo.write(self.site / 'about.html',self.template)
        seo.write(self.site / 'companies.html',seo.add_content(self.template,''))
        rows = seo_content.expanded_companies(self.site,{'be':'Belgium'})
        self.assertIn(('/company?c=example-company','Example company'),rows)
        manifest = json.loads(seo.read(self.site/'assets/seo-companies/e.json'))
        self.assertEqual(list(manifest),['example-company'])
        self.assertEqual(manifest['example-company']['country']['path'],'/countries/be')
        self.assertFalse((self.site/'companies/example-company.html').exists())

    def test_historical_selection_requires_review_and_a_published_record(self):
        article = {
            'id':'article-one','headline':'An existing historical article','status':'published',
            'summary':'A synthetic isolated summary that supplies enough context to exercise the selection rule without producing any public financial content or any numerical claims.',
            'why':'This isolated market context is part of a regression fixture with enough text to check complete rendering eligibility.',
            'source':{'name':'Fixture','url':'https://example.test/report'}, 'published_at':'2020-01-02T10:00:00Z'}
        self.assertIsNone(seo.article_record(article,'article-one',{}))
        self.assertIsNotNone(seo.article_record(article,'article-one',{},reviewed=True))
        self.assertIsNone(seo.article_record({**article,'private':True},'article-one',{},reviewed=True))
        self.assertIsNone(seo.article_record({**article,'status':'draft'},'article-one',{},reviewed=True))

    def test_historical_manifest_promotes_only_reviewed_published_exports(self):
        self.put('assets/globe/iso.json', {})
        self.put('assets/globe/library-days/ids.json', {})
        article = {'id':'historical-test', 'status':'published', 'headline':'An existing historical record',
                   'summary':'A synthetic isolated summary that supplies enough context to exercise the selection rule without producing any public financial content or any numerical claims.',
                   'why':'This isolated market context is part of a regression fixture with enough text to check complete rendering eligibility.',
                   'source':{'name':'Fixture','url':'https://example.test/report'}, 'published_at':'2020-01-02T10:00:00Z'}
        self.put('assets/globe/library/historical-test.json', article)
        publication={'schema':'investedia.seo-publication.v1', 'articles':[
            {'id':'historical-test','indexable':True,'reviewed_at':'2026-12-03'}]}
        self.put('assets/intelligence/seo-publication.json',publication)
        self.assertEqual([row['id'] for row in seo.pilot_articles(self.site)], ['historical-test'])
        self.put('assets/globe/library/historical-test.json',{**article,'status':'draft'})
        self.assertEqual(seo.pilot_articles(self.site), [])
        self.put('assets/globe/library/historical-test.json',article)
        publication['articles'][0]['indexable']=False
        self.put('assets/intelligence/seo-publication.json',publication)
        self.assertEqual(seo.pilot_articles(self.site), [])

    def test_search_console_measurements_are_aggregated_from_exported_values(self):
        file = self.site/'gsc.csv'
        seo.write(file,'Top pages,Clicks,Impressions\nhttps://www.investedia.com/story?id=one,2,100\nhttps://www.investedia.com/story?id=two,3,200\nhttps://www.investedia.com/companies/apple,1,50\n')
        result=seo_measure.performance(file)
        self.assertEqual(result['articles']['clicks'],5)
        self.assertEqual(result['articles']['impressions'],300)
        self.assertAlmostEqual(result['articles']['ctr'],5/300)
        self.assertEqual(result['companies']['pages'],1)
