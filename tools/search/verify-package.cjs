const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv[2]);
const read = file => JSON.parse(fs.readFileSync(path.join(root, 'assets/search', file)));
(async () => {
  const manifest = read('manifest.json');
  for (const file of Object.values(manifest.files)) assert.ok(fs.existsSync(path.join(root,'assets/search',file)), file);
  require(path.join(root,'assets/search-core.js'));
  const engine = InvSearchCore.create(manifest, read);
  for (const [q, category, expected] of [['ASML.AS','companies','company:asml'],['NL0010273215','companies','company:asml'],['XAMS','exchanges','exchange:XAMS']]) {
    const {results} = await engine.search(q,{category});
    assert.equal(results[0]?.id,expected,q);
  }
  for(const file of ['index.html','assets/globe/app.html','assets/peek.js','assets/globe-discovery.js','assets/search-client.js','assets/search-worker.js']) assert.ok(fs.existsSync(path.join(root,file)),file);
  console.log('Packaged search passed:', manifest.count, 'records including',manifest.categories.exchanges,'exchanges');
})().catch(error => { console.error(error); process.exitCode = 1; });
