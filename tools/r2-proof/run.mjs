import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { archiveStore, collectArchive } from './archive.mjs';
import { searchLayout, search, facilityLayout, transferStats } from './layouts.mjs';

const site = resolve(process.argv[2] || '.local/r2b-collected-verify');
const output = resolve(process.argv[3] || '.local/r2-proof');
const task = process.argv[4] || 'all';
const json = async file => JSON.parse(await readFile(file,'utf8'));
const request = path => new Request('https://investedia.com'+path);
const digest = value => createHash('sha256').update(value).digest('hex');
await mkdir(output,{recursive:true});
const report = {};

if(task==='archive'||task==='all'){
  const paths=await collectArchive(site);
  const bucket=await mkdtemp(join(output,'bucket-'));
  const store=archiveStore(bucket);
  const entries=await store.stage(site,'baseline',paths);
  await store.promote('baseline',null);
  const types=[['historicalBodies','/assets/history/articles/'],['legacyNews','/assets/globe/library-days/']];
  report.archive={};
  for(const [name,prefix] of types){
    const subset=paths.filter(path=>path.startsWith(prefix));
    for(const path of subset){
      const response=await store.serve(request(path));
      assert.equal(response.status,200,path);
      assert.equal(digest(Buffer.from(await response.arrayBuffer())),entries[path].hash,path);
    }
    report.archive[name]={paths:subset.length,bytes:subset.reduce((n,path)=>n+entries[path].bytes,0)};
    console.log(JSON.stringify({name,...report.archive[name]}));
  }
  // Simulate a withdrawal, then roll back through the same validated pointer path.
  const retired=paths.find(path=>path.startsWith('/assets/history/articles/'));
  await store.stage(site,'updated',paths.filter(path=>path!==retired));
  await store.promote('updated','baseline');
  assert.equal((await store.serve(request(retired))).status,404);
  await store.rollback('updated');
  assert.equal((await store.serve(request(retired))).status,200);
  report.archive.rollback=await store.active();
  report.archive.bucket=bucket;
}

if(task==='search'||task==='all'){
  const root=join(site,'assets/search');
  const manifest=await json(join(root,'manifest.json'));
  const seed=[];
  // Published archive/coverage rows only. Duplicate workload occurrences are local benchmark IDs.
  for(let page=0;page*manifest.documentShardSize<manifest.count;page++){
    const rows=await json(join(root,manifest.files['d-'+page+'.json']));
    for(const row of rows)if(['articles','events'].includes(manifest.categoryKeys[row[5]]))
      seed.push({id:row[0],title:row[1],url:row[2],date:row[4]});
  }
  const count=510000;
  const documents=Array.from({length:count},(_,i)=>{
    const record=seed[i%seed.length];
    return i<seed.length?record:{...record,id:'replay:'+i+':'+record.id};
  });
  const start=performance.now();
  const index=searchLayout(documents);
  const buildMs=performance.now()-start;
  const samples=[];
  for(const query of ['Bank of England','Federal Reserve','inflation','unlikelyproofqueryzx']) {
    let reads=0,bytes=0;
    const before=performance.now();
    const rows=await search(index.manifest, async path=>{
      reads++;
      const value=index.objects.get(path);
      if(value!==undefined)bytes+=Buffer.byteLength(JSON.stringify(value));
      return value;
    },query);
    samples.push({query,reads,bytes,returned:rows.length,ms:performance.now()-before,first:rows[0]?.url});
  }
  report.search={count:documents.length,originalPublicRows:seed.length,buildMs,
    bootstrapBytes:Buffer.byteLength(JSON.stringify(index.manifest)),...transferStats(index.objects),samples};
  console.log(JSON.stringify({search:report.search}));
}

if(task==='facility'||task==='all'){
  const root=join(site,'assets/facilities');
  const manifest=await json(join(root,'index.json'));
  const paths=Object.values(manifest.tiles).flat();
  const seed=[];
  for(const path of paths){
    assert.ok(existsSync(join(root,path)),path);
    seed.push(...(await json(join(root,path))).rows);
  }
  assert.equal(seed.length,manifest.points);
  report.facility=[];
  for(const count of [200000,500000]){
    const rows=Array.from({length:count},(_,i)=>{
      const record=seed[i%seed.length];
      return i<seed.length?record:{...record,id:'replay:'+i+':'+record.id};
    });
    const start=performance.now();
    const layout=facilityLayout(rows,manifest.sources);
    const ms=performance.now()-start;
    const stats=transferStats(layout.objects);
    assert.ok(stats.max<=48*1024);
    const result={count,originalPublicRows:seed.length,ms,...stats,
      bootstrapBytes:Buffer.byteLength(JSON.stringify(layout.manifest))};
    report.facility.push(result);
    console.log(JSON.stringify({facility:result}));
  }
}
await writeFile(join(output,'results-'+task+'.json'),JSON.stringify(report,null,2)+'\n');
