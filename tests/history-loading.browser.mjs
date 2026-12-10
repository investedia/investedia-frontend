import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, extname, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { launch, viewport } from './browser-support.mjs';

const root=resolve(process.env.HISTORY_SITE || '.');
const bundle=resolve(process.env.HISTORY_TEST_BUNDLE || '.local/iv3-history-bundle');
const json=async name=>JSON.parse(await readFile(join(bundle,name)));
const manifest=await json('index.json');
const descriptors=manifest.find;
const all=(await Promise.all(descriptors.map(x=>json(x.file)))).flatMap(x=>x.rows);
const pair=[];
for(const descriptor of descriptors){
  for(const row of (await json(descriptor.file)).rows){
    const body=(await json(manifest.articles[row[9]].file)).rows.find(x=>x.id===row[0]);
    const related=(body.related||[]).map(x=>all.find(r=>r[0]===x.id)).find(x=>x&&x[1].slice(0,4)!==row[1].slice(0,4));
    if(related&&row[3]!=null){pair.push(row,related);break;}
  }
  if(pair.length)break;
}
assert.equal(pair.length,2,'Need a published cross-year related pair');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const server=createServer(async(req,res)=>{
 try{
  const path=decodeURIComponent(new URL(req.url,'http://local').pathname);
  const history=path.startsWith('/assets/history/');
  const file=history?resolve(bundle,path.slice('/assets/history/'.length)):resolve(root,'.'+path);
  if(!(file.startsWith((history?bundle:root)+sep)))return res.writeHead(404).end();
  let bytes=await readFile(file);
  if(process.env.HISTORY_EAGER_CONTROL&&path==='/assets/history/index.json'){
   const index=JSON.parse(bytes);delete index.find_latest;delete index.find_ids;
   index.find=index.find.map(({file,rows})=>({file,rows}));bytes=Buffer.from(JSON.stringify(index));
  }
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream',
    'Content-Encoding':'gzip','Cache-Control':'no-store'}).end(gzipSync(bytes));
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await launch();
const report=[];
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:viewport(width),hasTouch:width===390});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage(),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('request',req=>{if(req.url().includes('/assets/history/'))requests.push(req.url());});
  const cdp=await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if(width===390){
   await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:200000,uploadThroughput:80000});
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  }
  const start=Date.now();
  await page.goto(origin+'/history.html?id='+pair[0][0]);
  await page.waitForFunction(()=>typeof S!=='undefined'&&S.sel&&BYID[S.sel]?.p,null,{timeout:60000});
  await page.waitForFunction(()=>document.querySelector('#side h2'));
  const readyMs=Date.now()-start;
  assert.equal(await page.evaluate(()=>QIX),null,'Search strings stay deferred until a search');
  assert.equal(await page.evaluate(()=>S.sel),pair[0][0]);
  const camera=await page.evaluate(()=>({target:S.rot,expected:[-BYID[S.sel].lo,BYID[S.sel].la*.6]}));
  assert.deepEqual(camera.target,camera.expected);
  await page.waitForFunction(()=>Math.abs(((V[0]-S.rot[0])%360+540)%360-180)<.1&&Math.abs(V[1]-S.rot[1])<.1);
  await page.locator('#side [data-go="'+pair[1][0]+'"]').first().click();
  await page.waitForFunction(id=>S.sel===id&&!!BYID[id]?.p,pair[1][0]);
  assert.ok(page.url().includes('id='+pair[1][0]));
  await page.locator('#side [data-back]').click();
  const before=await page.evaluate(()=>S.d);
  await page.locator('#prev').click();
  await page.waitForFunction(day=>S.d!==day,before);
  await page.locator('#q').fill('bank');
  await page.waitForFunction(count=>EV.length===count,all.length,{timeout:60000});
  await page.waitForFunction(()=>document.querySelector('#side h3')?.textContent.includes('Search'));
  assert.equal(await page.evaluate(()=>EV.length),all.length);
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  await page.evaluate(async()=>{
   const entries=[...new Map(EV.map(row=>[row.f,row])).values()].slice(0,5);
   if(entries.length<5)throw Error('Need five distinct article shards');
   await loadShard(entries[0].f);
   for(const entry of entries.slice(1))await loadShard(entry.f);
   if(BYID[entries[0].i].p)throw Error('Evicted shard body remains in metadata');
   if(bodyOrder.length>4)throw Error('Body cache exceeds its retention limit');
   await loadShard(entries[0].f);
   if(!BYID[entries[0].i].p)throw Error('Evicted article cannot reload');
  });
  await cdp.send('HeapProfiler.collectGarbage');
  const heap=await cdp.send('Runtime.getHeapUsage');
  assert.deepEqual(errors,[]);
  await mkdir('.local/history-browser',{recursive:true});
  await page.screenshot({path:'.local/history-browser/search-'+width+'.png'});
  report.push({width,readyMs,crossYearPair:pair.map(x=>x[0]),requests:requests.length,
   retainedBodyShards:await page.evaluate(()=>bodyOrder.length),heapUsedBytes:heap.usedSize,errors});
  await context.close();
 }
 await writeFile('.local/history-browser/'+(process.env.HISTORY_EAGER_CONTROL?'eager':'report')+'.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
}finally{await browser.close();server.close();}
