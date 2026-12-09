/* History chart holds, FAIL-CLOSED (owner, 9 Dec 2026).
   Charts on the site-wide hold list (assets/globe/archive/chart-holds.json, the same file the Globe card reads) are left out.
   If the list cannot be loaded (missing, HTTP error, network error, timeout, bad JSON or wrong shape), NO policy-rate chart is
   drawn, because the unverified ones must not come back by accident. Other charts and every article's text still show. */
(function (root) {
  function create(fetchFn, url, timeoutMs) {
    const held = new Set();
    let loaded = false;
    const ready = (async () => {
      let timer = null;
      try {
        const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
        if (ctl) timer = setTimeout(() => ctl.abort(), timeoutMs || 8000);
        const r = await fetchFn(url, ctl ? { signal: ctl.signal, cache: "no-cache" } : { cache: "no-cache" });
        if (!r || !r.ok) throw new Error("status");
        const d = await r.json();
        if (!d || !Array.isArray(d.ids) || d.ids.some(x => typeof x !== "string")) throw new Error("shape");
        for (const id of d.ids) held.add(id);
        loaded = true;
      } catch (e) {
        loaded = false;
        held.clear();
      } finally {
        if (timer) clearTimeout(timer);
      }
    })();
    return {
      ready,
      get loaded() { return loaded; },
      // true = leave this article's chart out
      omit(id, chart) {
        if (!chart || !chart.points || !chart.points.length) return true;
        if (held.has(id)) return true;
        return !loaded && chart.kind === "policy-rate";
      },
    };
  }
  const api = { create };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.InvChartHolds = api;
})(typeof self !== "undefined" ? self : globalThis);
