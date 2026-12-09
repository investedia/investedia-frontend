/* Query understanding for Search (owner-approved Intelligence V3, Search A + B).
   Pure and deterministic: no network, no model. Used by the header search overlay, search.html and Node tests.
   It turns words the reader typed into visible, removable tokens ("Understood as") and engine options.
   Only time and type change the engine filters. A country is shown as understood but stays in the words,
   because the index has no country field yet. Periods add a date range and keep their words. */
(function (scope) {
  'use strict';
  const norm = s => String(s ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  const THIS_YEAR = new Date().getUTCFullYear();

  // Six editorial periods (same dates as the approved prototype). Phrases are matched as whole words.
  const PERIODS = [
    {id:'gfc', title:'The global financial crisis', from:'2007-08-01', to:'2009-12-31', line:'Credit markets froze, banks failed or were rescued, and central banks cut rates towards zero.', phrases:['global financial crisis','financial crisis','gfc','credit crunch','subprime crisis','great recession']},
    {id:'euro-debt', title:'The euro area debt crisis', from:'2010-01-01', to:'2012-12-31', line:'Borrowing costs rose for Greece, Ireland, Portugal, Spain and Italy, leading to rescue programmes.', phrases:['euro area debt crisis','euro debt crisis','eurozone crisis','eurozone debt crisis','euro crisis','sovereign debt crisis','european debt crisis']},
    {id:'commodity-bust', title:'The commodity price slump', from:'2014-06-01', to:'2016-06-30', line:'Oil and metal prices fell sharply, hitting exporters and their currencies.', phrases:['commodity slump','commodity price slump','commodity bust','oil price crash','oil crash','oil glut']},
    {id:'pandemic', title:'The pandemic shock', from:'2020-01-01', to:'2021-06-30', line:'Lockdowns cut output, central banks cut rates and governments spent heavily.', phrases:['pandemic','covid','covid 19','coronavirus','lockdown','lockdowns']},
    {id:'inflation', title:'Inflation and the rate-hike cycle', from:'2021-07-01', to:'2023-12-31', line:'Prices rose at the fastest pace in decades and most central banks raised rates.', phrases:['inflation surge','rate hike cycle','rate hiking cycle','cost of living crisis']},
    {id:'ai-era', title:'The AI investment boom', from:'2023-01-01', to:THIS_YEAR+'-12-31', line:'Spending on AI chips and data centres reshaped company results and energy demand.', sector:true, phrases:['ai boom','ai investment boom','ai bubble','ai spending']}
  ];

  // Words that name a result type. The engine also knows these; listing them here makes the choice visible.
  const TYPES = {
    articles:['articles','article','news'], companies:['companies','company','stocks','shares'], countries:['countries','country'],
    projects:['projects','project','power plants'], glossary:['glossary','definition','meaning'], lessons:['lessons','lesson'],
    cities:['cities','city'], funds:['funds','etfs','etf'], exchanges:['exchanges','stock exchanges']
  };
  const TYPE_LABEL = {articles:'Articles', companies:'Companies', countries:'Countries', projects:'Projects', glossary:'Glossary', lessons:'Lessons', cities:'Cities', funds:'Funds', exchanges:'Exchanges'};

  // Common adjectives; country names themselves come from the caller (assets/globe/iso.json).
  const DEMONYMS = {american:'United States of America', us:'United States of America', usa:'United States of America', 'united states':'United States of America', uk:'United Kingdom', british:'United Kingdom', britain:'United Kingdom', nigerian:'Nigeria', japanese:'Japan', german:'Germany', french:'France', brazilian:'Brazil', indian:'India', chinese:'China', kenyan:'Kenya', 'south african':'South Africa', chilean:'Chile', mexican:'Mexico', canadian:'Canada', australian:'Australia', korean:'South Korea', 'south korean':'South Korea', italian:'Italy', spanish:'Spain', dutch:'Netherlands', swiss:'Switzerland', egyptian:'Egypt', moroccan:'Morocco', ghanaian:'Ghana', turkish:'Turkey', russian:'Russia', saudi:'Saudi Arabia', indonesian:'Indonesia', argentine:'Argentina', argentinian:'Argentina', colombian:'Colombia', polish:'Poland', greek:'Greece', irish:'Ireland', portuguese:'Portugal', swedish:'Sweden', norwegian:'Norway'};
  const DISPLAY = {'United States of America':'United States'};

  const FILLER = new Set(['in','during','from','of','the','a','an','about','on','at','with','around','over','latest','recent','for','to','and']);
  const has = (text, phrase) => (' ' + text + ' ').includes(' ' + phrase + ' ');
  const cut = (text, phrase) => (' ' + text + ' ').replace(' ' + phrase + ' ', ' ').trim().replace(/\s+/g, ' ');
  const iso = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';

  function countryIndex(names) {
    const map = new Map();
    for (const name of names || []) { const k = norm(name); if (k.length >= 4 && !/\bis\b/.test(k)) map.set(k, name); }
    for (const [k, v] of Object.entries(DEMONYMS)) if (!map.has(k)) map.set(k, v);
    // Longest first so "south africa" wins over "africa"-like shorter names.
    return [...map].sort((a, b) => b[0].split(' ').length - a[0].split(' ').length || b[0].length - a[0].length);
  }

  /* understand(query, {countries, removed}) -> {query, tokens, options}
     query: words to send to the engine; tokens: [{id, kind, label, detail}]; options: {from, to, category}.
     removed: token ids the reader switched off. A time or country switched off searches without its words; a period or type switched off keeps its words as plain search words. */
  function understand(input, context = {}) {
    const removed = new Set(context.removed || []), tokens = [];
    let text = norm(String(input || '').slice(0, 256)), from = '', to = '', category = '';
    // An exchange-qualified symbol (2020.HK, BP.L) is a ticker, never a year or a type.
    if (/^[a-z0-9]{1,12}\.[a-z]{1,4}$/i.test(String(input || '').trim())) return {query:text, tokens, options:{from:'', to:'', category:''}};
    const whole = text;  // the full normalised input, before any words are cut
    const add = token => { token.off = removed.has(token.id); tokens.push(token); return !token.off; };

    // 1. Periods (by name). Words stay in the query, the period adds its dates.
    for (const p of PERIODS) {
      const phrase = p.phrases.find(ph => has(text, ph));
      if (!phrase) continue;
      if (add({id:'period:' + p.id, kind:'period', label:p.title, detail:p.from.slice(0, 4) + '–' + p.to.slice(0, 4), period:p})) { from = p.from; to = p.to; }
      break;
    }

    // 2. Time: decades, ranges, since/before, single years. An explicit year beats a period's dates.
    let m;
    if ((m = /\b(?:the )?((?:19|20)\d)0s\b/.exec(text))) {
      const a = +(m[1] + '0'), id = 'time:' + a + 's';
      if (add({id, kind:'time', label:a + 's', detail:a + '–' + (a + 9)})) { from = a + '-01-01'; to = Math.min(a + 9, THIS_YEAR) + '-12-31'; }
      text = cut(text, m[0].trim());
    } else if ((m = /\b(?:from |between )?((?:19|20)\d{2}) (?:to |and |until )?((?:19|20)\d{2})\b/.exec(text)) && +m[2] > +m[1]) {
      if (add({id:'time:' + m[1] + '-' + m[2], kind:'time', label:m[1] + '–' + m[2]})) { from = m[1] + '-01-01'; to = m[2] + '-12-31'; }
      text = cut(text, m[0].trim());
    } else if ((m = /\b(since|after|from|before|until|prior to) ((?:19|20)\d{2})\b/.exec(text))) {
      const y = +m[2], after = /since|after|from/.test(m[1]);
      if (add({id:'time:' + m[1] + '-' + y, kind:'time', label:(after ? 'Since ' : 'Before ') + y})) {
        if (after) { from = (m[1] === 'after' ? y + 1 : y) + '-01-01'; to = ''; } else { from = ''; to = (m[1] === 'until' ? y : y - 1) + '-12-31'; }
      }
      text = cut(text, m[0]);
    } else if ((m = /\b(?:in )?((?:19|20)\d{2})\b/.exec(text)) && +m[1] <= THIS_YEAR + 1) {
      if (add({id:'time:' + m[1], kind:'time', label:m[1]})) { from = m[1] + '-01-01'; to = m[1] + '-12-31'; }
      text = cut(text, m[0].trim());
    }
    if (tokens.some(t => t.kind === 'time' && !t.off)) { const p = tokens.find(t => t.kind === 'period'); if (p && !p.off) p.detail = 'dates set by the year you typed'; }

    // 3. Type of result (first one only; the rest stay as words).
    for (const [key, words] of Object.entries(TYPES)) {
      const w = words.find(x => has(text, x));
      if (!w || text === w && !from) continue; // a lone "company" is a word to search, not a filter
      if (add({id:'type:' + key, kind:'type', label:TYPE_LABEL[key]})) { category = key; text = cut(text, w); }
      break;
    }

    // 4. Country (shown, kept in the words). Only the first one is highlighted.
    for (const [k, name] of countryIndex(context.countries)) {
      if (!has(text, k)) continue;
      if (whole === k) break; // the country is the whole search: a name to look up, not a filter to switch off
      // Switching the country off searches without its words.
      if (!add({id:'country:' + name, kind:'country', label:DISPLAY[name] || name, country:name, words:k})) text = cut(text, k);
      break;
    }

    // Linking words carry no meaning for a word index that requires every word.
    const kept = text.split(' ').filter(w => w && !FILLER.has(w));
    text = kept.length ? kept.join(' ') : text;
    // A looser version for few results: without the period's own words (its dates still apply).
    const period = tokens.find(t => t.kind === 'period' && !t.off);
    let relaxed = text;
    if (period) { const ph = period.period.phrases.find(x => has(relaxed, x)); if (ph) relaxed = cut(relaxed, ph); }
    return {query:text, relaxed:relaxed === text ? '' : relaxed, tokens, removed:tokens.filter(t => t.off).map(t => t.id), options:{from:iso(from), to:iso(to), category}};
  }

  /* Pick the reader's best match: an exact market or company name, or the understood country. */
  function bestMatch(results, intent) {
    const q = norm(intent.query), ENT = new Set(['companies','countries','idx','cmd','fx','crypto','funds','exchanges']);
    const country = intent.tokens.find(t => t.kind === 'country' && !t.off);
    if (country) { const c = results.find(r => r.category === 'countries' && norm(r.title) === norm(country.country)); if (c) return c; }
    return results.slice(0, 3).find(r => ENT.has(r.category) && q && (norm(r.title) === q || norm(r.title).startsWith(q + ' ') || (r.anchor && norm(r.anchor) === q))) || null;
  }

  function periodFor(intent) {
    const p = intent.tokens.find(t => t.kind === 'period' && !t.off);
    if (p) return p.period;
    const { from, to } = intent.options;
    if (!from || !to) return null;
    // A year inside one period also shows that period, as context.
    // A sector period (the AI boom) is shown only when named, never as the backdrop of any year.
    return PERIODS.find(x => !x.sector && from >= x.from && to <= x.to) || null;
  }

  /* Run the engine with what was understood. With fewer than 8 results, also try the looser words and add the new hits. */
  async function run(api, intent, extra = {}) {
    const opts = {...intent.options, ...extra};
    if (!intent.query && !opts.category && !opts.from && !opts.to) return {results:[], total:0};
    const strict = await api.search(intent.query, opts);
    if (strict.total >= 8 || !intent.relaxed) return strict;
    const loose = await api.search(intent.relaxed, opts), seen = new Set(strict.results.map(r => r.id));
    const more = loose.results.filter(r => !seen.has(r.id)).map(r => ({...r, looser:true}));
    return {...strict, results:[...strict.results, ...more].slice(0, opts.limit || 40), total:strict.total + more.length, relaxed:more.length > 0};
  }

  scope.InvSearchIntent = {normalize:norm, understand, bestMatch, periodFor, run, PERIODS, TYPE_LABEL};
})(typeof self !== 'undefined' ? self : globalThis);
