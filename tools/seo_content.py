"""SEO adapters for public content exports shared by the existing frontend drafts."""
import json
import re
from collections import defaultdict

from . import seo, seo_sitemap


def load(site, relative, default):
    path = site / relative
    return json.loads(seo.read(path)) if path.is_file() else default


def render(site, template, path, title, description, body, schema):
    seo.write(site / (path.lstrip('/') + '.html'),
              seo.page_for(template, path, title, description, body, schema))


def glossary(site, template):
    directory = site / 'assets/intelligence/glossary'
    index = load(site, 'assets/intelligence/glossary/index.json', [])
    groups = defaultdict(list)
    terms = {}
    buckets = {}
    for row in index:
        slug = row.get('slug', '')
        if not seo.SLUG.fullmatch(slug):
            continue
        bucket = slug[0] if slug[0].isalpha() else '0'
        if bucket not in buckets:
            buckets[bucket] = load(site, f'assets/intelligence/glossary/{bucket}.json', {})
        term = buckets[bucket].get(slug)
        if not term or not seo.public_record(term) or not term.get('term') or not term.get('plain'):
            continue
        groups[bucket].append((slug, term))
        terms[slug] = {'path': f'/education/glossary/{bucket}#{slug}', 'label': term['term'], 'description': term['plain']}
    if not terms:
        return [], {}
    hub = '/education/glossary'
    urls = [hub]
    navigation = [(f'{hub}/{bucket}', 'Numbers' if bucket == '0' else bucket.upper()) for bucket in sorted(groups)]
    letter_nav = '<nav class="chips-row" aria-label="Glossary letters">' + ''.join(
        '<a class="chip" href="' + path + '">' + seo.esc(label) + '</a>' for path, label in navigation) + '</nav>'
    for bucket, rows in sorted(groups.items()):
        path = hub + '/' + bucket
        nodes = []
        body = letter_nav
        for slug, term in rows:
            body += f'<section id="{slug}"><h2>{seo.esc(term["term"])}</h2><p>{seo.esc(term["plain"])}</p>'
            if term.get('example'):
                body += '<h3>Example</h3><p>' + seo.esc(term['example']) + '</p>'
            if term.get('mistakes'):
                body += '<h3>Common mistakes</h3><ul>' + ''.join('<li>' + seo.esc(s) + '</li>' for s in term['mistakes']) + '</ul>'
            related = [terms[item['slug']] for item in term.get('related', []) if item.get('slug') in terms]
            if related:
                body += '<p>Related terms</p>' + seo.links((r['path'], r['label']) for r in related)
            body += '</section>'
            nodes.append({'@type': 'DefinedTerm', 'name': term['term'], 'description': term['plain'],
                          'url': seo.canonical(path) + '#' + slug})
        body += '<p>' + seo.link(hub, 'All glossary letters') + ' · ' + seo.link('/education', 'Investedia Library') + '</p>'
        label = 'numbers' if bucket == '0' else bucket.upper()
        render(site, template, path, f'Investing glossary — {label}',
               f'Investing and financial market terms beginning with {label}, with definitions, examples and related terms.',
               body, {'@type': 'DefinedTermSet', 'name': f'Investing glossary — {label}', 'url': seo.canonical(path), 'hasDefinedTerm': nodes})
        urls.append(path)
    body = '<p>Browse investing and financial market definitions, examples and common mistakes.</p>' + letter_nav
    body += '<p>' + seo.link('/education#glossary', 'Search the glossary in the Investedia Library') + '</p>'
    render(site, template, hub, 'Investing glossary',
           f'Explore {len(terms)} investing and financial terms, with explanations, examples and related concepts.', body,
           {'@type': 'DefinedTermSet', 'name': 'Investing glossary', 'url': seo.canonical(hub),
            'hasPart': [{'@type': 'DefinedTermSet', 'name': label, 'url': seo.canonical(path)} for path, label in navigation]})
    return urls, terms


