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
  window.InvSearch={search};
})();
