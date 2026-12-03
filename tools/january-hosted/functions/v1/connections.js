// Stage package only. The production deploy workflow does not use this tree.
const upstream = 'https://api.investedia.com/v1/connections';
const maxBytes = 8 * 1024 * 1024;
const maxAge = 24 * 60 * 60 * 1000;

function response(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff', ...extra
  } });
}

async function boundedBody(result) {
  if (!result.body || Number(result.headers.get('content-length')) > maxBytes) throw new Error('size');
  const reader = result.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) throw new Error('size');
      chunks.push(value);
    }
    return await new Blob(chunks).text();
  } finally { await reader.cancel().catch(() => {}); }
}

export async function serveConnections(request, env, fetchUpstream = fetch, now = Date.now) {
  const url = new URL(request.url);
  const stagingHost = /^(?:preview-globe\.investedia|(?:[a-z0-9-]+\.)?[a-z0-9-]+-staging)\.pages\.dev$/;
  if (env.INV_STAGE_PROXY !== 'on' || url.protocol !== 'https:' ||
      !stagingHost.test(url.hostname) || url.origin !== env.INV_STAGE_PUBLIC_ORIGIN ||
      url.pathname !== '/v1/connections') return response(404, { error: 'Route unavailable' });
  if (request.method !== 'GET') return response(405, { error:'GET required' }, { Allow:'GET' });
  if (!['', '?window=48h'].includes(url.search)) return response(400, { error:'Unsupported connection window' });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const result = await fetchUpstream(upstream + url.search, {
      method:'GET', redirect:'error', signal:controller.signal, headers:{ Accept:'application/json' }
    });
    if (!result.ok || !result.headers.get('content-type')?.includes('application/json')) {
      return response(502, { error:'Connections unavailable' });
    }
    const body = await boundedBody(result);
    const dataset = JSON.parse(body);
    const age = now() - Date.parse(dataset.generated_at);
    if (dataset.schema !== 'investedia.connections.v1' || !Number.isFinite(age) ||
        age < -300000 || age > maxAge || !Array.isArray(dataset.connections) || !dataset.connections.length ||
        (url.search && dataset.meta?.window !== '48h')) return response(503, { error:'Fresh connections unavailable' });
    // Keep source timestamps and bytes; the browser runs its existing row validator.
    return new Response(body, { headers:{
      'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff'
    } });
  } catch { return response(502, { error:'Connections unavailable' }); }
  finally { clearTimeout(timer); }
}

export const onRequest = ({ request, env }) => serveConnections(request, env);
