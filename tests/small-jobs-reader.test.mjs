import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const read = path => readFile(new URL("../" + path, import.meta.url));
const sha = body => createHash("sha256").update(body).digest("hex");
const { onRequest } = await import("data:text/javascript;base64," + (await read("functions/assets/hist/[[path]].js")).toString("base64"));
const bytes = await read("assets/hist/AAPL.json"), data = JSON.parse(bytes);
function history(method = "GET") {
  const sha256 = sha(bytes);
  const old = { ...data, daily: data.daily.slice(0,-1) };
  const entry = { offset: 0, length: bytes.length, daily: data.daily.at(-1)[0], weekly: data.weekly.at(-1)[0], sha256 };
  const manifest = { version: sha256, size: bytes.length, charts: { AAPL: entry } };
  const env = { ASSETS: { fetch: () => Response.json(old) }, ARTICLE_STORE: { get: async (key, options) => {
    if (key === "published/data/hist-data/current.json") return { size: JSON.stringify(manifest).length, text: () => JSON.stringify(manifest) };
    assert.equal(key, "published/data/hist-data/" + sha256);
    assert.deepEqual(options.range, { offset: 0, length: bytes.length });
    return { size: bytes.length, customMetadata: { sha256 }, range: options.range, arrayBuffer: () => bytes };
  } } };
  const ctx = { env, request: new Request("https://example.invalid/assets/hist/AAPL.json", { method }),
    params: { path: ["AAPL.json"] }, next: () => Response.json(old) };
  return { ctx, old, entry };
}
test("history serves the original saved bytes and HEAD length", async () => {
  for (const method of ["GET","HEAD"]) {
    const { ctx } = history(method);
    const response = await onRequest(ctx);
    assert.equal(response.headers.get("Content-Length"), String(bytes.length));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), method === "GET" ? bytes : Buffer.alloc(0));
  }
});
test("history refuses missing, held, older, malformed, corrupt and private inputs", async () => {
  for (const change of [b => delete b.ctx.env.ARTICLE_STORE, b => b.ctx.env.ARTICLE_STORE.get = () => null,
    b => b.ctx.env.ARTICLE_STORE.get = () => { throw Error(); }, b => b.old.held = "licence",
    b => b.old.daily = data.daily, b => b.entry.daily = data.daily.at(-3)[0], b => b.entry.length++,
    b => b.entry.sha256 = "0".repeat(64), b => b.ctx.params.path = ["../state.json"]]) {
    const b = history(); change(b);
    assert.deepEqual(await (await onRequest(b.ctx)).json(), b.old);
  }
});
test("history handoff is opt-in and preserves manual dispatch", async () => {
  const workflow = (await read(".github/workflows/hist-data.yml")).toString();
  assert.ok(workflow.includes("github.event_name != 'schedule' || vars.CLOUDFLARE_HIST_DATA_ENABLED != 'true'"));
  assert.ok(workflow.includes("workflow_dispatch:"));
});

const moduleUri = code => "data:text/javascript;base64," + Buffer.from(code).toString("base64");
const reader = moduleUri(await read("functions/assets/globe/markets.json.js"));
const route = (await read("functions/assets/globe/news-prices.json.js")).toString();
const { onRequest: servePrices } = await import(moduleUri(route.replace('"./markets.json.js"', JSON.stringify(reader))));
const prices = await read("assets/globe/news-prices.json");
// First 30 saved rows from backend assets/globe/news-prices.json, original asof retained.
const earlier = await read("tests/fixtures/news-prices-2026-11-07.json");
function priceContext(method = "GET", baseline = earlier, candidate = prices) {
  const snapshot = JSON.parse(candidate);
  const object = { size: candidate.length, arrayBuffer: () => candidate, customMetadata: {
    asof: snapshot.asof, count: String(Object.keys(snapshot.assets).length), sha256: sha(candidate)
  } };
  const ctx = { request: new Request("https://example.invalid/assets/globe/news-prices.json", { method }),
    next: () => new Response(baseline), env: { ASSETS: { fetch: () => new Response(baseline) },
      ARTICLE_STORE: { get: key => key === "published/data/news-prices.json" ? object : null } } };
  return { ctx, object };
}
test("price URL serves exact newer saved bytes and HEAD metadata", async () => {
  for (const method of ["GET","HEAD"]) {
    const { ctx } = priceContext(method);
    const response = await servePrices(ctx);
    assert.equal(response.headers.get("Content-Length"), String(prices.length));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), method === "GET" ? prices : Buffer.alloc(0));
  }
});
test("price reader preserves static fallback on errors, licence holds, older, equal and partial snapshots", async () => {
  const held = JSON.parse(earlier);
  Object.values(held.assets)[0].held = "licence";
  for (const b of [priceContext("GET", prices, earlier), priceContext("GET", prices), priceContext("GET", JSON.stringify(held))]) {
    assert.equal(await (await servePrices(b.ctx)).text(), await b.ctx.next().text());
  }
  for (const change of [b => delete b.ctx.env.ARTICLE_STORE, b => b.ctx.env.ARTICLE_STORE.get = () => null,
    b => b.ctx.env.ARTICLE_STORE.get = () => { throw Error(); }, b => b.object.customMetadata.count = "",
    b => b.object.customMetadata.sha256 = "0".repeat(64), b => b.object.size++]) {
    const b = priceContext(); change(b);
    assert.equal(await (await servePrices(b.ctx)).text(), earlier.toString());
  }
});
