"""Licensing audit of published photos and logos (P25, 3 Dec 2026). Read-only: prints a JSON summary, changes nothing.

Photos: every image record found in assets/globe/**/*.json (dicts with a "file" under photos/), checked for credit,
licence and source link, compared with the files on disk. Also flags any remote image URL (hotlinked publisher image).
Logos: every file in assets/logos/ and assets/logos/co/, matched to a recorded source (credits.json, data/companies.json
logo_source, the self-hosted icon sets named in assets/js/ui.js), else "unknown".
Usage: python3 tools/licensing/audit_media.py [--list-unknown]
"""
import collections
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
G = ROOT / 'assets/globe'


def walk(x, found, remote):
    if isinstance(x, dict):
        f = x.get('file')
        if isinstance(f, str) and f.startswith('photos/'):
            found.setdefault(f, x)
        for k, v in x.items():
            if k in ('image', 'img', 'photo', 'thumb', 'og_image') and isinstance(v, str) and re.match(r'https?://', v):
                remote[re.sub(r'^https?://([^/]+).*', r'\1', v)] += 1
            walk(v, found, remote)
    elif isinstance(x, list):
        for v in x:
            walk(v, found, remote)


def photos():
    found, remote = {}, collections.Counter()
    for p in G.rglob('*.json'):
        try:
            walk(json.loads(p.read_text(encoding='utf-8')), found, remote)
        except Exception:
            continue
    on_disk = {'photos/' + p.name for p in (G / 'photos').glob('*') if p.is_file()}
    complete = {f for f, r in found.items() if r.get('credit') and (r.get('license') or r.get('licence')) and r.get('source_url')}
    by = collections.Counter(f"{r.get('source', '?')} / {r.get('license') or r.get('licence') or 'no licence'}" for r in found.values())
    return {'referenced': len(found), 'referenced_with_full_credit': len(complete),
            'referenced_missing_credit': sorted(set(found) - complete)[:50],
            'referenced_not_on_disk': len(set(found) - on_disk), 'on_disk': len(on_disk),
            'on_disk_never_referenced': len(on_disk - set(found)), 'by_source_licence': dict(by.most_common()),
            'remote_image_hosts': dict(remote.most_common(20))}


def logo_sets():
    src = (ROOT / 'assets/js/ui.js').read_text(encoding='utf-8')
    sets = {}
    for name in ('COIN', 'GLYPH', 'ICON'):
        m = re.search(r'const %s = new Set\(\[(.*?)\]\)' % name, src, re.S)
        sets[name] = set(re.findall(r"'([^']+)'", m.group(1))) if m else set()
    return sets


def logos(list_unknown=False):
    credits = json.loads((ROOT / 'assets/logos/credits.json').read_text(encoding='utf-8'))
    comp = json.loads((ROOT / 'data/companies.json').read_text(encoding='utf-8'))
    rows = comp if isinstance(comp, list) else (comp.get('companies') or list(comp.values()))
    by_file = {}
    for r in rows:
        if isinstance(r, dict) and r.get('logo'):
            by_file[Path(str(r['logo'])).name] = r.get('logo_source')
    sets = logo_sets()
    out = collections.Counter()
    unknown = []
    top = [p for p in (ROOT / 'assets/logos').glob('*') if p.is_file() and p.suffix in ('.svg', '.png')]
    for p in top:
        s = p.stem
        kind = ('coin set (CC0)' if s in sets['COIN'] else 'brand glyph (simple-icons CC0 / svgl MIT)' if s in sets['GLYPH']
                else 'company icon, source not recorded' if s in sets['ICON'] else 'unknown')
        out['ticker logos: ' + kind] += 1
        if kind.startswith(('company icon', 'unknown')):
            unknown.append(p.relative_to(ROOT).as_posix())
    for p in (ROOT / 'assets/logos/co').glob('*'):
        if not p.is_file():
            continue
        key = p.stem
        if key in credits:
            kind = 'Wikimedia Commons, credit + licence recorded'
        else:
            src = by_file.get(p.name)
            s = json.dumps(src).lower() if src else ''
            kind = ('Wikimedia Commons via Wikidata (licence not recorded)' if 'wikimedia' in s
                    else 'company website icon' if s else 'unknown')
        out['company logos: ' + kind] += 1
        if kind in ('unknown', 'company website icon'):
            unknown.append(p.relative_to(ROOT).as_posix())
    res = {'counts': dict(sorted(out.items())), 'needs_review': len(unknown)}
    if list_unknown:
        res['needs_review_files'] = sorted(unknown)
    return res


if __name__ == '__main__':
    print(json.dumps({'photos': photos(), 'logos': logos('--list-unknown' in sys.argv)}, indent=1, ensure_ascii=False))
