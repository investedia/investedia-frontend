"""Fill assets/research/private/ (git-ignored, never deployed) for the internal Historical Explorer preview.

Reads, never regenerates:
  * the historical drafts saved in the private docs repo
    (design/historical-evidence/claude-acquisition: checkpoint queue + phase1 polish overlay)
  * the market-reaction studies (Yahoo Finance closes, unlicensed) kept in the docs repo
    (design/historical-evidence/explorer-private/reaction.json)

Usage: python3 tools/research/prepare_private.py /path/to/investedia-investedia-docs [/path/to/phase3/corp/drafts.json]
Writes: assets/research/private/{drafts.json, drafts/<year>.json, reaction.json, manifest.json}
"""
import gzip, hashlib, html, json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets' / 'research' / 'private'


def company_pages():
    """Exact company names of existing company pages -> slug (from each page's <title>)."""
    names = {}
    for f in sorted((ROOT / 'companies').glob('*.html')):
        m = re.search(r'<title>(.*?): company profile', f.read_text(encoding='utf-8', errors='ignore'))
        if m:
            names[html.unescape(m.group(1)).strip()] = f.stem
    return names


# Also names shared by different companies in different countries (e.g. Tanzania's vs Ghana's development bank).
GENERIC = {'Agricultural Development Bank', 'Fidelity Bank', 'Compass', 'Kingdom', 'Partners', 'Equatorial', 'Express', 'Southern', 'National', 'Capital', 'General', 'United', 'Global'}


def name_pattern(pages, corpus):
    """One alternation of exact full company names (longest first). Skipped as too ambiguous: short or all-caps names,
    and one-word names that are ordinary words (listed in GENERIC, or used in lower case anywhere in the draft text)."""
    def ok(n):
        if len(n) < 5 or (n.isupper() and len(n) < 6):
            return False
        if n in GENERIC:
            return False
        if ' ' not in n and ( re.search(r'(?<![\w-])' + re.escape(n.lower()) + r'(?![\w-])', corpus)):
            return False
        return True
    names = sorted(filter(ok, pages), key=len, reverse=True)
    return re.compile(r'(?<![\w-])(' + '|'.join(map(re.escape, names)) + r')(?![\w-])')


def company_links(title, linked, pages, pattern):
    out, seen = [], set()
    for c in linked:  # hand-checked Wikidata matches from phase 1
        out.append({'name': c['name'], 'slug': pages.get(c['name']), 'how': 'Checked company match'})
        seen.add(c['name'])
    for m in pattern.finditer(title):  # exact full company name in the headline only
        name = m.group(1)
        if name not in seen:
            out.append({'name': name, 'slug': pages[name], 'how': 'Named in the headline'})
            seen.add(name)
    return out


