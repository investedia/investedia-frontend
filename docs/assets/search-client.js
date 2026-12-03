// No index or Worker is loaded until a search is requested. No queries leave this origin.
(() => {
  const source = document.currentScript.src, root = new URL('../', source);
  const manifestURL = new URL('assets/search/manifest.json', root).href;
  let worker, sequence=0; const pending=new Map();
  function search(query,options={}){
    if(!worker){
      worker=new Worker(new URL('search-worker.js',source));
      worker.onmessage=({data})=>{const task=pending.get(data.id);if(!task)return;pending.delete(data.id);clearTimeout(task.timer);data.error?task.reject(Error(data.error)):task.resolve(data.value);};
      worker.onerror=()=>{for(const t of pending.values()){clearTimeout(t.timer);t.reject(Error('Search could not start. Please try again.'));}pending.clear();worker.terminate();worker=null;};
    }
    const id=++sequence;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Search timed out. Please try again.'));},20000);
      pending.set(id,{resolve,reject,timer});worker.postMessage({id,query,options,manifestURL});
    });
  }
  let suggestions;
  const norm=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  async function suggest(query, options={}){
    const q=norm(query);if(q.length<2||options.from||options.to)return [];
    if(!suggestions)suggestions=fetch(new URL('assets/search/suggestions.json',root),{cache:'no-cache',credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('Suggestions unavailable');return r.json();}).then(d=>d.rows.map(r=>({id:r[0],title:r[1],url:r[2],category:r[3],summary:r[4],names:[norm(r[1]),...r[5].map(norm)],text:norm(r[4]+' '+r[6])}))).catch(e=>{suggestions=null;throw e;});
    const rows=await suggestions, words=q.split(' ').filter(x=>!['the','of','in','projects','companies','countries'].includes(x));
    const category=options.category||(/\bprojects\b/.test(q)?'projects':'');
    const hits=[];
    for(const r of rows){
      if(category&&r.category!==category)continue;
      let score=0, exact=r.names.some(n=>n===q);
      if(exact)score=200;
      else if(r.names.some(n=>n.startsWith(q)))score=100;
      else if(words.length&&words.every(w=>r.names.some(n=>n.includes(w))||r.text.includes(w)))score=45;
      if(score)hits.push({id:r.id,title:r.title,url:r.url,category:r.category,summary:r.summary,score});
    }
    if(!hits.length&&q.length>=4&&q.length<=24&&!q.includes(' ')){
      const near=(a,b)=>{if(Math.abs(a.length-b.length)>1)return false;let i=0,j=0,d=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++d>1)return false;if(a.length===b.length){if(a[i]===b[j+1]&&a[i+1]===b[j]){i+=2;j+=2;}else{i++;j++;}}else if(a.length>b.length)i++;else j++;}return d+(a.length-i)+(b.length-j)<=1;};
      for(const r of rows)if((!category||r.category===category)&&r.names.some(n=>!n.includes(' ')&&near(q,n)))hits.push({id:r.id,title:r.title,url:r.url,category:r.category,summary:r.summary,score:30});
    }
    return hits.sort((a,b)=>b.score-a.score||a.title.length-b.title.length||a.id.localeCompare(b.id)).slice(0,8);
  }
  window.InvSearch={search,suggest};
})();
