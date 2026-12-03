import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const origin = new URL(process.env.INV_STAGE_PUBLIC_ORIGIN || 'https://invalid.example');
assert.ok(origin.protocol === 'https:' && origin.pathname === '/' && !origin.username &&
  !origin.password && !origin.search && !origin.hash &&
  /^(?:preview-globe\.investedia|(?:[a-z0-9-]+\.)?[a-z0-9-]+-staging)\.pages\.dev$/.test(origin.hostname),
  'Set the exact isolated Pages staging origin');
const accessId = process.env.INV_STAGE_ACCESS_ID;
const accessSecret = process.env.INV_STAGE_ACCESS_SECRET;
assert.equal(Boolean(accessId), Boolean(accessSecret), 'Supply both staging access credentials or neither');
const headers = accessId ? {'CF-Access-Client-Id':accessId, 'CF-Access-Client-Secret':accessSecret} : {};
for (const [path, requireWindow] of [
  ['/v1/connections?window=48h', true], ['/assets/globe/connections.json', false]
]) {
  const result = await fetch(new URL(path, origin), {headers,redirect:'error',signal:AbortSignal.timeout(20000)});
  assert.equal(result.status, 200, path);
  assert.ok(result.headers.get('content-type')?.includes('application/json'), path);
  const bytes = Buffer.from(await result.arrayBuffer());
  const data = JSON.parse(bytes);
  const elapsed = Date.now() - Date.parse(data.generated_at);
  assert.equal(data.schema,'investedia.connections.v1',path);
  assert.ok(elapsed >= -300000 && elapsed <= 86400000, path + ' snapshot outside the 24h staging window');
  assert.ok(Array.isArray(data.connections) && data.connections.length > 0, path + ' has no connections');
  const ids = data.connections.map(row => row.id);
  assert.ok(ids.every(id => typeof id === 'string' && id), path + ' invalid connection ID');
  assert.equal(new Set(ids).size, ids.length, path + ' duplicate connection IDs');
  if (requireWindow) assert.equal(data.meta?.window,'48h');
  console.log(JSON.stringify({path, generatedAt:data.generated_at, rows:ids.length,
    sha256:createHash('sha256').update(bytes).digest('hex')}));
}
