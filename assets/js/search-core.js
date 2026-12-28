/* Shared pure ranking engine. Used unchanged by browser Worker and offline benchmark. */
(function (scope) {
  'use strict';
  const normalize = s => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  const stop = new Set(['the', 'a', 'an', 'of', 'in', 'and', 'for', 'to']);
  function distance(a, b, max = 1) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    // Restricted Damerau distance also handles common transposed characters.
    let prev2, prev = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(cur[j-1]+1, prev[j]+1, prev[j-1]+(a[i-1] !== b[j-1]));
        if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) cur[j] = Math.min(cur[j], prev2[j-2]+1);
      }
      prev2 = prev; prev = cur;
    }
    return prev[b.length];
  }
  function decode(hits) {
    if(Array.isArray(hits))return hits;
    const bytes=atob(hits || ''),out=[];let value=0,shift=0,id=0;
    for(let i=0;i<bytes.length;i++){
      const byte=bytes.charCodeAt(i);value+=(byte&127)*2**shift;
      if(byte&128){shift+=7;}else{id+=Math.floor(value/16);out.push([id,value%16]);value=0;shift=0;}
    }
    return out;
  }
  const binary = text => { const raw = atob(text || ''), out = new Uint8Array(raw.length); for (let i=0;i<raw.length;i++) out[i] = raw.charCodeAt(i); return out; };
  // Rice-coded gaps, one group per weight (pack_postings in tools/search/build_index.py). `count` documents in all.
  const WEIGHTS = [2, 8, 10];
  function unpackPostings(text, count) {
    const data = binary(text), out = []; let at = 0;
    const bit = () => { if (at >= data.length*8) throw Error('Search index unavailable'); const b = data[at>>3] >> (7-(at&7)) & 1; at++; return b; };
    const bits = n => { let v = 0; while (n--) v = v*2 + bit(); return v; };
    while (out.length < count) {
      const weight = WEIGHTS[bits(2)], k = bits(5);
      let zeros = 0; while (!bit()) zeros++;
      let left = 2**zeros + bits(zeros), id = -1;
      while (left--) { let q = 0; while (bit()) q++; id += q*2**k + bits(k) + 1; out.push([id, weight]); }
    }
    return out;
  }
  // Format 2 manifest -> the lookup tables the ranking uses. Word order is the published order, as in format 1.
  function expand(m) {
    const terms = Object.create(null), counts = m.terms.counts, sizes = m.terms.buckets; let word = '', bucket = 0, place = 0;
    if (counts.length) m.terms.words.split(' ').forEach((coded, i) => {
      word = word.slice(0, parseInt(coded[0], 36)) + coded.slice(1);
      if (place === sizes[bucket]) { bucket++; place = 0; }
      terms[word] = [bucket, counts[i], place++];
    });
    const entities = Object.create(null); let id = 0;
    m.entities.names.forEach((name, i) => { id += m.entities.steps[i]; (entities[name] ||= []).push(id); });
    const f = m.facets, day = binary(f.dayNumbers), n = m.count, facets = Array(n);
    for (let i=0;i<n;i++) facets[i] = [f.categories.charCodeAt(i)-48, f.days[day[i]*256+day[n+i]], f.topics.charCodeAt(i)-48];
    return {...m, terms, entities, facets};
  }
  function urlFrom(templates, code, id) {
    if (typeof code !== 'number') return code;
    const key = id.slice(id.indexOf(':')+1);
    return templates[code].replace('{k}', () => key).replace('{e}', () => encodeURIComponent(key));
  }
  function record(manifest, shard, row, facet) {
    const col = n => Array.isArray(shard[n]) ? shard[n][row] : shard[n] ?? '', id = shard[0] + shard[1][row], rest = col(5), day = String(facet[1]).padStart(8, '0');
    const date = rest[0] === '=' ? rest.slice(1) : facet[1] ? day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6)+rest : '';
    return {id, title:col(2), url:urlFrom(manifest.urlTemplates, col(3), id), summary:col(4), date, category:manifest.categoryKeys[facet[0]], topic:manifest.topicKeys[facet[2]], status:col(6), catalogue:col(7), anchor:col(8), source:col(9)};
  }
  function create(manifest, get) {
    // Format 1 stays readable: right after a release a new script can still meet the previous index.
    if (manifest.schema !== 1 && manifest.schema !== 2) throw Error('Search was updated. Please reload the page.');
    const columns = manifest.schema === 2;
    if (columns) manifest = expand(manifest);
    const postings = (loaded, t) => { const shard = loaded.get('p-'+terms[t][0]+'.json'); return columns ? unpackPostings(shard[terms[t][2]], terms[t][1]) : decode(shard[t]); };
    const terms = manifest.terms, words = Object.keys(terms), lengths = new Map(), memo = new Map();
    for (const w of words) { const list = lengths.get(w.length) || []; list.push(w); lengths.set(w.length, list); }
    async function search(query, options = {}) {
      const q = normalize(String(query).slice(0, 256)), limit = Math.max(1, Math.min(100, options.limit || 40));
      const key = JSON.stringify([q, options.category || '', options.topic || '', options.from || '', options.to || '', limit]);
      if (memo.has(key)) return memo.get(key);
      // A suffix absent from source data is not an exchange-qualified ticker match.
      // Offer a known base-symbol company as a clearly labelled suggestion instead.
      const qualified = /^([a-z0-9]{2,12})\.([a-z]{1,4})$/i.exec(String(query).trim());
      if (qualified && !manifest.entities?.[q]?.length && (!options.category || options.category === 'companies')) {
        const base = normalize(qualified[1]), ids = manifest.entities?.[base] || [];
        if (ids.length) {
          const suggestion = await search(base, {...options, category:'companies'});
          return {...suggestion, results:suggestion.results.map(r=>({...r, notice:'Company suggestion · exchange suffix not verified'})), notice:'Exchange-qualified symbol not in the published data'};
        }
      }
      let parts = q.split(' ').filter(t => t && !stop.has(t)).slice(0, 8);
      let category = options.category || '', from = options.from || '', to = options.to || '';
      for (const v of [from, to]) if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0,10) !== v)) throw Error('Use an ISO calendar date');
      if (from && to && from > to) throw Error('Start date must precede end date');
      const year = /\b(since|before|after|until)\b/.test(q) ? null : parts.find(t => /^(19|20)\d{2}$/.test(t));
      if (year && !from && !to) { from = year+'-01-01'; to = year+'-12-31'; parts = parts.filter(t => t !== year); }
      const intents = {projects:'projects', companies:'companies', courses:'courses', lessons:'lessons', glossary:'glossary', articles:'articles', events:'articles', cities:'cities', countries:'countries', resources:'resources'};
      for (const p of parts) if (intents[p] && (!category || category === intents[p])) { category = intents[p]; parts = parts.filter(t => t !== p); break; }
      if (!parts.length && !category && !from && !to) return {results: [], total: 0, category, from, to, version: manifest.version};
      const groups = parts.map((p, index) => {
        const variants = new Map();
        if (terms[p]) variants.set(p, 1);
        // Multiword ticker expansion is an AND phrase group, handled below as one canonical token.
        const alias = manifest.aliases[p];
        if (alias && !alias.includes(' ') && terms[alias]) variants.set(alias, .88);
        // Last-word completion, bounded to eight candidates; no fuzzy matching of short tickers/numbers.
        if (index === parts.length - 1 && p.length >= 2 && !terms[p]) {
          words.filter(w => w.startsWith(p)).sort((a,b) => terms[b][1]-terms[a][1] || a.localeCompare(b)).slice(0,8).forEach(w => variants.set(w,.7));
        }
        if (!terms[p] && p.length >= 4 && !/^\d+$/.test(p)) {
          const max = p.length >= 8 ? 2 : 1, candidates = [];
          for (let n=p.length-max;n<=p.length+max;n++) for (const w of lengths.get(n) || []) {
            const d = distance(p,w,max); if (d<=max) candidates.push([w,d]);
          }
          candidates.sort((a,b)=>a[1]-b[1] || terms[b[0]][1]-terms[a[0]][1]).slice(0,4).forEach(([w,d])=>variants.set(w,d===1?.55:.35));
        }
        return {variants:[...variants], aliasTokens:alias?.includes(' ')?alias.split(' ').filter(t=>!stop.has(t)):[]};
      });
      if (groups.some(g => !g.variants.length && (!g.aliasTokens.length || g.aliasTokens.some(t=>!terms[t])))) return {results: [], total: 0, category, from, to, version: manifest.version};
      const shardNames = [...new Set(groups.flatMap(g=>[...g.variants.map(([t])=>t),...g.aliasTokens.filter(t=>terms[t])].map(t=>'p-'+terms[t][0]+'.json')))];
      const loaded = new Map();
      // Four requests at a time bounds mobile connection and parse pressure.
      for (let i=0;i<shardNames.length;i+=4) await Promise.all(shardNames.slice(i,i+4).map(async name=>loaded.set(name,await get(manifest.files[name]))));
      const hits = groups.map(g => {
        const scores = new Map();
        for (const [t, penalty] of g.variants) for (const [id, weight] of postings(loaded, t)) {
          const score = penalty * weight * (1 + Math.log(1 + manifest.count / (1 + terms[t][1])));
          scores.set(id, Math.max(scores.get(id) || 0, score));
        }
        if(g.aliasTokens.length && g.aliasTokens.every(t=>terms[t])){
          const aliasMaps=g.aliasTokens.map(t=>new Map(postings(loaded, t))).sort((a,b)=>a.size-b.size);
          for(const [id,weight] of aliasMaps[0]){
            if(aliasMaps.every(m=>m.has(id))){
              const score=.88*weight*(1+Math.log(1+manifest.count/(1+Math.max(...g.aliasTokens.map(t=>terms[t][1])))));
              scores.set(id,Math.max(scores.get(id)||0,score));
            }
          }
        }
        return scores;
      }).sort((a,b)=>a.size-b.size);
      const exactEntities=new Set(manifest.entities?.[q] || []);
      const typoEntities=new Set();
      if(parts.length===1 && !terms[parts[0]])for(const [v,penalty] of groups[0]?.variants||[])if(penalty<=.55)for(const id of manifest.entities?.[v]||[])typoEntities.add(id);
      const candidates = [];
      for (const [id, initial] of (hits[0] || new Map(manifest.facets.map((_,id)=>[id,0])))) {
        let score=initial, match=true;
        for(let i=1;i<hits.length;i++){if(!hits[i].has(id)){match=false;break;}score+=hits[i].get(id);}
        if(match)candidates.push({id,score:score+(exactEntities.has(id)?160:typoEntities.has(id)?85:0)});
      }
      const fromDay = Number(from.replaceAll('-', '')), toDay = Number(to.replaceAll('-', ''));
      const eligible = candidates.filter(({id}) => {
        const [catCode, date, topicCode] = manifest.facets[id];
        const cat=manifest.categoryKeys?manifest.categoryKeys[catCode]:catCode, topic=manifest.topicKeys?manifest.topicKeys[topicCode]:topicCode;
        return (!options.topic || topic === options.topic) && (!category || cat === category) && (!(from || to) || (date && (!from || date >= fromDay) && (!to || date <= toDay)));
      });
      eligible.sort((a,b)=>b.score-a.score || manifest.facets[b.id][1]-manifest.facets[a.id][1] || a.id-b.id);
      const results=[]; let total=0;
      // Metadata is needed for filters; only hydrate matching document shards.
      const docShards = new Map(), selected=eligible.slice(0,limit+12);
      const shardIds=[...new Set(selected.map(({id})=>Math.floor(id/manifest.documentShardSize)))];
      for(let i=0;i<shardIds.length;i+=4)await Promise.all(shardIds.slice(i,i+4).map(async shard=>docShards.set(shard,await get(manifest.files['d-'+shard+'.json']))));
      for (const {id,score} of selected) {
        const shard = Math.floor(id/manifest.documentShardSize);
        const raw=columns?null:docShards.get(shard)[id%manifest.documentShardSize];
        const v2=!columns&&manifest.documentFormat==='tuple-v2',url=v2&&typeof raw[2]==='number'?manifest.urlTemplates[raw[2]].replace('{k}',raw[0].slice(raw[0].indexOf(':')+1)):raw?.[2],doc=columns?record(manifest,docShards.get(shard),id%manifest.documentShardSize,manifest.facets[id]):(v2||manifest.documentFormat==='tuple-v1')?{id:raw[0],title:raw[1],url,summary:raw[3],date:raw[4],category:manifest.categoryKeys[raw[5]],topic:manifest.topicKeys[raw[6]],status:raw[7]??'',catalogue:raw[8]??'',anchor:raw[9]??'',source:raw[10]??''}:raw;
        total++;
        const title=normalize(doc.title), phrase=parts.join(' ');
        let boost=title===phrase?100:title.includes(phrase)?25:0;
        if (['companies','countries','cities'].includes(doc.category) && title.startsWith(phrase) && parts.length===1) boost+=70*phrase.length/title.length;
        if (/market crash|bank collapse/.test(phrase) && doc.topic==='markets') boost+=18;
        results.push({...doc,score:score+boost});
      }
      results.sort((a,b)=>b.score-a.score || (b.date||'').localeCompare(a.date||'') || a.id.localeCompare(b.id));
      const value={results:results.slice(0,limit),total:eligible.length,category,from,to,version:manifest.version};
      memo.set(key,value); if(memo.size>64)memo.delete(memo.keys().next().value);
      return value;
    }
    return {search};
  }
  scope.InvSearchCore={normalize,distance,create,expand,unpackPostings,record};
})(typeof self !== 'undefined' ? self : globalThis);
