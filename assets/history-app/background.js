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
  function sourceLinks(list) {
    const out = [];
    for (const s of Array.isArray(list) ? list : []) {
      if (!s || typeof s !== "object") continue;
      const href = safeUrl(s.url);
      const name = [s.publisher, s.title].filter(x => typeof x === "string" && x).join(", ") || (href ? new URL(href).hostname : "");
      if (!name) continue;
      const date = typeof s.published === "string" && s.published ? " (" + esc(s.published) + ")" : "";
      out.push(href ? '<a href="' + esc(href) + '" rel="noopener nofollow" target="_blank">' + esc(name) + "</a>" + date : esc(name) + date);
    }
    return out.length ? '<p class="t-sm">Sources: ' + out.join("; ") + "</p>" : "";
  }
  // returns "" when there is no background text
  function render(bg) {
    if (!bg || typeof bg.text !== "string" || !bg.text.trim()) return "";
    const known = typeof bg.kind === "string" && Object.prototype.hasOwnProperty.call(LABELS, bg.kind);
    const label = known ? LABELS[bg.kind] : LABELS.prior;
    const note = typeof bg.note === "string" && bg.note.trim() ? bg.note : (known ? "" : LEGACY_NOTE);
    return "<h3>" + esc(label) + '</h3><p class="t-sm">' + esc(bg.text) + (note ? " <i>" + esc(note) + "</i>" : "") + "</p>" + sourceLinks(bg.sources);
  }
  const api = { render, LABELS, LEGACY_NOTE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.InvBackground = api;
})(typeof self !== "undefined" ? self : globalThis);
