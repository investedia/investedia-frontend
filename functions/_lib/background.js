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

function sourceLinks(list) {
  const out = [];
  for (const source of Array.isArray(list) ? list : []) {
    if (!source || typeof source !== 'object') continue;
    const href = safeUrl(source.url);
    const name = [source.publisher, source.title].filter(x => typeof x === 'string' && x).join(', ') || (href ? new URL(href).hostname : '');
    if (!name) continue;
    const date = typeof source.published === 'string' && source.published ? ' (' + escape(source.published) + ')' : '';
    out.push(href ? '<a href="' + escape(href) + '" rel="noopener nofollow">' + escape(name) + '</a>' + date : escape(name) + date);
  }
  return out.length ? '<p>Sources: ' + out.join('; ') + '</p>' : '';
}

// returns '' when there is no background text
export function backgroundSection(bg) {
  if (!bg || typeof bg.text !== 'string' || !bg.text.trim()) return '';
  const known = typeof bg.kind === 'string' && Object.hasOwn(LABELS, bg.kind);
  const note = typeof bg.note === 'string' && bg.note.trim() ? bg.note : (known ? '' : LEGACY_NOTE);
  return '<h3>' + escape(known ? LABELS[bg.kind] : LABELS.prior) + '</h3><p>' + escape(bg.text) +
    (note ? ' <i>' + escape(note) + '</i>' : '') + '</p>' + sourceLinks(bg.sources);
}
