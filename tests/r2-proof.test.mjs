import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { archiveStore } from '../tools/r2-proof/archive.mjs';
import { facilityLayout, searchLayout, search } from '../tools/r2-proof/layouts.mjs';

test('existing archive paths, HTTP validators, outage fallback, promotion and rollback',async t=>{
  const root=await mkdtemp(join(tmpdir(),'investedia-r2-proof-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const site=join(root,'site'), bucket=join(root,'bucket');
  const store=archiveStore(bucket);
  const history='/assets/history/articles/2025-0-a123.json';
  const legacy='/assets/globe/library-days/2025-12-01.json';
  const newsMap='/assets/globe/library-days/ids.json';
  const paths=[history,legacy,newsMap];
  const bytes=Buffer.from('{"fixture":"public"}');
  for(const path of paths){
    const file=join(site,path.slice(1));
    await mkdir(join(file,'..'),{recursive:true});
    await writeFile(file,bytes);
  }
  const request=(path,init)=>new Request('https://investedia.com'+path,init);
  await assert.rejects(store.stage(site,'unsafe',['/assets/research/private/draft.json']));
  const entries=await store.stage(site,'v1',paths);
  await store.promote('v1',null);
  assert.equal(await store.serve(request('/story?id=existing')),null);
  const response=await store.serve(request(history));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
  const etag=response.headers.get('etag');
  const head=await store.serve(request(history,{method:'HEAD'}));
  assert.equal(head.headers.get('content-length'),String(bytes.length));
  assert.equal((await head.arrayBuffer()).byteLength,0);
  assert.equal((await store.serve(request(history,{headers:{'if-none-match':'W/'+etag}}))).status,304);
  assert.equal((await store.serve(request(legacy,{method:'POST'}))).status,405);
  const file=join(bucket,'objects',entries[history].hash+'.json');
  await store.stage(site,'invalid',paths);
  await writeFile(file,'corrupt');
  await assert.rejects(store.promote('invalid','v1'),/integrity failure/);
  assert.equal((await store.active()).current,'v1');
  assert.equal((await store.serve(request(history))).status,503);
  assert.equal((await store.serve(request(history),()=>bytes)).status,200);
  assert.equal((await store.serve(request(history),()=>Buffer.from('stale'))).status,503);
  await writeFile(file,bytes);
  await store.stage(site,'v2',[legacy,newsMap]);
  await assert.rejects(store.promote('v2',null),/changed/);
  await store.promote('v2','v1');
  assert.equal((await store.serve(request(history),()=>bytes)).status,404);
  await store.rollback('v2');
  assert.equal((await store.serve(request(history))).status,200);
  assert.equal((await store.active()).current,'v1');
});

test('search reads only relevant dictionaries and pages, with cross-page intersection',async()=>{
  const docs=Array.from({length:48},(_,i)=>({id:i,title:i%7===0?'Banco central rates':'central policy'}));
  const layout=searchLayout(docs,3);
  const seen=[];
  const result=await search(layout.manifest,async name=>{seen.push(name);return layout.objects.get(name);},'banco rates',4);
  assert.deepEqual(result.map(x=>x.id),[0,7,14,21]);
  assert.ok(seen.length<layout.objects.size);
  assert.ok(!seen.some(path=>path.startsWith('post/policy/')));
  const subset=await search(layout.manifest,async name=>layout.objects.get(name),'central rates',6);
  assert.deepEqual(subset.map(row=>row.id),[0,7,14,21,28,35]);
});

test('facility pages remain bounded and retain sources and IDs',()=>{
  const sources=[{attribution:'Test-only source'}];
  const records=Array.from({length:120},(_,i)=>({id:String(i),la:90,lo:180,s:0,published:true}));
  const layout=facilityLayout(records,sources,300);
  assert.ok(layout.manifest.directory['89_179']>1);
  assert.deepEqual([...layout.objects.values()].flat(),records);
  assert.equal(layout.manifest.sources,sources);
  assert.ok([...layout.objects.values()].every(page=>Buffer.byteLength(JSON.stringify(page))<=300));
  assert.throws(()=>facilityLayout([...records,records[0]],sources),/duplicate/);
});
