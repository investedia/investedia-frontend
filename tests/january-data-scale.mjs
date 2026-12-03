// Browser CPU benchmark for replayed public records. No generated records or snapshots are published.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { launch } from './browser-support.mjs';

const root = resolve(process.env.QA_SITE_ROOT || '.');
const historyRoot = resolve(process.env.QA_HISTORY_ROOT || root);
const output = resolve(process.env.QA_OUTPUT || 'qa/data-scale');
const json = async (dir, path) => JSON.parse(await readFile(resolve(dir,path),'utf8'));
const company = await json(root,'assets/globe/companies-wd-index.json');
const research = await json(historyRoot,'assets/research/events.json');
const verified = await json(historyRoot,'assets/research/verified-events.json');
const news = await json(root,'assets/globe/news-live.json');
const connections = await json(root,'assets/globe/connections.json');
const companyKeys = company.fields.map(field => typeof field === 'string' ? field : field[0]);
const companyId = companyKeys.findIndex(field => ['id','q','qid','slug'].includes(field));
assert.ok(companyId >= 0, 'company identifier field');
const current = [
  ['companies', company.rows, row => row[companyId]],
  ['historical public events', research.events.concat(verified), row => row.id || row.event_id],
  ['news', news.stories, row => row.id],
  ['connections', connections.connections, row => row.id],
];
const audit = current.map(([name, rows, key]) => {
  const keys = rows.map(key);
  return { name, rows:rows.length, missing:keys.filter(value => !value).length,
    duplicateKeys:keys.length-new Set(keys).size };
});

const browser = await launch();
const metrics = [];
try {
  const page = await browser.newPage();
  for (const [name, records] of current.slice(0,2)) {
    // Benchmark the Historical Explorer list projection. Article details stay out of list payload estimates.
    const rows = name === 'companies' ? records
      : records.map(({id,event_id,date,title,type,countries}) => ({id:id||event_id,date,title,type,countries}));
    const sizes = name==='companies'?[rows.length,25000,50000,100000]:[rows.length,1000,10000,50000];
    await page.evaluate(source => { window.qaBenchmarkRows = source; }, rows);
    for (const size of sizes) {
      const result = await page.evaluate(({ size, isCompany, companyId }) => {
        const source = window.qaBenchmarkRows;
        const encoded = JSON.stringify(Array.from({length:size}, (_,i) => source[i%source.length]));
        const samples = [];
        for (let run=0;run<13;run++) {
          const start = performance.now();
          const parsed = JSON.parse(encoded);
          const parsedAt = performance.now();
          // Use positional keys for load replay so duplicate source IDs do not erase rows.
          const index = new Map(parsed.map((row,i) => [i,isCompany?row[companyId]:row.date]));
          const count = index.size;
          if (run>1) samples.push({parse:parsedAt-start,index:performance.now()-parsedAt,count});
        }
        const pct = (field,p) => {
          const sorted = samples.map(sample=>sample[field]).sort((a,b)=>a-b);
          return Number(sorted[Math.ceil(sorted.length*p)-1].toFixed(2));
        };
        return {count:samples[0].count,bytes:new TextEncoder().encode(encoded).length,
          parseP50Ms:pct('parse',.5),parseP95Ms:pct('parse',.95),
          indexP50Ms:pct('index',.5),indexP95Ms:pct('index',.95)};
      }, { size, isCompany:name==='companies', companyId });
      assert.equal(result.count,size);
      const row = {name,rows:size,...result};
      metrics.push(row);
      console.log(JSON.stringify(row));
    }
  }
} finally { await browser.close(); }
const evidence = { audit, freshness:{news:news.updated_at,connections:connections.generated_at,companies:company.built}, metrics };
await mkdir(output,{recursive:true});
await writeFile(resolve(output,'results.json'),JSON.stringify(evidence,null,2)+'\n');
console.log(JSON.stringify(evidence));
