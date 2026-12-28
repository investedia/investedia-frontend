import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/js/search-core.js';
const docs=[{id:'a',category:'articles',title:'Nvidia earnings',url:'story?id=a',date:'2024-06-01',topic:'technology'}, {id:'b',category:'companies',title:'Nvidia',url:'companies/nvidia',date:'',topic:''},{id:'c',category:'articles',title:'Other earnings',url:'story?id=c',date:'2020-03-10',topic:'markets'}];
const m={schema:1,version:'test',count:3,terms:{nvidia:['a',2],earnings:['b',2],nvda:['c',1]},aliases:{nvda:'nvidia'},files:{'p-a.json':'a','p-b.json':'b','p-c.json':'c','d-0.json':'docs'},documentShardSize:256,facets:docs.map(d=>[d.category,Number(d.date.replaceAll('-','')),d.topic])};
const files={a:{nvidia:[[0,8],[1,8]]},b:{earnings:[[0,8],[2,8]]},c:{nvda:[[1,10]]},docs};
const engine=()=>InvSearchCore.create(m,async f=>files[f]);
test('requires every concept; exact ticker aliases reach articles',async()=>{
 assert.deepEqual((await engine().search('NVDA earnings')).results.map(r=>r.id),['a']);
 assert.equal((await engine().search('nvidia nonexistent')).total,0);
});
test('category, topic and inclusive dates filter before hydration',async()=>{
 assert.deepEqual((await engine().search('nvidia',{category:'companies'})).results.map(r=>r.id),['b']);
 assert.equal((await engine().search('earnings',{from:'2024-06-01',to:'2024-06-01'})).total,1);
 assert.equal((await engine().search('2020 earnings')).results[0].id,'c');
 assert.equal((await engine().search('earnings',{topic:'markets'})).results[0].id,'c');
 assert.equal((await engine().search('nvidia',{from:'2024-01-01'})).results.some(r=>r.category==='companies'),false);
});
test('bounded transposition tolerance, accents, and prefix completion',async()=>{
 assert.equal(InvSearchCore.normalize('SÃO-Paulo $NVDA'),'sao paulo nvda');
 assert.equal((await engine().search('nvidai')).results.length,2);
 assert.equal((await engine().search('nvid')).results.length,2);
 assert.equal((await engine().search('zz')).total,0);
});
test('invalid dates fail, limits are bounded, cache keys preserve filters',async()=>{
 const e=engine();await assert.rejects(e.search('earnings',{from:'2024-02-31'}));
 await assert.rejects(e.search('earnings',{from:'2024-06-02',to:'2024-06-01'}));
 assert.equal((await e.search('earnings',{limit:1})).results.length,1);
 assert.equal((await e.search('earnings',{category:'companies'})).total,0);
});
test('failed shard loads can be retried',async()=>{
 let fail=true;const e=InvSearchCore.create(m,async f=>{if(fail)throw Error('offline');return files[f];});
 await assert.rejects(e.search('nvidia'));fail=false;assert.equal((await e.search('nvidia')).total,2);
});
test('multiword company alias requires every canonical word',async()=>{
 const fixture={...m,aliases:{...m.aliases,synthetic:'nvidia earnings'}};
 const e=InvSearchCore.create(fixture,async f=>files[f]);
 assert.deepEqual((await e.search('synthetic')).results.map(r=>r.id),['a']);
});
test('empty query can browse a filtered category',async()=>{
 assert.deepEqual((await engine().search('',{category:'companies'})).results.map(r=>r.id),['b']);
});
test('packed postings and tuple metadata preserve real results',async()=>{
 const packed={a:{nvidia:'CBg='},b:{earnings:'CCg='},c:{nvda:'Gg=='},docs:docs.map(d=>[d.id,d.title,d.url,'',d.date,d.category==='articles'?0:1,d.topic==='markets'?1:0,'','','',''])};
 const config={...m,documentFormat:'tuple-v1',categoryKeys:['articles','companies'],topicKeys:['technology','markets']};
 const e=InvSearchCore.create(config,async f=>packed[f]);
 assert.deepEqual((await e.search('NVDA earnings')).results.map(r=>r.id),['a']);
});

test('unverified exchange suffix offers a labelled company suggestion, not a quote',async()=>{
 const e=InvSearchCore.create({...m,entities:{nvda:[1]}},async f=>files[f]);
 const r=await e.search('NVDA.AS');
 assert.equal(r.results[0].id,'b');
 assert.match(r.results[0].notice,/suffix not verified/);
 assert.equal((await e.search('NVDA.AS',{category:'articles'})).total,0);
});
test('an index format this script does not know asks for a reload',()=>{
 assert.throws(()=>InvSearchCore.create({...m,schema:3},async()=>null),/reload the page/);
});
