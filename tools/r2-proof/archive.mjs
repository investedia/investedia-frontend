import { createHash } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = async file => JSON.parse(await readFile(file, 'utf8'));
const absent = error => error.code === 'ENOENT';
const validId = value => /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
const allowed = /^\/assets\/(?:history\/articles\/[0-9]{4}-[0-9]+-[a-f0-9]+|globe\/library-days\/(?:ids|[0-9]{4}-[0-9]{2}-[0-9]{2}))\.json$/;

export async function collectArchive(site) {
  const index = await json(join(site, 'assets/history/index.json'));
  const dir = 'assets/globe/library-days';
  return [
    ...index.articles.map(item => '/assets/history/' + item.file),
    ...(await readdir(join(site, dir))).filter(name => name.endsWith('.json')).map(name => '/' + dir + '/' + name),
  ].sort();
}

export function archiveStore(root) {
  const pointer = join(root, 'current.json');
  const releases = join(root, 'releases');
  const blob = entry => join(root, 'objects', entry.hash + '.json');
  async function manifest(id) {
    if (!validId(id)) throw new Error('Invalid release identifier');
    return json(join(releases, id + '.json'));
  }
  async function active() {
    return json(pointer).catch(error => { if (!absent(error)) throw error; return { current: null, previous: null }; });
  }
  async function lock(action) {
    await mkdir(root, { recursive:true });
    const path = join(root, '.pointer.lock');
    const handle = await open(path, 'wx');
    try { return await action(); }
    finally { await handle.close(); await unlink(path); }
  }
  async function transition(id, expected) {
    return lock(async () => {
      const state = await active();
      if (state.current !== expected) throw new Error('Release pointer changed');
      if (id === expected) throw new Error('Release is already active');
      const next = await manifest(id);
      for (const entry of Object.values(next.entries)) {
        const bytes = await readFile(blob(entry));
        if (bytes.length !== entry.bytes || digest(bytes) !== entry.hash) throw new Error('Release object integrity failure');
      }
      const result = { current:id, previous:state.current };
      await writeFile(pointer+'.tmp', JSON.stringify(result));
      await rename(pointer+'.tmp', pointer);
      return result;
    });
  }
  return {
    async stage(site, id, paths) {
      if (!validId(id) || new Set(paths).size !== paths.length || paths.some(path => !allowed.test(path))) {
        throw new Error('Invalid release identifier or archive path');
      }
      await mkdir(releases, {recursive:true});
      await mkdir(join(root,'objects'), {recursive:true});
      const entries = {};
      for (const path of [...paths].sort()) {
        const bytes = await readFile(join(site,path.slice(1)));
        const entry = { hash:digest(bytes), bytes:bytes.length };
        entries[path] = entry;
        await writeFile(blob(entry), bytes, {flag:'wx'})
          .catch(error => { if (error.code !== 'EEXIST') throw error; });
      }
      await writeFile(join(releases,id+'.json'),JSON.stringify({id,entries}),{flag:'wx'});
      return entries;
    },
    active,
    promote:transition,
    async rollback(expected) {
      const state = await active();
      if (!state.previous) throw new Error('No previous release');
      return transition(state.previous, expected);
    },
    async serve(request, staticFallback = () => null) {
      const path = new URL(request.url).pathname;
      if (!allowed.test(path)) return null;
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response(null,{status:405,headers:{allow:'GET, HEAD','cache-control':'no-store'}});
      }
      const unavailable = () => new Response(null,{status:503,headers:{'cache-control':'no-store','retry-after':'30'}});
      let entry;
      try {
        const {current} = await active();
        if (!current) return unavailable();
        entry = (await manifest(current)).entries[path];
      } catch { return unavailable(); }
      // An absent manifest entry is withdrawn or unknown. Never resurrect it with fallback.
      if (!entry) return new Response(null,{status:404,headers:{'cache-control':'no-store','x-robots-tag':'noindex'}});
      const valid = bytes => bytes && bytes.length === entry.bytes && digest(bytes) === entry.hash;
      let bytes;
      try { bytes = await readFile(blob(entry)); } catch {}
      if (!valid(bytes)) {
        try { bytes = await staticFallback(path); } catch { return unavailable(); }
        if (!valid(bytes)) return unavailable();
      }
      const etag = '"' + entry.hash + '"';
      const headers = {'etag':etag,'content-type':'application/json; charset=utf-8','cache-control':'public, max-age=0, must-revalidate'};
      const tags = request.headers.get('if-none-match')?.split(',').map(tag => tag.trim().replace(/^W\//,'')) || [];
      if (tags.includes(etag) || tags.includes('*')) return new Response(null,{status:304,headers});
      headers['content-length'] = String(entry.bytes);
      return new Response(request.method==='HEAD'?null:bytes,{headers});
    },
  };
}
