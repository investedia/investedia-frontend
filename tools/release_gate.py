"""Release gate for data batches (historical articles, company registry, facilities).

    python tools/release_gate.py check [SITE_DIR]      validate the ledger; with SITE_DIR also the collected deploy
    python tools/release_gate.py status                one line per batch
    python tools/release_gate.py publish BATCH --by NAME [--date YYYY-MM-DD]
    python tools/release_gate.py rollback BATCH --reason TEXT

Rules (fail = non-zero exit, the deploy stops):
- a held batch can never be approved or published; published batches name who approved them and when;
- the collected site stays under the Cloudflare file budget, and each dataset under its own budget;
- raw data folders (unreviewed records, private sources) are never in the collected site;
- inside a dataset's public folder, every record that carries "published" must be true and every record that
  carries "batch" must belong to a published batch (so a rolled-back batch disappears on the next deploy).
Rollback = `rollback BATCH`, then the dataset owner's bundler rebuilds without it, then deploy (about 5 minutes).
"""
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join(ROOT, 'data', 'releases', 'ledger.json')
LICENCE_HOLDS = Path(LEDGER).with_name('licence-holds.json')
HISTORY_ID = re.compile(rb'\bh[0-9a-f]{10}\b')
STATUSES = {'held', 'pending_review', 'approved', 'published', 'rolled_back'}


def load(path=LEDGER):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def save(ledger, path=LEDGER):
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(ledger, f, ensure_ascii=False, indent=2)
        f.write('\n')


def ledger_errors(ledger):
    errors, seen = [], set()
    datasets = ledger.get('datasets', {})
    for b in ledger.get('batches', []):
        bid, st = b.get('id'), b.get('status')
        if not bid or bid in seen:
            errors.append(f'batch id missing or duplicated: {bid!r}')
        seen.add(bid)
        if st not in STATUSES:
            errors.append(f'{bid}: unknown status {st!r}')
        if b.get('dataset') not in datasets:
            errors.append(f'{bid}: unknown dataset {b.get("dataset")!r}')
        if b.get('hold') and st in ('approved', 'published'):
            errors.append(f'{bid}: on hold ({b["hold"]}) but marked {st}')
        if st == 'published' and not (b.get('approved_by') and b.get('approved_at')):
            errors.append(f'{bid}: published without approved_by / approved_at')
    return errors


def _records(node):
    if isinstance(node, dict):
        yield node
        for v in node.values():
            yield from _records(v)
    elif isinstance(node, list):
        for v in node:
            yield from _records(v)


def load_licence_holds():
    return load(LICENCE_HOLDS) if LICENCE_HOLDS.is_file() else {}


def held_history_ids(holds):
    # Historical IDs in the release and its lookup indexes are derived from the source draft ID.
    return {'h' + hashlib.sha1(draft_id.encode()).hexdigest()[:10]
            for draft_id in holds.get('held_draft_ids', {})}


