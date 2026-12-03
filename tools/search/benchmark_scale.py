"""Synthetic load test derived from published records; never writes public assets."""
import json, pathlib, subprocess, sys
from build_index import collect, build_rows, ROOT

def main():
    out = ROOT / '.local/search-scale'
    out.mkdir(parents=True, exist_ok=True)
    seed, aliases = collect()
    articles = [r for r in seed if r['category'] == 'articles']
    cases = json.loads((ROOT/'tests/fixtures/search-queries.json').read_text())
    # Identical representative queries at every size; artificial IDs only for load.
    cases = cases[::5]
    fixture = out/'cases.json'; fixture.write_text(json.dumps(cases))
    for n in [150000, 250000, 500000]:
        rows = list(seed)
        for i in range(n-len(rows)):
            r = articles[i % len(articles)]
            rows.append(dict(r, id=f'loadtest:{i:07d}:{r["id"]}'))
        dest = out/str(n)
        build_rows(rows, aliases, output=dest)
        subprocess.run(['node', str(ROOT/'tools/search/benchmark.mjs'), str(dest), str(out/f'{n}.json'), str(fixture), '--load-test'], check=True)
if __name__ == '__main__': main()
