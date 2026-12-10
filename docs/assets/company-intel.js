// Release 2b: published company profiles (assets/companies-intel, release-ledger batches only). company.html?id=<lei:…|q:…|cik:…>
// loads index.json and one ~125 KB bucket (sha1(id)[:2]); no page fetches the whole 32 MB registry.
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const sha1 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
  async function load(id) {
    const idx = await get('assets/companies-intel/index.json'); if (!idx || !idx.buckets) return null;
    const f = idx.buckets[(parseInt((await sha1(id)).slice(0, 2), 16) >> 1).toString(16).padStart(2, '0')]; if (!f) return null;
    const b = await get('assets/companies-intel/' + f); return b && b[id] || null;
  }
  async function events(id) {
    const [index, relationships] = await Promise.all([
      get('assets/history/index.json'), get('assets/history/relationships/companies.json')
    ]);
    const bucket = index?.companies?.buckets[(await sha1(id))[0]];
    const base = bucket && await get('assets/history/' + bucket);
    const eventsById = new Map((base?.[id]?.events || []).map(event => [event[1], event]));
    for (const event of relationships?.events?.[id] || []) {
      if (!eventsById.has(event.id)) {
        eventsById.set(event.id, [event.date, event.id, event.title, event.type]);
      }
    }
    return [...eventsById.values()].sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  }
  const txt = v => Array.isArray(v) ? v.filter(x => typeof x === 'string').join(', ') : v && typeof v === 'object' ? (v.name || v.text || '') : (v || '');
  window.InvCompanyIntel = async function (root, id) {
    const [c, ev] = await Promise.all([load(id), events(id)]);
    if (!c) { root.innerHTML = '<div class="page-head"><h1>Company not found</h1><p class="lede"><a href="companies">Browse all companies</a></p></div>'; return; }
    document.title = `${c.name}: company profile · Investedia`;
    const ids = c.ids || {}, hq = c.hq || {}, d = c.description || {}, gh = c.gem_holdings;
    const cnt = o => Object.entries(o).map(([k, v]) => `${v} ${k.replace('_', ' ')}${v > 1 ? 's' : ''}`).join(', ');
    const pct = v => v == null ? 'share not reported' : `${v}%`;
    const holdSec = !gh ? '' : `<section class="sec"><h2>Ownership detail</h2><p class="muted">${esc(gh.as_of)} (${esc(gh.licence)}). Shares are effective percentages through the ownership chain, as reported by GEM.</p>
      ${gh.direct.length ? `<h3>Owned directly</h3><ul>${gh.direct.map(a => `<li>${esc(a.name)} · ${esc(a.fuel ? a.fuel + ' power plant' : a.type.replace('_', ' '))}${a.mw ? ' · ' + esc(a.mw) + ' MW' : ''} · ${esc(pct(a.share))}${a.status ? ' · ' + esc(a.status) : ''}</li>`).join('')}</ul>` : ''}
      ${gh.indirect.length ? `<h3>Held indirectly</h3><ul>${gh.indirect.map(a => `<li>${esc(a.name)} · ${esc(a.fuel ? a.fuel + ' power plant' : a.type.replace('_', ' '))}${a.mw ? ' · ' + esc(a.mw) + ' MW' : ''} · ${esc(pct(a.share))} via ${esc(a.via || 'subsidiaries')}${a.via_in_investedia && a.via_in_investedia.length ? ` · counted as direct ownership under ${a.via_in_investedia.map(v => `<a href="company?id=${encodeURIComponent(v)}">this subsidiary</a>`).join(', ')}` : ''}${a.path ? `<br><small class="muted">${esc(a.path)}</small>` : ''}</li>`).join('')}</ul>` : ''}
      ${gh.stakes.length ? `<h3>Stakes in other companies</h3><ul>${gh.stakes.map(x => `<li>${esc(x.name)} · ${esc(pct(x.share))}${x.imputed ? ' (imputed by GEM)' : ''}${x.source && /^https?:/.test(x.source) ? ` · <a href="${esc(x.source)}" target="_blank" rel="noopener nofollow">source</a>` : ''}</li>`).join('')}</ul>` : ''}</section>`;
    const row = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
    const src = [...new Set([...(c.rights && c.rights.basis || []), ...(c.evidence || []).map(e => e.source), d.source, hq.source].filter(Boolean))];
    root.innerHTML = `<div class="page-head"><h1>${esc(c.name)}</h1>${c.legal_name && c.legal_name !== c.name ? `<p class="lede">${esc(c.legal_name)}</p>` : ''}</div>
      <section class="sec">${d.text ? `<p>${esc(d.text)}</p>` : ''}<dl class="co-facts">
      ${row('Headquarters', esc([hq.city, c.country].filter(Boolean).join(', ')))}${row('Industry', esc(txt(c.industry)))}${row('Ownership role', esc(c.ownership_role_text || ''))}${row('GEM assets owned directly', gh && gh.counts && Object.keys(gh.counts.direct).length ? esc(cnt(gh.counts.direct)) + ' (owner of record, GEM)' : '')}${row('GEM assets held indirectly', gh && gh.counts && Object.keys(gh.counts.indirect).length ? esc(cnt(gh.counts.indirect)) + ' (through other companies; not direct ownership)' : '')}${row('Power facilities', c.links && c.links.facilities && c.links.facilities.length ? `${c.links.facilities.length.toLocaleString('en')} ${c.ownership_model === 'asset_manager' ? 'managed assets (stakes held through funds or investment vehicles, as reported by GEM)' : 'owned directly (owner of record, GEM)'}` : '')}${row('Founded', esc(c.founded))}
      ${row('Status', c.status && c.status !== 'publication_ready' && c.status !== 'active' ? esc(c.status.replace('_', ' ')) : '')}${row('Ownership', c.unlisted === true ? 'Not listed' : c.unlisted === false ? 'Listed securities issuer' : '')}
      ${row('LEI', ids.lei ? `<a href="https://search.gleif.org/#/record/${esc(ids.lei)}" target="_blank" rel="noopener">${esc(ids.lei)}</a>${((c.lifecycle || {}).gleif_registration_status === 'LAPSED' || (c.evidence || []).some(e => e.registration_status === 'LAPSED')) ? ' · <span class="muted">LEI registration lapsed (renewal not paid); the company itself is an active legal entity per GLEIF</span>' : ''}` : '')}
      ${row('Wikidata', ids.wikidata ? `<a href="https://www.wikidata.org/wiki/${esc(ids.wikidata)}" target="_blank" rel="noopener">${esc(ids.wikidata)}</a>` : '')}
      ${row('SEC CIK', ids.cik ? `<a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${esc(ids.cik)}" target="_blank" rel="noopener">${esc(ids.cik)}</a>` : '')}</dl></section>${holdSec}
      ${ev.length ? `<section class="sec" id="co-timeline"><h2>Corporate history</h2><p class="t-sm">${ev.length} dated events from published historical articles.</p>${ev.slice().reverse().slice(0, 40).map(e => `<a class="ev-art" href="history?id=${encodeURIComponent(e[1])}"><small>${esc(e[0])} · ${esc(e[3])}</small><b>${esc(e[2])}</b></a>`).join('')}</section>` : ''}
      <p class="t-sm">Sources: ${src.map(esc).join('; ')}. Not investment advice.</p>`;
  };
})();
