"""Record Wikimedia Commons licences for company logos whose Commons file is known (data/companies.json logo_source)
but whose licence was not recorded. Adds them to assets/logos/credits.json, keyed by the logo file stem (P25, 3 Dec 2026).
Only free licences / public domain are recorded; anything else is reported and left out (the logo is then held)."""
import json, re, time, urllib.error, urllib.parse, urllib.request
from datetime import date
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
CRED = ROOT / 'assets/logos/credits.json'
API = 'https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=extmetadata&format=json&titles='
FREE = re.compile(r'public domain|^pd|cc0|cc[- ]by|gfdl|mit|apache', re.I)

def meta_batch(titles):
    """{normalised title: extmetadata} for up to 50 titles in one request, with polite retries."""
    url = API + urllib.parse.quote('|'.join(titles))
    for i in range(5):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'InvestediaLicensingAudit/1.0 (licence check)'})
            q = json.load(urllib.request.urlopen(req, timeout=30))['query']
            norm = {n['to']: n['from'] for n in q.get('normalized', [])}
            return {norm.get(p['title'], p['title']): (p.get('imageinfo') or [{}])[0].get('extmetadata') or {} for p in q['pages'].values()}
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(10 * (i + 1))
    raise SystemExit('Commons kept answering 429; try later')

def main():
    cred = json.loads(CRED.read_text(encoding='utf-8'))
    comp = json.loads((ROOT / 'data/companies.json').read_text(encoding='utf-8'))
    rows = comp if isinstance(comp, list) else (comp.get('companies') or list(comp.values()))
    added, rejected, todo = 0, [], []
    for r in rows:
        src = r.get('logo_source') if isinstance(r, dict) else None
        if not (isinstance(src, dict) and 'commons.wikimedia.org/wiki/File:' in src.get('url', '')):
            continue
        stem = Path(str(r['logo'])).stem
        if stem in cred:
            continue
        todo.append((r, src, stem, urllib.parse.unquote(src['url'].split('/wiki/', 1)[1]).replace('_', ' ')))
    metas = {}
    for i in range(0, len(todo), 40):
        metas.update(meta_batch([t[3] for t in todo[i:i + 40]]))
        time.sleep(2)
    for r, src, stem, title in todo:
        m = metas.get(title, {})
        lic = re.sub('<[^>]+>', '', (m.get('LicenseShortName') or {}).get('value', '')).strip()
        if not lic or not FREE.search(lic):
            rejected.append((stem, lic or 'no licence metadata'))
            continue
        author = re.sub('<[^>]+>', '', (m.get('Artist') or {}).get('value', '')).strip() or r.get('name') or stem
        cred[stem] = {'author': author[:200], 'company': r.get('name') or stem, 'file': src['url'], 'licence': lic,
                      'retrieved': date.today().isoformat()}
        added += 1
    CRED.write_text(json.dumps(cred, indent=1, ensure_ascii=False, sort_keys=True) + '\n', encoding='utf-8')
    print(json.dumps({'added': added, 'rejected': rejected}, indent=1))

if __name__ == '__main__':
    main()
