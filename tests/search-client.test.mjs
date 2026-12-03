import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const code=fs.readFileSync(new URL('../assets/js/search-client.js',import.meta.url),'utf8');
test('small catalogue suggestions use exact ticker, typo and category without opening the full index',async()=>{
 const rows=[['company:nvidia','Nvidia','companies/nvidia','companies','Technology',['NVDA'],''],['wd-project:Q1','River Dam','https://www.wikidata.org/wiki/Q1','projects','Nigeria · Hydro energy',[],'Hydro energy']];
 const loads=[];const context={document:{currentScript:{src:'https://test.invalid/assets/search-client.js'}},URL,window:{},fetch:async u=>{loads.push(String(u));return {ok:true,json:async()=>({rows})}}};
 vm.runInNewContext(code,context);
 const s=context.window.InvSearch.suggest;
 assert.equal((await s('NVDA'))[0].id,'company:nvidia');
 assert.equal((await s('nvidai'))[0].id,'company:nvidia');
 assert.equal((await s('Nigeria energy projects'))[0].id,'wd-project:Q1');
 assert.equal((await s('NVDA',{category:'projects'})).length,0);
 assert.equal((await s('NVDA',{from:'2020-01-01'})).length,0);
 assert.deepEqual(loads,['https://test.invalid/assets/search/suggestions-hot.json','https://test.invalid/assets/search/suggestions-projects.json']);
});
