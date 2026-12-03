import sys,pathlib,json,subprocess,shutil
sys.path.insert(0,'.')
from tools.search import build_index as idx
rows,aliases=idx.collect()
for n in (150000,250000,500000,1000000):
 def collect(*args):
  return [dict(rows[i%len(rows)],id=rows[i%len(rows)]['id']+(f'~{i//len(rows)}' if i>=len(rows) else '')) for i in range(n)],aliases
 idx.collect=collect
 out=pathlib.Path('.local/scale-index')
 idx.build(out)
 # Identical implementation and fixture. Duplicate titles are for load testing only.
 subprocess.run(['node','tools/search/benchmark.mjs',str(out),f'.local/scale-{n}.json'],stdout=subprocess.DEVNULL)
 m=json.load(open(f'.local/scale-{n}.json'))['summary']
 print(n,*(round(m[k],3) for k in ('coldP50Ms','coldP95Ms','warmP95Ms','manifestParseAndReadMs','bytes')),flush=True)
 shutil.rmtree(out)
