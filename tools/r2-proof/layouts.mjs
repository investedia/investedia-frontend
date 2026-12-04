import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

export const tokens = value => [...new Set(String(value).normalize('NFKD').replace(/\p{M}/gu,'')
  .toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])];
const key = term => createHash('sha256').update(term).digest('hex').slice(0,2);
const bytes = value => Buffer.byteLength(JSON.stringify(value));

// Prototype ordering is intentionally deterministic source order. Production ranking is unchanged.
export function searchLayout(documents, pageSize = 128) {
  const docs = [];
  const terms = new Map();
  for (const document of documents) {
    const ordinal = docs.length;
    docs.push(document);
    for (const term of tokens(document.title)) {
      if (!terms.has(term)) terms.set(term, []);
      terms.get(term).push(ordinal);
    }
  }
  const objects = new Map();
  for (let i=0;i<docs.length;i+=pageSize) objects.set('docs/'+i/pageSize,docs.slice(i,i+pageSize));
  for (const [term, rows] of terms) {
    const dictionary = 'terms/'+key(term);
    if (!objects.has(dictionary)) objects.set(dictionary,Object.create(null));
    objects.get(dictionary)[term] = rows.length;
    const path = 'post/'+encodeURIComponent(term)+'/';
    for(let i=0;i<rows.length;i+=pageSize) {
      const ids=rows.slice(i,i+pageSize);
      // Each page is independently decodable; gaps are packed as unsigned varints.
      const packed=[];
      let previous=0;
      for(const id of ids){
        let delta=id-previous;
        while(delta>=128){packed.push((delta&127)|128);delta>>>=7;}
        packed.push(delta);
        previous=id;
      }
      objects.set(path+i/pageSize,Buffer.from(packed).toString('base64'));
    }
  }
  return { manifest:{ version:1, count:docs.length, pageSize }, objects };
}

export async function search(manifest, get, query, limit=12) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 40) throw new RangeError('Invalid result limit');
  const terms=tokens(query).slice(0,8);
  if (!terms.length) return [];
  const {pageSize}=manifest;
  const catalogs=new Map();
  const streams=[];
  for(const term of terms) {
    const path='terms/'+key(term);
    if(!catalogs.has(path)) catalogs.set(path,await get(path));
    const count=catalogs.get(path)?.[term];
    if(!count)return [];
    streams.push({term,count,index:0,page:null});
  }
  async function next(stream) {
    if(stream.index>=stream.count)return Infinity;
    if(stream.index%pageSize===0) {
      const packed=Buffer.from(await get('post/'+encodeURIComponent(stream.term)+'/'+Math.floor(stream.index/pageSize)),'base64');
      stream.page=[];
      let id=0, delta=0, shift=0;
      for (const b of packed) {
        delta+=(b&127)*2**shift;
        if(b&128) {shift+=7;continue;}
        id+=delta;stream.page.push(id);delta=shift=0;
      }
      if(stream.page.length!==Math.min(pageSize,stream.count-stream.index)) throw new Error('Invalid posting page');
    }
    return stream.page[stream.index++%pageSize];
  }
  const values=await Promise.all(streams.map(next));
  const ids=[];
  while(ids.length<limit && values.every(Number.isFinite)) {
    const target=Math.max(...values);
    if(values.every(id=>id===target)) {ids.push(target);values[0]=await next(streams[0]);}
    for(let i=0;i<values.length;i++)while(values[i]<target)values[i]=await next(streams[i]);
  }
  const pages=new Map();
  for(const id of ids) {
    const page=Math.floor(id/pageSize);
    if(!pages.has(page))pages.set(page,await get('docs/'+page));
  }
  return ids.map(id=>pages.get(Math.floor(id/pageSize))[id%pageSize]);
}

export function facilityLayout(records, sources, maxBytes=48*1024) {
  const cells=new Map(), ids=new Set();
  for(const record of records) {
    const {id,la,lo,s}=record;
    if(typeof id!=='string' || !id || ids.has(id) || !record.published || !sources[s] ||
      !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la)>90 || Math.abs(lo)>180) {
      throw new Error('Invalid or duplicate facility');
    }
    ids.add(id);
    const cell=cellAt(la,lo);
    if(!cells.has(cell))cells.set(cell,[]);
    cells.get(cell).push(record);
  }
  const directory=Object.create(null), objects=new Map();
  for(const [cell,rows] of cells) {
    let page=[], size=2, ordinal=0;
    const flush=()=>{objects.set('detail/'+cell+'/'+ordinal++,page);page=[];size=2;};
    for(const row of rows) {
      const length=bytes(row);
      if(length+2>maxBytes)throw new Error('Facility record exceeds page budget');
      if(size+length+(page.length?1:0)>maxBytes)flush();
      size+=length+(page.length?1:0);
      page.push(row);
    }
    if(page.length)flush();
    directory[cell]=ordinal;
  }
  return { manifest:{count:ids.size,sources,directory}, objects };
}

export const cellAt=(lat,lon)=>Math.min(89,Math.floor((lat+90)/2))+'_'+Math.min(179,Math.floor((lon+180)/2));
export function transferStats(objects) {
  let total=0,max=0,gzip=0;
  for (const value of objects.values()) {
    const content=Buffer.from(JSON.stringify(value));
    total+=content.length;
    max=Math.max(max,content.length);
    gzip+=gzipSync(content,{level:1}).length;
  }
  return {files:objects.size,total,max,gzip};
}