def main(docs):
    acq = pathlib.Path(docs) / 'design' / 'historical-evidence' / 'claude-acquisition'
    rows = [json.loads(line) for line in gzip.open(acq / 'checkpoint' / 'queue.jsonl.gz', 'rt', encoding='utf-8')]
    overlay = json.loads((acq / 'phase1' / 'overlay.json').read_text(encoding='utf-8'))
    # Phase 2 (3 Dec 2026): deterministic corrections, shortened headlines, pin kinds and the QA ready list, when present
    p2 = acq / 'phase2'
    load = lambda n: json.loads((p2 / n).read_text(encoding='utf-8')) if (p2 / n).exists() else None
    corr, heads, kinds, qa = load('corrections.json'), load('headlines.json'), load('loc-kinds.json'), load('qa-report.json')
    for i, c in ((corr or {}).get('corrections') or {}).items():
        if i in overlay: overlay[i] = {**overlay[i], **{k: v for k, v in c.items() if k != 'original'}}
    for i, h in ((heads or {}).get('headlines') or {}).items():
        if i in overlay: overlay[i] = {**overlay[i], 'headline': h['headline'], 'original_headline': overlay[i].get('original_headline') or h['original']}
    kinds = (kinds or {}).get('kinds') or {}
    # licensed figures behind currency and commodity drafts (BIS exchange rates, World Bank Pink Sheet; reuse approved with attribution)
    series = {}
    for rel in ('fx/packet-fx.json', 'commodities/packet-cmo.json'):
        f = acq / rel
        if not f.exists(): continue
        def walk(x):
            if isinstance(x, list):
                for y in x: walk(y)
            elif isinstance(x, dict):
                if x.get('event_id') and x.get('series'):
                    ok = [{'m': s.get('measure', ''), 'q': s.get('quote') or s.get('unit', ''), 'v': s['values'], 'src': s.get('source', ''), 'u': s.get('url', ''),
                           'basis': (s.get('rights') or {}).get('basis', '')} for s in x['series']
                          if isinstance(s, dict) and (s.get('rights') or {}).get('reuse') == 'approved' and s.get('values') and str(s.get('url', '')).startswith('https://')]
                    if ok: series[x['event_id']] = ok
                else:
                    for v in x.values():
                        if isinstance(v, (list, dict)): walk(v)
        walk(json.loads(f.read_text(encoding='utf-8')))
    review = set()
    if qa:
        d = qa['details']
        for k in ('no_map_location', 'hedged_language_review', 'not_polished', 'redundant_commodity_series', 'invalid_country_code'): review |= {x if isinstance(x, str) else x[0] for x in d.get(k, [])}
        review |= {x[1] for x in d.get('near_duplicate_same_day_country', [])}
        review |= {x[0] for x in ((heads or {}).get('still_long') or [])} | set((heads or {}).get('french_title_review') or [])
    linked = json.loads((acq / 'phase1' / 'company-links.json').read_text(encoding='utf-8'))
    pages = company_pages()
    corpus = ' '.join(' '.join(o['paragraphs']) for o in overlay.values())
    pattern = name_pattern(pages, corpus)
    index, text, unpolished = [], {}, 0
    for event_id, state, _reason, payload in rows:
        if state != 'accepted':
            continue
        a = json.loads(payload)
        o = overlay.get(event_id)
        if o is None:  # accepted but never polished: use the stored draft unchanged
            unpolished += 1
            date = re.search(r'(\d{4}-\d{2}-\d{2})$', event_id).group(1)
            o = {'headline': a['headline'], 'paragraphs': a['paragraphs'], 'date': date, 'type': 'geopolitics',
                 'family': a.get('kind', 'election'), 'countries': [], 'loc': None}
            if a.get('country_code') and len(a['country_code']) == 2:
                o['countries'] = [a['country_code']]
        sid = 'h' + hashlib.sha1(event_id.encode()).hexdigest()[:10]
        cos = company_links(o['headline'], linked.get(event_id, []), pages, pattern)
        index.append({'id': event_id, 'a': sid, 't': o['headline'], 'd': o['date'], 'ty': o['type'], 'f': o['family'],
                      'c': o.get('countries') or [], 'co': cos, 'loc': o.get('loc'), 'lk': kinds.get(event_id), 'r': 0 if event_id in review else 1})
        text.setdefault(o['date'][:4], {})[event_id] = {
            'p': o['paragraphs'],
            's': [{'n': r.get('source') or r.get('publisher') or '', 'u': r['url'],
                   'reuse': (r.get('rights') or {}).get('reuse') or ('licence: ' + r['license'] if r.get('license') else 'not recorded'),
                   'basis': (r.get('rights') or {}).get('basis') or ''} for r in a.get('source_refs', []) if str(r.get('url', '')).startswith('https://')],
            'oh': o.get('original_headline'), 'data': series.get(event_id) or []}
    # Phase 3 corporate history (SEC, CVM): results, acquisitions, IPOs, bankruptcies/restructurings, expansions. 'held' drafts stay out.
    corp_f = pathlib.Path(CORP) if CORP else acq / 'phase3' / 'corp' / 'drafts.json'
    per_co = {}
    _sf = corp_f.parent / 'series.json'; SER = json.loads(_sf.read_text(encoding='utf-8')) if _sf.exists() else {}
    if corp_f.exists():
        for a in json.loads(corp_f.read_text(encoding='utf-8')):
            v = a['verification']
            if v['status'] == 'held': continue
            co = a['company']; slug = co.get('slug') if co.get('page') else None
            index.append({'id': a['event_id'], 'a': 'h' + hashlib.sha1(a['event_id'].encode()).hexdigest()[:10], 't': a['headline'], 'd': a['date'], 'ty': 'companies', 'f': a['family'], 's': a.get('sector'),
                          'c': a.get('countries') or [], 'co': [{'name': co.get('name') or a['headline'].split(' ')[0], 'slug': slug, 'how': 'Verified identifier (' + ', '.join(k.upper() for k in ('cik', 'cnpj', 'lei') if a['ids'].get(k)) + ')'}],
                          'loc': {**(a.get('loc') or {}), 'country': (a.get('countries') or [''])[0], 'region': a.get('region')} if a.get('loc') else None, 'lk': a.get('loc_kind'), 'r': 1 if v['status'] == 'verified' else 0})
            text.setdefault(a['date'][:4], {})[a['event_id']] = {
                'p': a['paragraphs'], 'oh': None, 'data': [],
                's': [{'n': r['source'], 'u': r['url'], 'reuse': (r.get('rights') or {}).get('reuse', ''), 'basis': (r.get('rights') or {}).get('basis', '')} for r in a['source_refs'] if str(r.get('url', '')).startswith('https://')],
                'dates': {k: x for k, x in (a.get('dates') or {}).items() if x}, 'ids': {k: x for k, x in a['ids'].items() if x and k in ('cik', 'cnpj', 'lei', 'ticker', 'registry_id')},
                'v': {'label': v['label'], 'note': '; '.join(r.replace('_', ' ') for r in v['reasons'])}}
            if a['family'] in ('earnings', 'dividend', 'buyback') and SER.get(co.get('slug')):
                fg = a.get('fig') or {}; pe = (a.get('figures') or {}).get('period_end')
                text[a['date'][:4]][a['event_id']]['ser'] = {**SER[co['slug']], 'fy': None if fg.get('quarterly') else (fg.get('fy') or (pe or '')[:4]), 'qend': pe if fg.get('quarterly') else None,
                                                             'tab': {'dividend': 'dps', 'buyback': 'bb'}.get(a['family'], 'rev')}
            if slug:
                e = {'id': a['event_id'], 'd': a['date'], 'f': a['family'], 't': a['headline'], 'v': v['status'] == 'verified'}
                if a.get('fig'): e['fig'] = a['fig']
                per_co.setdefault(slug, []).append(e)
    (OUT / 'corp').mkdir(parents=True, exist_ok=True)
    sf = corp_f.parent / 'series.json'; series = json.loads(sf.read_text(encoding='utf-8')) if sf.exists() else {}
    for slug, evs in per_co.items():
        (OUT / 'corp' / f'{slug}.json').write_text(json.dumps({'slug': slug, 'status': 'unpublished drafts', 'events': evs, 'series': series.get(slug)}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    index.sort(key=lambda x: (x['d'], x['id']))
    (OUT / 'drafts').mkdir(parents=True, exist_ok=True)
    (OUT / 'drafts.json').write_text(json.dumps({'status': 'unpublished drafts awaiting owner approval', 'events': index}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    for year, items in text.items():
        (OUT / 'drafts' / f'{year}.json').write_text(json.dumps(items, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    reaction = pathlib.Path(docs) / 'design' / 'historical-evidence' / 'explorer-private' / 'reaction.json'
    has_reaction = reaction.exists()
    if has_reaction:
        (OUT / 'reaction.json').write_bytes(reaction.read_bytes())
    manifest = {'drafts': len(index), 'ready': sum(x['r'] for x in index), 'needs_review': sum(1 - x['r'] for x in index), 'phase2': qa is not None, 'with_verified_data': sum(1 for i in series if any(x['id'] == i for x in index)), 'unpolished': unpolished, 'years': sorted(text),
                'with_company_page': sum(1 for x in index if any(c['slug'] for c in x['co'])),
                'with_country': sum(1 for x in index if x['c']), 'reaction': has_reaction, 'corporate': sum(1 for x in index if x['id'].startswith(('sec-', 'cvm-'))), 'company_timelines': len(per_co)}
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=1), encoding='utf-8')
    print(json.dumps(manifest))


if __name__ == '__main__':
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    CORP = sys.argv[2] if len(sys.argv) == 3 else None  # optional: phase-3 corporate drafts.json from another checkout
    main(sys.argv[1])
