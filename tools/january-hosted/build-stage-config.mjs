import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const publicOrigin = new URL(process.env.INV_STAGE_PUBLIC_ORIGIN || 'https://invalid.example');
assert.ok(publicOrigin.protocol === 'https:' && publicOrigin.href === publicOrigin.origin + '/' &&
  /^(?:preview-globe\.investedia|(?:[a-z0-9-]+\.)?[a-z0-9-]+-staging)\.pages\.dev$/.test(publicOrigin.hostname),
  'Expected the exact approved staging Pages origin');
const enabled = process.env.INV_STAGE_ACCOUNT_UI === 'on';
const supabase = { url:'', publishableKey:'' };
if (enabled) {
  assert.equal(process.env.INV_STAGE_ACCESS_CONFIRMED, 'yes', 'Verify preview Access before enabling synthetic sign-in');
  const auth = new URL(process.env.INV_STAGE_APPROVED_ORIGIN);
  assert.ok(auth.href === auth.origin + '/' && auth.protocol === 'https:' &&
    /^[a-z0-9]+\.supabase\.co$/.test(auth.hostname) &&
    auth.hostname !== 'lfjyoeusblhfpmgwbrhj.supabase.co', 'Expected a separate staging Supabase project');
  assert.ok(/^sb_publishable_[a-z0-9_-]+$/i.test(process.env.INV_STAGE_PUBLIC_KEY || ''), 'Expected only a publishable key');
  supabase.url = auth.origin;
  supabase.publishableKey = process.env.INV_STAGE_PUBLIC_KEY;
}
assert.ok(process.argv[2], 'Supply a new staging overlay directory');
const output = resolve(process.argv[2]);
await mkdir(output);
await mkdir(join(output,'assets'));
const cfg = {apiBaseUrl:publicOrigin.origin,dataMode:'static',accountsEnabled:enabled,
  analyticsEnabled:false,localSnapshot:false,supabase};
await writeFile(join(output,'assets','runtime-config.js'), 'window.INV_CONFIG = ' + JSON.stringify(cfg) + ';\n');
await writeFile(join(output,'_routes.json'),JSON.stringify({
  version:1,include:['/v1/connections'],exclude:[]
},null,2)+'\n');
console.log('Staging overlay written. Account UI ' + (enabled ? 'enabled for protected test identities' : 'disabled') + '.');
