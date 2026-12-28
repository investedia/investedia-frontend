'use strict';
// ?f= is the index format (SCHEMA in tools/search/build_index.py): the offline cache must not answer with an older script.
importScripts('search-core.js?f=2');
let engine, base, init;
const cache = new Map(), pending = new Map(); let bytes = 0;
async function get(name) {
  if (cache.has(name)) { const v=cache.get(name);cache.delete(name);cache.set(name,v);return v.data; }
  if (pending.has(name)) return pending.get(name);
  const task=(async()=>{
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    let response, raw;
    try{response=await fetch(new URL(name,base), {credentials:'same-origin',cache:'force-cache',signal:controller.signal});
      if(!response.ok)throw Error('Search index unavailable');
      raw=await response.text();
    }finally{clearTimeout(timeout);}
    if(!response.ok)throw Error('Search index unavailable');
    const data=JSON.parse(raw), size=raw.length*2;
    if(size<12*1024*1024){cache.set(name,{data,size});bytes+=size;while(bytes>12*1024*1024){const key=cache.keys().next().value;bytes-=cache.get(key).size;cache.delete(key);}}
    return data;
  })();pending.set(name,task);
  try{return await task;}finally{pending.delete(name);}
}
self.onmessage=async({data})=>{
  const {id,query,options,manifestURL}=data;
  try {
    if(!init)init=(async()=>{
      const url=new URL(manifestURL,self.location.href);
      if(url.origin!==self.location.origin)throw Error('Search must be same-origin');
      base=new URL('./',url);
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
      try{const r=await fetch(url,{cache:'no-cache',signal:controller.signal});if(!r.ok)throw Error('Search catalogue unavailable');
        engine=InvSearchCore.create(await r.json(),get);
      }finally{clearTimeout(timeout);}
    })().catch(e=>{init=null;throw e;});
    await init;
    const started=performance.now(), value=await engine.search(query,options);
    self.postMessage({id,value:{...value,elapsedMs:performance.now()-started}});
  }catch(error){init=null;engine=null;self.postMessage({id,error:error.message});}
};
