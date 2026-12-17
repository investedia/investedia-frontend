import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import '../../assets/js/search-core.js';
import '../../assets/js/search-intent.js';
import { fuse } from './hybrid-pilot.mjs';

const root=resolve(process.argv[2]);
const baseline=JSON.parse(await readFile('.local/intelligence-baseline.json'));
const manifest=JSON.parse(await readFile(root+'/manifest.json'));
const corpus=new Map(baseline.results.flatMap(x=>x.top).map(x=>[x.id,x]));
const observed=new Set();
const categories=new Map();
for(let page=0;page*manifest.documentShardSize<manifest.count;page++){
 const rows=JSON.parse(await readFile(root+'/'+manifest.files['d-'+page+'.json']));
 for(const row of rows){
  const category=manifest.categoryKeys[row[5]];
  observed.add(row[0]);
  const count=categories.get(category)||0;
  if(count>=25&&!corpus.has(row[0]))continue;
  if(count<25)categories.set(category,count+1);
  const url=manifest.documentFormat==='tuple-v2'&&typeof row[2]==='number'
   ?manifest.urlTemplates[row[2]].replace('{k}',row[0].slice(row[0].indexOf(':')+1)):row[2];
  corpus.set(row[0],{id:row[0],title:row[1],url,date:row[4],category});
 }
}
const docs=[...corpus.values()].filter(row=>observed.has(row.id));
const fixtures=JSON.parse(await readFile('tests/fixtures/search-queries.json'));
const cases=fixtures.map(x=>{
 if(!manifest.categories.events&&(x.category==='events'||x.options?.category==='events')){
  return {...x,category:x.category==='events'?'articles':x.category,
   options:{...x.options,category:'articles'},legacyCategory:'events',cohort:'existing_judgment'};
 }
 return {...x,cohort:'existing_judgment'};
});
const seen=new Set(cases.map(x=>JSON.stringify([x.query,x.options||{}])));
const add=row=>{
 const key=JSON.stringify([row.query,row.options||{}]);
 if(!seen.has(key)){seen.add(key);cases.push(row);}
};
// Round-robin categories prevents the larger article datasets from dominating.
for(let round=0;round<16;round++){
 for(const category of categories.keys()){
  const doc=docs.filter(x=>x.category===category)[round];
  if(!doc||!doc.title.trim())continue;
  add({query:doc.title,id:doc.id,category,options:{category},cohort:'generated_known_target'});
  if(round<4){
   const words=doc.title.split(/\s+/);
   const at=words.findIndex(word=>word.length>=5&&/^[a-z]+$/i.test(word));
   if(at>=0){
    const word=words[at];words[at]=word.slice(0,2)+word[3]+word[2]+word.slice(4);
    add({query:words.join(' '),id:doc.id,category,options:{category},cohort:'generated_typo'});
   }
  }
 }
}
for(const row of [
 ['graphics processor designer','company:nvidia'],['iPhone manufacturer','company:apple'],
 ['Windows software company','company:microsoft'],['online retail cloud services','company:amazon-com']
])add({query:row[0],id:row[1],options:{category:'companies'},cohort:'natural_language_judgment'});
assert.ok(cases.length>=300, 'Need at least 300 distinct query/filter cases');
const countries=docs.filter(x=>x.category==='countries').map(x=>x.title);
const engine=InvSearchCore.create(manifest,async name=>JSON.parse(await readFile(root+'/'+name)));
const { pipeline,env }=await import(pathToFileURL(resolve(process.env.TRANSFORMERS_ENTRY)));
const runtimeVersion=JSON.parse(await readFile(new URL('../package.json',pathToFileURL(resolve(process.env.TRANSFORMERS_ENTRY))))).version;
env.cacheDir=resolve('.local/models');
const model='Xenova/all-MiniLM-L6-v2';
const embed=await pipeline('feature-extraction',model,{dtype:'q8'});
const encode=async text=>Array.from((await embed(text,{pooling:'mean',normalize:true})).data);
const vectors=[],start=performance.now();
for(const doc of docs)vectors.push(await encode(doc.title));
const buildMs=performance.now()-start,results=[];
const relevant=(row,c)=>(!c.id||row.id===c.id)&&(!c.category||row.category===c.category)
 &&(!c.title||new RegExp(c.title,'i').test(row.title))&&(!c.year||row.date?.startsWith(c.year));
for(const fixture of cases){
 const t=performance.now();
 const query=InvSearchIntent.understand(fixture.query,{countries});
 const options={...query.options,...fixture.options,limit:40};
 const lexical=(await engine.search(query.query,options)).results;
 const vector=await encode(fixture.query);
 const semantic=docs.map((row,i)=>({...row,score:vectors[i].reduce((sum,value,j)=>sum+value*vector[j],0)}))
  .filter(row=>(!options.category||row.category===options.category)
   &&(!options.from||row.date>=options.from)&&(!options.to||!!row.date&&row.date<=options.to))
  .sort((a,b)=>b.score-a.score).slice(0,40);
 const hybrid=fuse(lexical,semantic,{limit:10});
 const rank=rows=>fixture.empty?Number(rows.length===0):rows.slice(0,10).findIndex(row=>relevant(row,fixture))+1;
 results.push({...fixture,lexical:rank(lexical),semantic:rank(semantic),hybrid:rank(hybrid),elapsedMs:performance.now()-t});
}
const metrics=rows=>Object.fromEntries(['lexical','semantic','hybrid'].map(lane=>[lane,{
 hitAt5:rows.filter(x=>x[lane]>0&&x[lane]<=5).length/rows.length,
 mrr:rows.reduce((sum,x)=>sum+(x[lane]?1/x[lane]:0),0)/rows.length,
 ndcgAt10:rows.reduce((sum,x)=>sum+(x[lane]?1/Math.log2(x[lane]+1):0),0)/rows.length,
}]));
const cohorts=Object.fromEntries([...new Set(results.map(x=>x.cohort))].map(cohort=>{
 const rows=results.filter(x=>x.cohort===cohort);return [cohort,{queries:rows.length,...metrics(rows)}];
}));
const modelFiles={};
for(const name of await readdir('.local/models',{recursive:true})){
 const path=resolve('.local/models',name);
 if((await stat(path)).isFile())modelFiles[name]=createHash('sha256').update(await readFile(path)).digest('hex');
}
const report={schema:'investedia.search-v3-evaluation/v1',indexVersion:manifest.version,model,runtimeVersion,
 modelFiles,engine:process.version,
 querySetSha256:createHash('sha256').update(JSON.stringify(cases)).digest('hex'),
 documents:docs.length,queries:cases.length,buildMs,cohorts,results,
 limitations:['Semantic corpus is sampled and pooled, lexical corpus is the full published index.',
 'Generated known-target cases measure coverage and typo robustness and require independent relevance review.',
 'Empty-result and restrictive filters are reported within their original cohort. No deployment decision is automated.']};
await mkdir('.local',{recursive:true});
await writeFile('.local/search-v3-evaluation.json',JSON.stringify(report,null,2));
await writeFile('.local/search-v3-queries.json',JSON.stringify(cases,null,2));
console.log(JSON.stringify({...report,results:undefined}));
