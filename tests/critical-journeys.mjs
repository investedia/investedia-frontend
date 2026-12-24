// Offline UI regression: real repository snapshots, no external network or account writes.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve, sep, extname} from 'node:path';
import {launch, viewport} from './browser-support.mjs';

const root=resolve(process.env.QA_SITE_ROOT||'.');
const out=resolve(process.env.QA_OUTPUT||'qa/critical-journeys');
const companyAttempts=Number(process.env.QA_COMPANY_ATTEMPTS||1);
assert.ok(Number.isInteger(companyAttempts)&&companyAttempts>=1&&companyAttempts<=50,'QA_COMPANY_ATTEMPTS must be between 1 and 50');
const companyOnly=process.env.QA_COMPANY_ONLY==='1';
const publicOnly=process.env.QA_PUBLIC_ONLY==='1';
const motion=process.env.QA_MOTION==='normal'?'no-preference':'reduce';
const disableTransitions=process.env.QA_DISABLE_NAV_TRANSITIONS==='1';
const recordVideo=process.env.QA_CAPTURE_VIDEO==='1';
await fs.mkdir(out,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
// Models Pages' clean HTML paths; it is a loopback test server, never a deployment.
const server=createServer(async(req,res)=>{
 try{
  let pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(pathname==='/')pathname='/index.html';
  if(pathname==='/globe')pathname='/assets/globe/app.html';
  let file=resolve(root,'.'+pathname);
  if(!file.startsWith(root+sep))throw Error('outside test root');
  if(!extname(file))file+='.html';
  const body=await fs.readFile(file);
  res.writeHead(200,{'content-type':mime[extname(file)]||'application/octet-stream'}).end(body);
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
let browser;
const rows=[];
try{
 browser=await launch();
 for(const width of [1440,390]){
  async function check(name,run,{account=false}={}){
   if(companyOnly&&!name.startsWith('company-search'))return;
   if(publicOnly&&name.startsWith('account-'))return;
   const context=await browser.newContext({
    viewport:viewport(width),isMobile:width===390,hasTouch:width===390,serviceWorkers:'block',reducedMotion:motion,
    ...(recordVideo?{recordVideo:{dir:out,size:viewport(width)}}:{})
   });
   const errors=[],errorDetails=[],writes=[],row={name,width,motion,disableTransitions,status:'fail'};
   await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url());
    if(!['GET','HEAD'].includes(request.method()))writes.push({method:request.method(),path:url.pathname});
    if(url.origin===base&&url.pathname==='/assets/runtime-config.js')return route.fulfill({contentType:'text/javascript',body:`window.INV_CONFIG=${JSON.stringify({dataMode:'static',analyticsEnabled:false,apiBaseUrl:'',supabase:account?{url:'https://qa-account.invalid',publishableKey:'sb_publishable_test_only'}:{url:'',publishableKey:''}})};`});
    if(disableTransitions&&url.origin===base&&url.pathname==='/assets/app.css'){
     const css=await fs.readFile(resolve(root,'assets/app.css'),'utf8');
     return route.fulfill({contentType:'text/css',body:css.replace(/@view-transition\s*\{[^}]*\}/g,'')});
    }
    if(account&&url.hostname==='qa-account.invalid'&&url.pathname==='/auth/v1/settings')return route.fulfill({json:{external:{google:false}}});
    if(account&&url.hostname==='cdn.jsdelivr.net'&&url.pathname.includes('supabase'))return route.fulfill({contentType:'text/javascript',body:`window.qaAuthCalls=[];window.supabase={createClient:()=>({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),signInWithOtp:async args=>{window.qaAuthCalls.push(args);return {error:{message:'rate limit: wait 60 seconds'}}}}})};`});
    return url.origin===base?route.continue():route.abort();
   });
   await context.addInitScript(()=>{
    for(const k of ['inv-auth-seen','inv-pop','inv-app-x'])localStorage.setItem(k,'1');
    localStorage.setItem('inv-consent',JSON.stringify({version:1,date:new Date().toISOString(),preferences:true,images:false,analytics:false,live:false}));
   });
   const page=await context.newPage();page.setDefaultTimeout(7000);
   page.on('pageerror',e=>{
    errors.push(e.message);
    errorDetails.push({name:e.name,message:e.message,stack:e.stack,url:page.url()});
   });
   const load=async path=>{
    const response=await page.goto(base+path,{waitUntil:'domcontentloaded'});
    assert.ok(response?.ok(),`${path}: HTTP ${response?.status()}`);
   };
   try{
    await run({page,load,context});
    assert.deepEqual(errors,[],'uncaught browser errors');
    assert.deepEqual(writes,[],'no real writes allowed');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow');
    row.status='pass';
   }catch(e){row.detail=e.message;}
   row.errors=errors;row.errorDetails=errorDetails;row.writes=writes;
   // Label evidence in the image. The label is added only after assertions.
   await page.evaluate(label=>{const el=document.createElement('div');el.textContent=label;el.style.cssText='position:fixed;bottom:2px;left:2px;background:#111;color:#fff;border:1px solid #ff7a1a;padding:5px;z-index:2147483647;font:12px sans-serif';document.body.append(el);},`QA · ${width===390?'Phone 390':'PC 1440'} · ${name} · ${row.status}`).catch(()=>{});
   row.screenshot=`${width}-${name}.png`;
   await page.screenshot({path:resolve(out,row.screenshot)}).catch(e=>{row.captureError=e.message;row.status='fail';});
   const video=page.video();
   await context.close();
   if(video){
    row.video=`${width}-${name}.webm`;
    await video.saveAs(resolve(out,row.video));
    await video.delete();
   }
   rows.push(row);console.log(JSON.stringify(row));
  }
  await check('navigation',async({page,load,context})=>{
   await load('/pricing.html');await page.locator('#hdr-login').waitFor();
   if(width===390){
    const toggle=page.locator('.menu-toggle');await toggle.click();
    await page.locator('.drawer.open').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.ok(await toggle.evaluate(el=>el===document.activeElement),'menu focus returned');
   }
   const links=await page.locator('.hdr a[href],.ftr a[href]').evaluateAll(els=>els.map(el=>el.href));
   const paths=[...new Set(links.filter(u=>new URL(u).origin===base).map(u=>new URL(u).pathname))];
   assert.ok(paths.length>=10,'header/footer link inventory');
   for(const path of paths){const r=await context.request.get(base+path);assert.ok(r.ok(),`broken navigation: ${path} HTTP ${r.status()}`);}
   await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.activeElement!==document.body),'keyboard focus');
  });
  for(let attempt=1;attempt<=companyAttempts;attempt++)await check(companyAttempts===1?'company-search':`company-search-${attempt}`,async({page,load})=>{
   await load('/companies.html');const search=page.getByRole('searchbox',{name:'Search companies or tickers'});
   await search.fill('AAPL');const card=page.locator('#co-grid a').first();await card.waitFor();
   assert.match(await card.innerText(),/Apple|AAPL/);
   await search.fill('qa-no-such-company-zqvx');await page.getByText('No companies match these filters.',{exact:true}).waitFor();
   await search.fill('Apple');await card.waitFor();await card.click();
   await page.getByRole('heading',{name:/Apple/}).first().waitFor();
   assert.match(await page.locator('#co').innerText(),/AAPL/);
   assert.match(await page.locator('#co').innerText(),/Cupertino/);
   const chart=page.locator('a[href="asset.html?s=AAPL"]');assert.ok(await chart.isVisible(),'profile to chart route');
  });
  await check('asset-chart',async({page,load})=>{
   await load('/asset.html?s=AAPL');await page.locator('.ap-ln').waitFor({state:'attached'});
   const before=await page.locator('.ap-ln').getAttribute('d');
   await page.locator('.ap-seg button[data-k="w"]').click();
   assert.equal(await page.locator('.ap-seg button[data-k="w"]').getAttribute('aria-pressed'),'true');
   assert.notEqual(await page.locator('.ap-ln').getAttribute('d'),before,'range changes rendered series');
   assert.match(await page.locator('.pa-asof,.ap-st').first().innerText(),/Delayed|Live/i);
   await page.locator('#ap-watch').click();await page.getByRole('dialog',{name:/Sign in|Log in/}).waitFor();
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('#ap-watch').getAttribute('aria-pressed'),'false','guest watch does not imply saved follow');
   await load('/asset.html?s=QA_UNKNOWN_ZQVX');
   await page.getByText(/couldn.t find|not found|not available|could not/i).first().waitFor();
  });
  await check('asset-popup',async({page,load})=>{
   await load('/asset.html?s=MSFT&embed=1');await page.locator('.n-chart svg').waitFor({state:'attached'});
   const head=()=>page.evaluate(()=>['.n-h h1','#ap-watch','#ap-watch svg'].map(q=>{const r=document.querySelector(q).getBoundingClientRect();return[r.x,r.y,r.width,r.height].map(Math.round).join()}).join(' | '));
   await page.evaluate(()=>document.fonts.ready);const before=await head();
   // exchange rates arrive after the page and redraw it: name, Watch and star must not move or shrink
   await page.evaluate(()=>window.InvPrefs.setRates({}));assert.equal(await head(),before,'header survives a redraw');
   await page.evaluate(()=>scrollTo(0,400));assert.equal(await head(),before,'header stays put while scrolling');
   await page.evaluate(()=>{window.INVWATCH.has=()=>true;window.InvPrefs.setRates({})});
   assert.equal(await page.locator('#ap-watch').getAttribute('aria-pressed'),'true','saved state survives a redraw');
   assert.doesNotMatch(await page.locator('.n').innerText(),/\u2197/,'arrow is drawn, not an emoji character');
  });
  await check('account-guest',async({page,load})=>{
   await load('/profile.html');await page.getByRole('heading',{name:'Log in to see your profile'}).waitFor();
   await page.locator('#hdr-login').click();const dialog=page.getByRole('dialog',{name:/Sign in|Log in/});await dialog.waitFor();
   const email=dialog.getByRole('textbox',{name:'Email',exact:true});await email.fill('invalid');
   await dialog.getByRole('button',{name:'Send verification code',exact:true}).click();
   await dialog.getByText('Enter a valid email.',{exact:true}).waitFor();
   await email.fill('qa@example.test');await dialog.getByRole('button',{name:'Send verification code',exact:true}).click();
   await dialog.getByText(/Accounts are not connected/).waitFor();
   await page.keyboard.press('Escape');assert.equal(await dialog.isVisible(),false);
   assert.ok(await page.locator('#hdr-login').evaluate(el=>el===document.activeElement),'modal focus returned');
  });
  await check('account-provider-error',async({page,load})=>{
   await load('/pricing.html');await page.locator('#hdr-login').click();const dialog=page.getByRole('dialog',{name:/Sign in|Log in/});
   await dialog.getByRole('button',{name:'Continue with Google',exact:true}).click();
   await dialog.getByText(/Use your email for now/).waitFor();
   await dialog.getByRole('textbox',{name:'Email',exact:true}).fill('qa@example.test');
   const send=dialog.getByRole('button',{name:'Send verification code',exact:true});await send.click();
   await dialog.getByText(/Wait a minute/).waitFor();assert.ok(await send.isEnabled(),'retry enabled after provider failure');
   assert.equal(await page.evaluate(()=>window.qaAuthCalls.length),1,'one OTP call');
   assert.equal(await page.evaluate(()=>window.qaAuthCalls[0].email),'qa@example.test');
  },{account:true});
 }
}finally{
 await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));
 await fs.writeFile(resolve(out,'results.json'),JSON.stringify({site:root,rows},null,2));
}
process.exitCode=rows.some(r=>r.status!=='pass')?1:0;
