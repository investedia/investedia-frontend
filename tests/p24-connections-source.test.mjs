import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../assets/js/connections-source.js',import.meta.url),'utf8');
const snapshot=JSON.parse(fs.readFileSync(new URL('../assets/globe/connections.json',import.meta.url)));
function scenario(mode){
 const seen=[],timers=new Map(),cleared=[],window={INV_CONFIG:{apiBaseUrl:'https://api.investedia.com'}};
 let i=0;
 const setTimeout=(fn,ms)=>{if(ms===300){queueMicrotask(fn);return ++i;}const key=++i;timers.set(key,{fn,ms});return key;};
 const clearTimeout=id=>{cleared.push(timers.get(id)?.ms);timers.delete(id);};
 const fetch=async (url,{signal})=>{
  const u=String(url);seen.push(u);if(mode==='fail'&&u.startsWith('https:'))throw Error('offline');
  return {ok:true,json:async()=>{
   // Simulate a body still arriving after the 5-second header deadline.
   assert.ok([...timers.values()].every(t=>t.ms!==5000));
   assert.ok([...timers.values()].some(t=>t.ms===30000));assert.equal(signal.aborted,false);
   return snapshot;
  }};
 };
 vm.runInNewContext(source,{window,URL,AbortController,setTimeout,clearTimeout,fetch,Number,Date,Map,Set});
 return {api:window.InvConnectionsSource,seen,timers,cleared};
}
test('recent path is default, full history requires explicit opt-in, slow body uses separate budget',async()=>{
 const s=scenario('ok');await s.api.load();await s.api.load(null,{full:true});
 assert.deepEqual(s.seen,['https://api.investedia.com/v1/connections?window=48h','https://api.investedia.com/v1/connections']);
 assert.deepEqual(s.cleared,[5000,30000,5000,30000]);assert.equal(s.timers.size,0);
});
test('failed recent call retries once then uses untouched snapshot; full reads never fetch recent fallback',async()=>{
 const s=scenario('fail'),r=await s.api.load();
 assert.equal(r.connectionSource,'static');assert.equal(r.generated_at,snapshot.generated_at);
 assert.deepEqual(s.seen,['https://api.investedia.com/v1/connections?window=48h','https://api.investedia.com/v1/connections?window=48h','connections.json']);
 await assert.rejects(s.api.load(null,{full:true}));
 assert.deepEqual(s.seen.slice(-2),['https://api.investedia.com/v1/connections','https://api.investedia.com/v1/connections']);
});
