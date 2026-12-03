"""Photo licence repair (P25, owner 3 Dec 2026). Changes data files; re-runnable.
1. assets/globe/photos/index.json: every pool entry whose source_url is a pixabay.com photo page gets source, license and
   license_url (Pixabay Content License). Entries with any other or no source are removed from the pool (origin unverified).
2. Every article photo record (dicts with "file": "photos/...") in assets/globe/**/*.json that points to a file missing on
   disk, or lacks a verifiable Pixabay source, is replaced with an on-disk pool photo of the same topic, with full credit.
   If the topic has no usable photo the record is dropped, and the page uses its built-in non-photo cover.
Run: python3 tools/licensing/repair_photos.py"""
import json, re, zlib
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
G = ROOT / 'assets/globe'
LIC = {'source': 'Pixabay', 'license': 'Pixabay Content License', 'license_url': 'https://pixabay.com/service/license-summary/'}
PIX = re.compile(r'^https://pixabay\.com/(photos|illustrations|vectors)/[^/]+-\d+/?$')

def main():
    on = {'photos/' + p.name for p in (G / 'photos').glob('*') if p.is_file()}
    idx_p = G / 'photos/index.json'
    idx = json.loads(idx_p.read_text(encoding='utf-8'))
    dropped_pool = 0
    for topic, rows in idx.items():
        if topic.startswith('_'):
            continue  # bookkeeping keys
        keep = []
        for r in rows:
            if PIX.match(r.get('source_url') or '') and r.get('credit') and r.get('file') in on:
                r.update(LIC); keep.append(r)
            else:
                dropped_pool += 1
        idx[topic] = keep
    idx_p.write_text(json.dumps(idx, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    pool = {t: rs for t, rs in idx.items() if rs and not t.startswith('_')}
    stats = {'replaced': 0, 'dropped': 0, 'files': 0}

    def topic_of(r):
        alt = re.sub(r'\s*\(illustration\)$', '', r.get('alt') or '')
        if alt in pool:
            return alt
        stem = re.sub(r'-\d+\.\w+$', '', Path(r['file']).name).replace('-', ' ')
        return stem if stem in pool else None

    def fix(x):
        if isinstance(x, list):
            out = []
            for y in x:
                if isinstance(y, dict) and isinstance(y.get('file'), str) and y['file'].startswith('photos/') and not ok(y):
                    t = topic_of(y)
                    if t:
                        rs = pool[t]; new = dict(rs[zlib.crc32(y['file'].encode()) % len(rs)])
                        new['alt'] = (new.get('alt') or t) + ' (illustration)'
                        if 'kind' in y: new['kind'] = y['kind']
                        out.append(new); stats['replaced'] += 1
                    else:
                        stats['dropped'] += 1
                    continue
                out.append(fix(y))
            return out
        if isinstance(x, dict):
            for k, v in list(x.items()):
                if isinstance(v, dict) and isinstance(v.get('file'), str) and v['file'].startswith('photos/') and not ok(v):
                    t = topic_of(v)
                    if t:
                        rs = pool[t]; new = dict(rs[zlib.crc32(v['file'].encode()) % len(rs)])
                        new['alt'] = (new.get('alt') or t) + ' (illustration)'
                        if 'kind' in v: new['kind'] = v['kind']
                        x[k] = new; stats['replaced'] += 1
                    else:
                        x.pop(k); stats['dropped'] += 1
                else:
                    x[k] = fix(v)
        return x

    def ok(r):
        return r['file'] in on and PIX.match(r.get('source_url') or '') and r.get('credit') and (r.get('license') or r.get('licence'))

    for p in G.rglob('*.json'):
        if p == idx_p:
            continue
        raw = p.read_text(encoding='utf-8')
        if '"photos/' not in raw:
            continue
        before = dict(stats)
        new = fix(json.loads(raw))
        if stats != before:
            compact = '\n' not in raw.strip()
            p.write_text(json.dumps(new, ensure_ascii=False, separators=(',', ':')) if compact else json.dumps(new, ensure_ascii=False, indent=1), encoding='utf-8')
            stats['files'] += 1
    print(json.dumps({'pool_entries_removed': dropped_pool, **stats}))

if __name__ == '__main__':
    main()
