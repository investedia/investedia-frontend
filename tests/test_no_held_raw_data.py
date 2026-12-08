"""Licence-held data must never be committed to this public repository (owner, 4 Dec 2026).

Checks every tracked file under data/ and docs/data/ (data/releases holds the hold lists themselves)
for licence-held article draft ids, held indicator series and held raw datasets such as INEGI DENUE.
Private copies live in the private docs repo under private-holds/.
"""
import json, os, re, subprocess, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOLDS = json.load(open(os.path.join(ROOT, 'data/releases/licence-holds.json')))
STRINGS = re.compile(r'"([^"\\\\]{4,90})"')
HELD_FILE_PATTERNS = ('denue', 'inegi')  # raw datasets on hold (ledger: facilities/inegi-denue-mexico)


def tracked(*prefixes):
    out = subprocess.run(['git', 'ls-files', '--', *prefixes], cwd=ROOT, capture_output=True, text=True).stdout
    return [p for p in out.splitlines() if not p.startswith('data/releases/') and not p.startswith('docs/data/releases/')]


class NoHeldRawData(unittest.TestCase):
    def test_no_held_raw_dataset_files(self):
        bad = [p for p in tracked('data', 'docs/data') if any(k in p.lower() for k in HELD_FILE_PATTERNS)]
        self.assertEqual(bad, [], 'licence-held raw dataset committed')

    def test_no_held_drafts_or_series_in_raw_data(self):
        held_ids, held_series = set(HOLDS['held_draft_ids']), HOLDS['held_series']
        bad = []
        for p in tracked('data', 'docs/data'):
            if not p.endswith('.json'):
                continue
            try:
                s = open(os.path.join(ROOT, p), encoding='utf-8').read()
            except (FileNotFoundError, UnicodeDecodeError):
                continue
            if STRINGS.findall(s) and (held_ids | set(held_series)).intersection(STRINGS.findall(s)):
                bad.append(p)
        self.assertEqual(bad, [], 'licence-held records committed')


if __name__ == '__main__':
    unittest.main()
