import assert from 'node:assert/strict';
import fs from 'node:fs';
import {launch,viewport} from './browser-support.mjs';
const ROOT=new URL('../',import.meta.url),read=p=>JSON.parse(fs.readFileSync(new URL(p,ROOT)));
const full=read('assets/globe/connections.json'),archive=read('assets/globe/news-archive.json'),asof=Date.parse(full.generated_at)+60e3;
const recent={...full,connections:full.connections.filter(c=>Date.parse(c.published_at)>=asof-48*3600e3)};
const articles={...archive,stories:archive.stories.filter(c=>Date.parse(c.published_at)>=asof-48*3600e3)};
const result=[],browser=await launch();
try{
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:viewport(width),serviceWorkers:'block',reducedMotion:'reduce'});
  let fullCount=0,recentCount=0,histCount=0,mode='ok';
  await context.route('**/assets/globe/news-live.json',r=>r.fulfill({json:articles}));
  await context.route('**/assets/globe/news-48h.json',r=>r.fulfill({json:articles}));
  await context.route('**/assets/globe/connections-history/**',r=>{histCount++;return r.continue();});
  await context.route('https://**/*',r=>{
   const u=new URL(r.request().url());if(u.pathname==='/v1/connections'){
    const isRecent=u.searchParams.get('window')==='48h';if(isRecent)recentCount++;else fullCount++;
    return r.fulfill({status:mode==='fail'?503:200,json:isRecent?recent:full});
   }return r.fulfill({status:200,json:{}});
  });
  await context.addInitScript(t=>{localStorage.setItem('inv-auth-seen','1');localStorage.setItem('inv-pop','1');localStorage.setItem('inv-consent',JSON.stringify({version:1,date:new Date(t).toISOString(),preferences:true,images:false,analytics:false,live:false}));const D=Date;window.Date=class extends D{constructor(...a){super(...(a.length?a:[t]));}static now(){return t;}};},asof);
  const p=await context.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const start=Date.now();await p.goto('http://127.0.0.1:8790/assets/globe/news.html',{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>CONN?.connectionSource==='api'&&events.length>0);
  const firstMs=Date.now()-start;
  assert.equal(fullCount,0);assert.equal(histCount,0);assert.equal(recentCount,1);
  const n24=await p.evaluate(()=>events.length);const ids24=await p.evaluate(()=>events.map(e=>e.conn.id));
  await p.evaluate(()=>setWin('48h'));const n48=await p.evaluate(()=>events.length);
  assert.ok(n48>=n24);assert.equal(fullCount,0);
  await p.evaluate(()=>setWin('7d'));const n7=await p.evaluate(()=>events.length);
  assert.ok(n7>=n48);assert.equal(fullCount,1);
  await p.evaluate(()=>setWin('30d'));const n30=await p.evaluate(()=>events.length);assert.ok(n30>=n7);assert.equal(fullCount,1);
  await p.evaluate(()=>setWin('24h'));assert.deepEqual(await p.evaluate(()=>events.map(e=>e.conn.id)),ids24);
  mode='fail';await p.evaluate(()=>refreshConnections());assert.equal(await p.evaluate(()=>CONN.connectionSource),'api');
  assert.equal(await p.evaluate(()=>events.length),n24);
  assert.deepEqual(errors,[]);
  result.push({width,n24,n48,n7,n30,firstMs,recentBytes:Buffer.byteLength(JSON.stringify(recent)),fullBytes:Buffer.byteLength(JSON.stringify(full)),fullCount,histCount});
  await context.close();
 }
 console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
