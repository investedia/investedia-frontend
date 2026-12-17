import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { fuse } from './hybrid-pilot.mjs';
import '../../assets/js/search-core.js';

const root=resolve(process.argv[2]);
const baseline=JSON.parse(await readFile('.local/intelligence-baseline.json'));
const manifest=JSON.parse(await readFile(root+'/manifest.json'));
const corpus=[...new Map(baseline.results.flatMap(x=>x.top).map(x=>[x.id,x])).values()];
const docs=corpus.filter(x=>x.title);
const cases=baseline.results.filter(x=>x.id&&docs.some(d=>d.id===x.id)).map(x=>({query:x.query,id:x.id,options:x.options}));
cases.push(
 {query:'graphics processor designer',id:'company:nvidia',options:{category:'companies'}},
 {query:'iPhone manufacturer',id:'company:apple',options:{category:'companies'}},
 {query:'Windows software company',id:'company:microsoft',options:{category:'companies'}}
);
const engine=InvSearchCore.create(manifest,async name=>JSON.parse(await readFile(root+'/'+name)));
const { pipeline, env }=await import(pathToFileURL(resolve(process.env.TRANSFORMERS_ENTRY)));
env.cacheDir=resolve('.local/models');
const start=performance.now();
const model=process.env.SEMANTIC_MODEL || 'Xenova/all-MiniLM-L6-v2';
const embed=await pipeline('feature-extraction',model,{dtype:'q8'});
const vectors=[];
for(const doc of docs)vectors.push(Array.from((await embed(doc.title,{pooling:'mean',normalize:true})).data));
const built=performance.now()-start,results=[];
for(const fixture of cases){
 const t=performance.now();
 const query=Array.from((await embed(fixture.query,{pooling:'mean',normalize:true})).data);
 const semantic=docs.map((row,i)=>({...row,score:vectors[i].reduce((sum,value,j)=>sum+value*query[j],0)}))
  .filter(row=>!fixture.options?.category||row.category===fixture.options.category)
  .sort((a,b)=>b.score-a.score);
 const lexical=(await engine.search(fixture.query,{...fixture.options,limit:40})).results;
 const hybrid=fuse(lexical,semantic.slice(0,40),{limit:10});
 const rank=rows=>rows.findIndex(x=>x.id===fixture.id)+1;
 results.push({...fixture,lexical:rank(lexical.slice(0,10)),semantic:rank(semantic.slice(0,10)),
  hybrid:rank(hybrid),ms:performance.now()-t});
}
const metrics=lane=>({hitAt5:results.filter(x=>x[lane]>0&&x[lane]<=5).length/results.length,
 mrr:results.reduce((sum,x)=>sum+(x[lane]?1/x[lane]:0),0)/results.length});
const report={model,documents:docs.length,queries:cases.length,buildMs:built,
 limitation:'Semantic candidate corpus is pooled lexical top-five results. Expand independent judgments before any rollout.',
 lexical:metrics('lexical'),semantic:metrics('semantic'),hybrid:metrics('hybrid'),results};
await mkdir('.local',{recursive:true});await writeFile('.local/semantic-evaluation.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({...report,results:undefined}));
