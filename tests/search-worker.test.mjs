import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../assets/js/search-worker.js',import.meta.url),'utf8');
function fixture(fetch){
 const messages=[],ctx={URL,AbortController,setTimeout,clearTimeout,performance,importScripts(){},fetch,self:{location:{href:'https://local.invalid/assets/search-worker.js',origin:'https://local.invalid'},postMessage(m){messages.push(m);}},InvSearchCore:{create(manifest,get){return {async search(){await get('chunk.json');return {results:[],version:manifest.version};}};}}};
 vm.runInNewContext(source,ctx);return {messages,send:id=>ctx.self.onmessage({data:{id,query:'Nvidia',options:{},manifestURL:'https://local.invalid/assets/search/manifest.json'}})};
}
test('worker refreshes manifest after an unavailable old shard and reuses successful chunks',async()=>{
 let manifests=0,chunks=0;
 const f=fixture(async url=>{
  if(String(url).endsWith('manifest.json'))return new Response(JSON.stringify({version:++manifests}));
  chunks++;return chunks===1?new Response('',{status:404}):new Response('{}');
 });
 await f.send(1);await f.send(2);await f.send(3);
 assert.match(f.messages[0].error,/unavailable/);assert.equal(f.messages[1].value.version,2);assert.equal(f.messages[2].value.version,2);
 assert.equal(manifests,2);assert.equal(chunks,2);
});
test('concurrent searches share manifest and pending shard downloads',async()=>{
 let manifests=0,chunks=0;
 const f=fixture(async url=>{
  if(String(url).endsWith('manifest.json')){manifests++;return new Response('{"version":1}');}
  chunks++;await Promise.resolve();return new Response('{}');
 });
 await Promise.all([f.send(1),f.send(2)]);
 assert.equal(manifests,1);assert.equal(chunks,1);assert.equal(f.messages.length,2);
});
