/* History reader: the "Background" block, labelled by what the text is (Standards v1.3 s1.5) and linked to its sources.
   background.kind: "prior" -> Background; "outcome" -> What happened next; "mixed" -> Background and what happened next.
   No kind (legacy records) -> Background with the old general-background note. background.note replaces that note when present.
   background.sources[]: {url, publisher, title, published}; only http(s) links without credentials become links. All text is escaped. */
(function (root) {
  const LABELS = { prior: "Background", outcome: "What happened next", mixed: "Background and what happened next" };
  const LEGACY_NOTE = "General background by Investedia, not from the cited source.";
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function safeUrl(u) {
    try { const x = new URL(u); return (x.protocol === "https:" || x.protocol === "http:") && !x.username && !x.password ? x.href : null; } catch (e) { return null; }
  }
  /* view(bg): the shared data contract for every surface that shows a background (History reader, Globe card;
     functions/_lib/background.js mirrors it for the edge page). Returns null when there is nothing to show, else
     { kind, label, text, note, sources: [{ href, name, date }] }. href is null when the URL is not a safe http(s) link. */
  function view(bg) {
    if (!bg || typeof bg.text !== "string" || !bg.text.trim()) return null;
    const known = typeof bg.kind === "string" && Object.prototype.hasOwnProperty.call(LABELS, bg.kind);
    const sources = [];
    for (const s of Array.isArray(bg.sources) ? bg.sources : []) {
      if (!s || typeof s !== "object") continue;
      const href = safeUrl(s.url);
      const name = [s.publisher, s.title].filter(x => typeof x === "string" && x).join(", ") || (href ? new URL(href).hostname : "");
      if (!name) continue;
      sources.push({ href, name, date: typeof s.published === "string" && s.published ? s.published : "" });
    }
    return { kind: known ? bg.kind : null, label: known ? LABELS[bg.kind] : LABELS.prior, text: bg.text,
      note: typeof bg.note === "string" && bg.note.trim() ? bg.note : (known ? "" : LEGACY_NOTE), sources };
  }
  function sourceLinks(list) {
    const out = list.map(s => (s.href ? '<a href="' + esc(s.href) + '" rel="noopener nofollow" target="_blank">' + esc(s.name) + "</a>" : esc(s.name)) + (s.date ? " (" + esc(s.date) + ")" : ""));
    return out.length ? '<p class="t-sm">Sources: ' + out.join("; ") + "</p>" : "";
  }
  // returns "" when there is no background text
  function render(bg) {
    const v = view(bg); if (!v) return "";
    return "<h3>" + esc(v.label) + '</h3><p class="t-sm">' + esc(v.text) + (v.note ? " <i>" + esc(v.note) + "</i>" : "") + "</p>" + sourceLinks(v.sources);
  }
  const api = { render, view, esc, LABELS, LEGACY_NOTE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.InvBackground = api;
})(typeof self !== "undefined" ? self : globalThis);
