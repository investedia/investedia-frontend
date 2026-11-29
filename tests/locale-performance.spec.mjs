import assert from 'node:assert/strict';
import fs from 'node:fs';
import {launch,widths,viewport} from './browser-support.mjs';
const root=process.cwd(),browser=await launch(),results=[];
const code=fs.readFileSync(process.env.LOCALE_SOURCE||'assets/js/locale.js','utf8');
const french=JSON.parse(fs.readFileSync('assets/locales/fr.json','utf8')).strings;
try{
 for(const width of widths){
  const context=await browser.newContext({viewport:viewport(width),serviceWorkers:'block'});
  await context.route('https://locale.test/**',async route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Search</title></head><body><main>'+Array.from({length:1000},()=>'<section><h2>Latest news</h2><span title="Search">Search</span></section>').join('')+'<p id="tick">Updated just now</p><div class="brand">Search</div><svg><title>Search</title></svg><script src="/assets/locale.js"></script></main></body></html>'});
   if(url.pathname==='/assets/locale.js')return route.fulfill({contentType:'application/javascript',body:code});
   if(url.pathname==='/assets/locales/fr.json')return route.fulfill({contentType:'application/json',body:JSON.stringify({language:'fr',strings:french})});
   return route.abort();
  });
  const page=await context.newPage();
  await page.addInitScript(()=>{window.localeWork={walks:0,nodes:0,callbackMs:[]};const original=document.createTreeWalker.bind(document);document.createTreeWalker=(...args)=>{localeWork.walks++;const walk=original(...args),next=walk.nextNode.bind(walk);walk.nextNode=()=>{const n=next();if(n)localeWork.nodes++;return n;};return walk;};const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{const start=performance.now();try{fn(t)}finally{localeWork.callbackMs.push(performance.now()-start);}});});
  await page.goto('https://locale.test/');
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await settle();
  for(const language of ['en','fr']){
   if(language==='fr'){await page.evaluate(()=>InvLocale.setLanguage('fr'));await settle();}
   await page.evaluate(()=>{localeWork.walks=localeWork.nodes=0;localeWork.callbackMs=[];});
   for(let i=0;i<20;i++){await page.evaluate(i=>document.getElementById('tick').firstChild.data='Updated '+i+' minutes ago',i);await page.waitForTimeout(25);}
   await settle();
   const work=await page.evaluate(()=>({...localeWork,meanCallbackMs:localeWork.callbackMs.reduce((a,b)=>a+b,0)/(localeWork.callbackMs.length||1)}));delete work.callbackMs;
   results.push({width,language,...work});
   if(!process.env.LOCALE_BASELINE)assert.equal(work.walks,0,'Tiny text updates must not scan the whole page');
   if(language==='fr')assert.notEqual(await page.locator('#tick').textContent(),'Updated 19 minutes ago');
  }
  await page.evaluate(()=>{const box=document.createElement('div');box.id='added';box.innerHTML='<span title="Search">Search</span>';document.body.append(box);});await settle();
  assert.equal(await page.locator('#added span').textContent(),french.Search);
  assert.equal(await page.locator('#added span').getAttribute('title'),french.Search);
  await page.locator('#added span').evaluate(el=>el.setAttribute('title','Latest news'));await settle();
  assert.equal(await page.locator('#added span').getAttribute('title'),french['Latest news']);
  assert.equal(await page.locator('.brand').textContent(),'Search');assert.equal(await page.locator('svg title').textContent(),'Search');
  await page.evaluate(()=>InvLocale.setLanguage('en'));await settle();
  assert.equal(await page.locator('#tick').textContent(),'Updated 19 minutes ago');assert.equal(await page.locator('#added span').textContent(),'Search');
  assert.equal(await page.locator('#added span').getAttribute('title'),'Latest news');assert.equal(await page.title(),'Search');
  await context.close();
 }
 console.log(JSON.stringify(results,null,2));
 if(process.env.LOCALE_RESULTS)fs.writeFileSync(process.env.LOCALE_RESULTS,JSON.stringify(results,null,2));
}finally{await browser.close();}
