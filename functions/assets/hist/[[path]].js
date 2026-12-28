// The static file determines eligibility. Never replace held or non-Yahoo charts.
export async function onRequest({ request, params, env, next }) {
  const fallback = await next();
  const path = Array.isArray(params.path) ? params.path.join("/") : params.path;
  const symbol = /^([A-Z0-9]{1,16})\.json$/.exec(path)?.[1];
  if (!symbol || !env.ARTICLE_STORE || !["GET","HEAD"].includes(request.method)
      || ![200,304].includes(fallback.status)) return fallback;
  try {
    const baseline = request.method === "HEAD" || fallback.status === 304
      ? await env.ASSETS.fetch(new Request(new URL("/assets/hist/" + path, request.url))) : fallback.clone();
    if (!baseline.ok) return fallback;
    const old = await baseline.json();
    if (old.s !== symbol || old.held || old.src !== "Yahoo Finance") return fallback;
    const root = "published/data/hist-data/";
    const pointer = await env.ARTICLE_STORE.get(root + "current.json");
    if (!Number.isSafeInteger(pointer?.size) || pointer.size > 65536) return fallback;
    const { version, size, charts } = JSON.parse(await pointer.text());
    const { offset, length, daily, weekly, sha256 } = charts[symbol];
    if (!/^[0-9a-f]{64}$/.test(version) || !Number.isSafeInteger(size) || size > 12 * 1024 * 1024
        || ![offset, length, daily, weekly].every(Number.isSafeInteger) || offset < 0 || length < 2
        || length > 65536 || offset + length > size || Math.max(daily, weekly)*1000 > Date.now()+300000
        || !(daily > old.daily.at(-1)[0]) || !(weekly >= old.weekly.at(-1)[0])) return fallback;
    const saved = await env.ARTICLE_STORE.get(root + version, { range: { offset, length } });
    if (saved?.size !== size || saved.customMetadata?.sha256 !== version
        || saved.range?.offset !== offset || saved.range.length !== length) return fallback;
    const bytes = await saved.arrayBuffer();
    if (bytes.byteLength !== length) return fallback;
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      x => x.toString(16).padStart(2,"0")).join("");
    if (digest !== sha256) return fallback;
    const chart = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (chart.s !== symbol || chart.src !== old.src || chart.held || chart.daily.length < 180 || chart.weekly.length < 52
        || chart.daily.at(-1)[0] !== daily || chart.weekly.at(-1)[0] !== weekly) return fallback;
    const etag = '"' + digest + '"';
    const headers = { "Content-Type": "application/json", "Cache-Control": "public, max-age=60", ETag: etag };
    if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
    return new Response(request.method === "HEAD" ? null : bytes, { headers: { ...headers, "Content-Length": String(length) } });
  } catch { return fallback; }
}
