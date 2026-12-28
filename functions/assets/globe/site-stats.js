import { publishedIndex, indexHeaders, INDEX_LIMITS } from "./library-index/[[path]].js";

export async function onRequest(context) {
  const fallback = await context.next();
  if (!fallback.ok) return fallback;
  try {
    const manifest = await publishedIndex(context);
    const file = manifest?.files?.["meta.json"];
    if (!file || !/^[0-9a-f]{64}$/.test(file.sha256) || !Number.isSafeInteger(file.size) || file.size > 64 * 1024) return fallback;
    const saved = await context.env.ARTICLE_STORE.get(`published/library-index/versions/${manifest.version}/meta.json`);
    if (!saved || saved.size !== file.size || saved.customMetadata?.sha256 !== file.sha256) return fallback;
    const meta = JSON.parse(await saved.text());
    if (!Number.isSafeInteger(meta.total) || meta.total < 0 || meta.total > INDEX_LIMITS.MAX_ROWS || !Number.isSafeInteger(meta.sources) || meta.sources < 0) return fallback;
    // Keep projects and every unrelated homepage statistic from the deployed site.
    const stats = await context.env.ASSETS.fetch(new Request(new URL("/assets/globe/site-stats.json", context.request.url)));
    if (!stats.ok) return fallback;
    // One article count for the whole site (COUNTS.md): unique published articles, exact duplicates excluded, as the Globe
    // archive build publishes it (assets/globe/archive/meta.json "articles"; tools/site_stats.py copies it into site-stats.json).
    // The live library total only updates "news" and "sources"; it is never added to the article count, so nothing is counted twice.
    const base = await stats.json();
    let articles = null;
    try { const arc = await context.env.ASSETS.fetch(new Request(new URL("/assets/globe/archive/meta.json", context.request.url)));
      const n = arc.ok ? (await arc.json()).articles : null; if (Number.isSafeInteger(n) && n > 0) articles = n; } catch { /* keep the deployed count */ }
    if (articles === null && Number.isSafeInteger(base.articles) && base.articles >= 0) articles = base.articles;
    const body = { ...base, news: meta.total, sources: meta.sources, ...(articles === null ? {} : { articles }) };
    return new Response(context.request.method === "HEAD" ? null : JSON.stringify(body), { headers: indexHeaders() });
  } catch { return fallback; }
}