def site_errors(ledger, site, licence_holds=None, allow_pending=False):
    errors = []
    files = [os.path.normpath(os.path.join(d, f)) for d, _, fs in os.walk(site) for f in fs]
    budget = ledger.get('file_budget', 19000)
    if len(files) > budget:
        errors.append(f'site has {len(files)} files, budget {budget} (Cloudflare limit 20,000)')
    for raw in ledger.get('raw_paths_never_deployed', []):
        if os.path.exists(os.path.join(site, raw)):
            errors.append(f'raw data folder must not be deployed: {raw}')
    holds = licence_holds or {}
    held_ids = {article_id.encode() for article_id in held_history_ids(holds)}
    held_drafts = set(holds.get('held_draft_ids', {}))
    held_series = set(holds.get('held_series', []))
    if held_ids:
        # The unified Library can add new public derivatives outside assets/history.
        for file in files:
            if not file.endswith(('.html', '.json', '.js', '.xml', '.mjs', '.csv', '.jsonl', '.ndjson')):
                continue
            if any(match.group() in held_ids for match in HISTORY_ID.finditer(Path(file).read_bytes())):
                errors.append(f'{os.path.relpath(file, site)}: contains a licence-held history ID')
    live = {b['id'] for b in ledger['batches'] if b.get('status') == 'published'
            or (allow_pending and b.get('status') == 'pending_review')}  # --allow-pending: protected preview only
    for name, ds in ledger.get('datasets', {}).items():
        folder = os.path.normpath(os.path.join(site, *ds['public_path'].split('/')))
        if not os.path.isdir(folder):
            continue
        mine = [p for p in files if p.startswith(folder + os.sep)]
        if len(mine) > ds.get('file_budget', 10 ** 9):
            errors.append(f'{name}: {len(mine)} files, budget {ds["file_budget"]}')
        for p in mine:
            if not p.endswith('.json'):
                continue
            try:
                with open(p, encoding='utf-8') as f:
                    data = json.load(f)
            except ValueError as exc:
                errors.append(f'{os.path.relpath(p, site)}: not valid JSON ({exc})')
                continue
            for r in _records(data):
                if name == 'historical-articles':
                    if r.get('draft_id') in held_drafts:
                        errors.append(f'{os.path.relpath(p, site)}: contains a licence-held history draft')
                        break
                    if r.get('indicator') in held_series:
                        errors.append(f'{os.path.relpath(p, site)}: contains a licence-held historical series')
                        break
                if r.get('published') is False and not allow_pending:
                    errors.append(f'{os.path.relpath(p, site)}: unpublished record {r.get("id", "?")}')
                    break
                if 'batch' in r and r['batch'] not in live:
                    errors.append(f'{os.path.relpath(p, site)}: record {r.get("id", "?")} from batch {r["batch"]} that is not published')
                    break
    return errors


def find(ledger, bid):
    for b in ledger['batches']:
        if b['id'] == bid:
            return b
    raise SystemExit(f'unknown batch {bid}')


def main(argv):
    if not argv or argv[0] not in ('check', 'status', 'publish', 'rollback'):
        print(__doc__)
        return 2
    ledger, cmd = load(), argv[0]
    if cmd == 'status':
        for b in ledger['batches']:
            print(f"{b['status']:<15} {b['id']:<42} {b.get('count', ''):>6}  {b.get('hold') or b.get('label') or ''}")
        return 0
    if cmd == 'check':
        errs = ledger_errors(ledger) + (site_errors(ledger, argv[1], load_licence_holds(), '--allow-pending' in argv) if len(argv) > 1 else [])
        for e in errs:
            print('FAIL', e)
        n = {s: sum(b['status'] == s for b in ledger['batches']) for s in sorted(STATUSES)}
        print('release gate:', 'FAILED' if errs else 'ok', n)
        return 1 if errs else 0
    b = find(ledger, argv[1])
    opts = dict(zip(argv[2::2], argv[3::2]))
    if cmd == 'publish':
        if b.get('hold'):
            raise SystemExit(f'{b["id"]} is on hold: {b["hold"]}')
        if not opts.get('--by'):
            raise SystemExit('publish needs --by "<who approved>" (the owner)')
        b.update(status='published', approved_by=opts['--by'],
                 approved_at=opts.get('--date') or datetime.date.today().isoformat())
        b.pop('rolled_back_reason', None)
    else:
        if not opts.get('--reason'):
            raise SystemExit('rollback needs --reason "<why>"')
        b.update(status='rolled_back', rolled_back_reason=opts['--reason'],
                 rolled_back_at=datetime.date.today().isoformat())
    errs = ledger_errors(ledger)
    if errs:
        raise SystemExit('; '.join(errs))
    save(ledger)
    print(f'{b["id"]} -> {b["status"]}. Next: rebuild the dataset bundle, commit, deploy.')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
