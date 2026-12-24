/* Edge-rendered "Background" block. MUST stay in step with assets/history-app/background.js (the reader):
   same labels by background.kind, same note rule, same safe source links. tests/background-parity.test.mjs checks both. */
import { escape } from './seo-page.js';

export const LABELS = { prior: 'Background', outcome: 'What happened next', mixed: 'Background and what happened next' };
export const LEGACY_NOTE = 'General background by Investedia, not from the cited source.';

function safeUrl(value) {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

// backgroundView: the same data contract as view() in assets/history-app/background.js (checked by tests/background-parity.test.mjs).
export function backgroundView(bg) {
  if (!bg || typeof bg.text !== 'string' || !bg.text.trim()) return null;
  const known = typeof bg.kind === 'string' && Object.hasOwn(LABELS, bg.kind);
  const sources = [];
  for (const source of Array.isArray(bg.sources) ? bg.sources : []) {
    if (!source || typeof source !== 'object') continue;
    const href = safeUrl(source.url);
    const name = [source.publisher, source.title].filter(x => typeof x === 'string' && x).join(', ') || (href ? new URL(href).hostname : '');
    if (!name) continue;
    sources.push({href, name, date: typeof source.published === 'string' && source.published ? source.published : ''});
  }
  return {kind: known ? bg.kind : null, label: known ? LABELS[bg.kind] : LABELS.prior, text: bg.text,
    note: typeof bg.note === 'string' && bg.note.trim() ? bg.note : (known ? '' : LEGACY_NOTE), sources};
}

function sourceLinks(list) {
  const out = list.map(s => (s.href ? '<a href="' + escape(s.href) + '" rel="noopener nofollow">' + escape(s.name) + '</a>' : escape(s.name)) +
    (s.date ? ' (' + escape(s.date) + ')' : ''));
  return out.length ? '<p>Sources: ' + out.join('; ') + '</p>' : '';
}

// returns '' when there is no background text
export function backgroundSection(bg) {
  const v = backgroundView(bg);
  if (!v) return '';
  return '<h3>' + escape(v.label) + '</h3><p>' + escape(v.text) + (v.note ? ' <i>' + escape(v.note) + '</i>' : '') + '</p>' + sourceLinks(v.sources);
}
