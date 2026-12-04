import { createHash } from 'node:crypto';

const hash = data => createHash('sha256').update(data).digest('hex');

export async function packObjects(paths, read, maxBytes = 8 * 1024 * 1024) {
  const entries = new Map(), packs = new Map();
  let members = [], size = 0;
  const flush = () => {
    if (!members.length) return;
    const body = Buffer.concat(members.map(member => member.body), size);
    const key = hash(body);
    packs.set(key, body);
    for (const { path, entry } of members) entries.set(path, { ...entry, key });
    members = [];
    size = 0;
  };
  for (const path of [...new Set(paths)].sort()) {
    const body = await read(path);
    if (!Buffer.isBuffer(body) || !body.length || body.length > maxBytes) {
      throw new Error('Invalid pack member: ' + path);
    }
    if (size + body.length > maxBytes) flush();
    members.push({ path, body, entry: { offset: size, length: body.length, hash: hash(body) } });
    size += body.length;
  }
  flush();
  return { entries, packs };
}

export async function readMember(entries, path, readRange) {
  const entry = entries.get(path);
  if (!entry) return null;
  const bytes = await readRange(entry.key, entry.offset, entry.length);
  if (!bytes || bytes.length !== entry.length || hash(bytes) !== entry.hash) {
    throw new Error('Pack member integrity failure: ' + path);
  }
  return bytes;
}

export function memoryRange(packs) {
  return (key, offset, length) => packs.get(key)?.subarray(offset, offset + length);
}