def completed_courses(site, template, terms):
    lessons = load(site, 'assets/intelligence/lessons.json', {})
    curriculum = load(site, 'assets/intelligence/curriculum.json', {})
    urls, route_map, article_links = [], {}, defaultdict(list)
    for track in curriculum.get('tracks', []):
        for course in track.get('courses', []):
            if not seo.public_record(course):
                continue
            modules = [(slug, row) for slug, row in lessons.items() if row.get('course') == course.get('number')
                       and seo.SLUG.fullmatch(slug) and seo.public_record(row) and row.get('body') and not row.get('assessment')]
            # Completion reflects the approved curriculum, while assessments retain their progress gate.
            if not modules or len(modules) != course.get('lessons'):
                continue
            cp = '/education/courses/course-' + str(course['number'])
            related = [(f'/education/lessons/{slug}', row['title']) for slug, row in modules]
            for slug, row in modules:
                path = '/education/lessons/' + slug
                body = ''.join('<p>' + seo.esc(p) + '</p>' for p in row['body'])
                text = ' '.join(row['body'])
                matches = [term for term in terms.values() if re.search(r'(?<!\w)' + re.escape(term['label']) + r'(?!\w)', text, re.I)][:5]
                if matches:
                    body += '<h2>Related glossary terms</h2>' + seo.links((term['path'], term['label']) for term in matches)
                body += '<p>' + seo.link('/lesson?module=' + slug, 'Open lesson with quiz and course progress') + '</p>'
                body += '<h2>' + seo.esc(course['title']) + '</h2>' + seo.links(related)
                body += '<p>' + seo.link(cp, course['title'] + ' course overview') + '</p>'
                render(site, template, path, row['title'], seo.excerpt(row['body'][0]), body,
                       {'@type': 'LearningResource', 'name': row['title'], 'learningResourceType': 'Lesson',
                        'url': seo.canonical(path), 'isPartOf': {'@type': 'Course', 'name': course['title'], 'url': seo.canonical(cp)}})
                urls.append(path)
                route_map[slug] = {"path": path, "title": row["title"], "description": seo.excerpt(row["body"][0])}
                if seo.ARTICLE_ID.fullmatch(row.get('article', '')):
                    article_links[row['article']].append({'path': path, 'label': row['title']})
            description = f'{len(modules)} completed lessons in {course["title"]}, with interactive quizzes and a course assessment.'
            body = '<p>' + seo.esc(description) + '</p>' + seo.links(related)
            body += '<p>' + seo.link('/lesson?module=' + modules[0][0], 'Start the interactive course') + '</p>'
            body += '<p>' + seo.link('/education', 'Investedia Library') + '</p>'
            render(site, template, cp, course['title'], description, body,
                   {'@type': 'Course', 'name': course['title'], 'description': description, 'url': seo.canonical(cp),
                    'provider': {'@id': seo.SITE + '/#org'},
                    'hasPart': [{'@type': 'LearningResource', 'name': label, 'url': seo.canonical(path)} for path, label in related]})
            urls.append(cp)
    return urls, route_map, article_links


def expanded_companies(site, country_names, dates=None):
    dates = {} if dates is None else dates
    catalog = load(site, 'data/companies-more.json', {}).get('companies', [])
    result, manifest, buckets = [], {}, {}
    existing = {c['slug'] for c in load(site, 'data/companies.json', {}).get('companies', [])}
    names = load(site, 'assets/globe/iso.json', {})
    for row in catalog:
        slug = row.get('slug', '')
        if not seo.SLUG.fullmatch(slug) or slug in existing:
            continue
        key = slug[0] if slug[0].isalpha() else '_'
        if key not in buckets:
            buckets[key] = load(site, f'data/companies-more/{key}.json', {})
        full = buckets[key].get(slug)
        if not full or not seo.public_record(full):
            continue
        sources = [s for s in full.get('sources', []) if s.get('name') and seo.absolute_http(s.get('url'))]
        if len(seo.plain(full.get('description')).split()) < 12 or not sources or not full.get('name'):
            continue
        cc = (full.get('cc') or names.get(full.get('country')) or '').lower()
        path = '/company?c=' + slug
        manifest[slug] = {'path': path, 'label': full['name'], 'record': {key: full.get(key) for key in ('name', 'description', 'hq', 'sector', 'sources')}}
        if cc in country_names:
            manifest[slug]['country'] = {'path': '/countries/' + cc, 'label': country_names[cc] + ' economic indicators'}
        result.append((path, full['name']))
        checked = [value for value in (full.get('updated_at'), *(s.get('checked_at') for s in sources)) if value]
        if checked:
            dates[path] = seo_sitemap.latest(*checked)
    shards = defaultdict(dict)
    for company in load(site, 'data/companies.json', {}).get('companies', []):
        slug = company.get('slug', '')
        if seo.SLUG.fullmatch(slug) and (site / f'companies/{slug}.html').is_file():
            key = slug[0] if slug[0].isalpha() else '_'
            shards[key][slug] = {'redirect': '/companies/' + slug}
    for slug, entry in manifest.items():
        key = slug[0] if slug[0].isalpha() else '_'
        shards[key][slug] = entry
    for key, entries in shards.items():
        seo.write(site / f'assets/seo-companies/{key}.json', json.dumps(entries, ensure_ascii=False, separators=(',', ':')))
    seo.write(site / 'assets/seo-companies.json', json.dumps({'shards': sorted(shards), 'count': len(manifest)}))
    if result:
        # Bounded collection pages prevent a 7,000-link directory and avoid per-company HTML files.
        pages = []
        ordered = sorted(result, key=lambda x: (x[1].casefold(), x[0]))
        template = seo.read(site / 'about.html')
        for at in range(0, len(ordered), 100):
            number = at // 100 + 1
            path = f'/companies/directory-{number}'
            pages.append((path, f'Company directory — page {number}'))
        for i, (path, title) in enumerate(pages):
            body = seo.links(ordered[i * 100:(i + 1) * 100])
            body += '<nav aria-label="Company directory pages">' + seo.links(pages[max(0, i - 1):i + 2]) + '</nav>'
            body += '<p>' + seo.link('/companies', 'Companies') + '</p>'
            render(site, template, path, title, 'Browse source-backed company descriptions and profiles by name.', body,
                   {'@type': 'CollectionPage', 'name': title, 'url': seo.canonical(path)})
            listed = [dates[p] for p, _ in ordered[i * 100:(i + 1) * 100] if dates.get(p)]
            if listed:
                dates[path] = seo_sitemap.latest(*listed)
        for file in ('companies.html', 'companies/index.html'):
            target = site / file
            if target.is_file():
                source = seo.read(target)
                # Append through the same insertion block as baseline profiles.
                source = source.replace('<!-- /seo-links -->', seo.directory('Expanded company directory', pages) + '<!-- /seo-links -->')
                seo.write(target, source)
        result.extend(pages)
    return result


