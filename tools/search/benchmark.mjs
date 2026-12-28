// Run against the shipped index and identical ranking engine; no model/provider calls.
import fs from 'node:fs/promises';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {gzipSync} from 'node:zlib';
import '../../assets/js/search-core.js';
const dir=process.argv[2]||'assets/search', output=process.argv[3]||'.local/search-benchmark.json';
const cases=JSON.parse(await fs.readFile(process.argv[4] || new URL('../../tests/fixtures/search-queries.json',import.meta.url),'utf8'));
const start=performance.now(), raw=await fs.readFile(path.join(dir,'manifest.json'),'utf8'),manifest=JSON.parse(raw),initMs=performance.now()-start;
const results=[]; let reads=0,bytes=0;
for(const c of cases){
  const get=async name=>{const data=await fs.readFile(path.join(dir,name),'utf8');reads++;bytes+=Buffer.byteLength(data);return JSON.parse(data);};
  const engine=InvSearchCore.create(manifest,get),t=performance.now(),res=await engine.search(c.query,{limit:10,...c.options}),coldMs=performance.now()-t;
  const warm=performance.now();await engine.search(c.query,{limit:10,...c.options});const warmMs=performance.now()-warm;
  const relevant=r=>(!c.category||r.category===c.category)&&(!c.id||r.id===c.id)&&(!c.title||new RegExp(c.title,'i').test(r.title))&&(!c.year||r.date.startsWith(c.year));
  const rank=c.empty?(res.total===0?1:0):res.results.findIndex(relevant)+1;
  results.push({...c,rank,coldMs,warmMs,total:res.total,top:res.results.slice(0,5).map(r=>({id:r.id,title:r.title,category:r.category,date:r.date}))});
}
const percentile=(v,p)=>[...v].sort((a,b)=>a-b)[Math.min(v.length-1,Math.floor(v.length*p))];
let rawBytes=0,gzipBytes=0;for(const f of await fs.readdir(dir)){const b=await fs.readFile(path.join(dir,f));rawBytes+=b.length;gzipBytes+=gzipSync(b).length;}
const summary={queries:cases.length,hitAt1:results.filter(r=>r.rank===1).length/cases.length,hitAt5:results.filter(r=>r.rank>0&&r.rank<=5).length/cases.length,mrr:results.reduce((n,r)=>n+(r.rank?1/r.rank:0),0)/cases.length,coldP50Ms:percentile(results.map(r=>r.coldMs),.5),coldP95Ms:percentile(results.map(r=>r.coldMs),.95),warmP95Ms:percentile(results.map(r=>r.warmMs),.95),manifestParseAndReadMs:initMs,manifestRawBytes:Buffer.byteLength(raw),manifestGzipBytes:gzipSync(raw).length,indexRawBytes:rawBytes,indexGzipBytes:gzipBytes,documentCount:manifest.count,categories:manifest.categories,reads,bytes,environment:process.version+'; Node local disk, no network/CPU throttling; cold = new engine and uncached file reads; warm = query memo',version:manifest.version};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify({summary,results},null,2));console.log(JSON.stringify(summary,null,2));console.log('Misses:',results.filter(r=>!r.rank).map(r=>r.query));
const limit=20*1024*1024,used=summary.indexGzipBytes/limit;
console.log(`Index size: ${(used*100).toFixed(1)}% of the ${limit.toLocaleString('en')} byte limit`);
// Early notice on the pull request (GitHub shows ::warning:: lines) while there is still time, before checks turn red.
if(used>.9)console.log(`::warning title=Search index nearly full::${(used*100).toFixed(1)}% of the 20 MiB limit is used. See tools/search/README.md.`);
if(!process.argv.includes("--load-test") && (summary.hitAt5<.95 || used>1))process.exitCode=1;
