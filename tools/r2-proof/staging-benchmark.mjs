import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { collectArchive } from './archive.mjs';
import { packObjects, memoryRange, readMember } from './packs.mjs';
import { cellAt } from './layouts.mjs';
import '../../assets/js/search-core.js';

const site = resolve(process.argv[2] || '.local/r2b-collected-verify');
const output = resolve(process.argv[3] || '.local/r2-proof');
await mkdir(output, { recursive: true });
const raw = path => readFile(join(site, path));
const json = async path => JSON.parse(await raw(path));
const MAX = 16 * 1024 * 1024;
const searchRoot = 'assets/search/';
const facilityRoot = 'assets/facilities/';
const searchManifest = await json(searchRoot + 'manifest.json');
const facilities = await json(facilityRoot + 'index.json');
const suites = {
  archive: await collectArchive(site),
  search: Object.values(searchManifest.files).map(path => searchRoot + path),
  facilities: [...Object.values(facilities.tiles).flat(), ...Object.values(facilities.clusters)]
    .map(path => facilityRoot + path),
};
const packageStats = {};
const layouts = {};
for (const [name, paths] of Object.entries(suites)) {
  const layout = layouts[name] = await packObjects(paths, raw, MAX);
  const range = memoryRange(layout.packs);
  for (const path of paths) {
    assert.deepEqual(await readMember(layout.entries, path, range), await raw(path), path);
  }
  packageStats[name] = {
    members: layout.entries.size, packs: layout.packs.size,
    maxBytes: Math.max(...[...layout.packs.values()].map(pack => pack.length)),
    rawBytes: [...layout.packs.values()].reduce((sum, pack) => sum + pack.length, 0),
    manifestGzipBytes: gzipSync(JSON.stringify(Object.fromEntries(layout.entries))).length,
  };
}
const baseline = InvSearchCore.create(searchManifest, name => json(searchRoot + name));
const packed = InvSearchCore.create(searchManifest, async name =>
  JSON.parse(await readMember(layouts.search.entries, searchRoot + name, memoryRange(layouts.search.packs))));
const cases = JSON.parse(await readFile(new URL('../../tests/fixtures/search-queries.json', import.meta.url), 'utf8'));
const rankings = [];
for (const fixture of cases) {
  const { query, options } = fixture;
  const expected = await baseline.search(query, { limit: 10, ...options });
  const actual = await packed.search(query, { limit: 10, ...options });
  assert.deepEqual(actual, expected, JSON.stringify(fixture));
  const match = row => (!fixture.id || row.id === fixture.id)
    && (!fixture.category || row.category === fixture.category)
    && (!fixture.title || new RegExp(fixture.title, 'i').test(row.title))
    && (!fixture.year || row.date.startsWith(fixture.year));
  const rank = fixture.empty ? Number(actual.total === 0) : actual.results.findIndex(match) + 1;
  rankings.push({ query, rank, total: actual.total });
}
const level = await json(facilityRoot + facilities.clusters[2]);
const density = new Map();
for (const [lat, lon, n] of level.rows) {
  const key = cellAt(lat, lon);
  density.set(key, (density.get(key) || 0) + n);
}
const densest = [...density].sort((a,b) => b[1] - a[1])[0];
const report = { packageStats, rankParity: rankings.length, expectedTop5: rankings.filter(row => row.rank > 0 && row.rank <= 5).length, rankings, densest };
await writeFile(join(output, 'staging-benchmark.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ packageStats, rankParity: report.rankParity, expectedTop5: report.expectedTop5, densest }));