def projects(site, template, country_names, companies, dates=None):
    dates = {} if dates is None else dates
    data = load(site, 'assets/globe/projects-invest.json', {})
    if data.get('schema') != 'investedia.projects.invest.v1':
        return [], {}, {}
    company_names = defaultdict(list)
    for path, name in companies:
        company_names[name.casefold()].append((path, name))
    rows, by_country, by_company = [], defaultdict(list), defaultdict(list)
    for project in data.get('projects', []):
        source = project.get('source') or {}
        exposures = [e for e in project.get('exposures', []) if seo.public_record(e) and e.get('verification', {}).get('verified_at')
                     and e.get('verification', {}).get('link') and not e.get('verification', {}).get('internal_only')]
        project_id = project.get('id', '')
        if (not seo.public_record(project) or not project.get('name') or not exposures
                or not seo.public_record(source) or not source.get('name') or not seo.absolute_http(source.get('url'))
                or not re.fullmatch(r'[A-Za-z0-9:_-]+', project_id)):
            continue
        slug = re.sub(r'[^a-z0-9]+', '-', project_id.lower()).strip('-')
        path = '/projects/' + slug
        title = project['name'] + ' project intelligence'
        cc = (project.get('cc') or '').lower()
        body = '<p>' + seo.esc(', '.join(v for v in [project.get('technology') or project.get('kind'), project.get('country')] if v)) + '</p>'
        # Retain the source's stage qualification and reporting date verbatim.
        if project.get('stage_note'):
            body += '<p>' + seo.esc(project['stage_note']) + '</p>'
        if isinstance(project.get('mw'), (int, float)):
            body += '<p>Reported capacity: ' + seo.esc(project['mw']) + ' MW.</p>'
        body += '<p>Source: ' + seo.link(source['url'], source['name']) + '.</p>'
        body += '<h2>Reported company connections</h2>'
        evidence = set()
        for exposure in exposures:
            verification = exposure['verification']
            identity = verification.get('identity') or {}
            name = exposure.get('listed_name') or identity.get('legal_name') or ''
            body += '<h3>' + seo.esc(name) + '</h3><p>Connection checked ' + seo.esc(verification['verified_at']) + '.</p>'
            for item in verification['link']:
                if not seo.public_record(item) or not seo.absolute_http(item.get('url')) or not item.get('proves') or item['proves'] in evidence:
                    continue
                evidence.add(item['proves'])
                body += '<p>' + seo.esc(item['proves']) + ' ' + seo.link(item['url'], item.get('publisher') or 'Source') + '</p>'
            stake = verification.get('stake') or {}
            if stake.get('note'):
                body += '<p>' + seo.esc(stake['note']) + '</p>'
            # Match explicit company names. Bare cross-market tickers are ambiguous.
            company = exposure.get('company') or {}
            matches = company_names.get(company.get('name', '').casefold(), [])
            if len(matches) == 1:
                body += '<p>' + seo.link(*matches[0]) + '</p>'
                by_company[matches[0][0]].append((path, project['name']))
        if not evidence:
            continue
        if cc in country_names:
            body += '<p>' + seo.link('/countries/' + cc, country_names[cc] + ' economic indicators') + '</p>'
            by_country[cc].append((path, project['name']))
        body += '<p>' + seo.link('/assets/globe/app?mode=projects', 'Explore projects on the Globe') + ' · Not investment advice.</p>'
        description = seo.excerpt(f'{project["name"]}: {project.get("kind", "energy")} project in {project.get("country", "")}. Source-backed company connections and reported capacity.')
        render(site, template, path, title, description, body,
               {'@type': 'WebPage', 'name': title, 'description': description, 'url': seo.canonical(path),
                'citation': source['url']})
        rows.append((path, project['name']))
        # The page shows the dataset's reporting date and each connection's verification date.
        dates[path] = seo_sitemap.latest(data.get('as_of'), *(e['verification']['verified_at'] for e in exposures))
    # owner 3 Dec 2026: no standalone Projects page; the project pages stay and are listed in the sitemap
    return rows, by_country, by_company
