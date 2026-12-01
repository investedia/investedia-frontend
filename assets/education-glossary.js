const params = new URLSearchParams(location.search);
const data = new URL('./intelligence/', import.meta.url);

async function json(path) {
  const response = await fetch(new URL(path, data));
  if (!response.ok) throw new Error('Resource unavailable');
  return response.json();
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function link(text, query) {
  const node = el('a', text);
  node.href = query;
  return node;
}

function labeled(text, field) {
  const label = el('label', text);
  label.append(field);
  return label;
}

function options(values) {
  const select = el('select');
  for (const [value, label] of values) {
    const option = el('option', label);
    option.value = value;
    select.append(option);
  }
  return select;
}

function list() {
  return el('ul', null, 'rl-list');
}

async function glossary(root) {
  const slug = params.get('term');
  if (slug) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Invalid term');
    const bucket = /^[a-z]/.test(slug) ? slug[0] : '0';
    const rows = await json(`glossary/${bucket}.json`);
    if (!Object.hasOwn(rows, slug)) throw new Error('Term unavailable');
    const term = rows[slug];
    root.replaceChildren(link('Browse glossary', 'education.html#glossary'),
      el('h2', term.term), el('p', term.level, 'rl-meta'),
      el('p', term.plain), el('h3','Example'), el('p', term.example));
    if (term.mistakes.length) {
      const tips = el('ul');
      for (const tip of term.mistakes) tips.append(el('li', tip));
      root.append(el('h3', 'Common mistakes'), tips);
    }
    if (term.related.length) {
      const related = list();
      for (const item of term.related) {
        const row = el('li');
        row.append(link(item.label, `education.html?term=${encodeURIComponent(item.slug)}`));
        related.append(row);
      }
      root.append(el('h3','Related terms'), related);
    }
    return;
  }

  const normalize = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const rows = (await json('glossary/index.json')).map(row => ({...row, search: normalize(row.term)}));
  const input = el('input');
  input.type = 'search';
  const levels = options([['','All levels'],['beginner','Beginner'],['intermediate','Intermediate'],['expert','Expert']]);
  const controls = el('div', null, 'rl-toolbar');
  controls.append(labeled('Search terms', input), labeled('Level', levels));
  const items = list();
  const status = el('p', '', 'rl-meta');
  const more = el('button', 'Show more');
  more.type = 'button';
  root.replaceChildren(controls, status, items, more);
  let pageSize = 25;
  function paint() {
    const query = normalize(input.value);
    const matches = rows.filter(row => (!levels.value || row.level === levels.value) &&
      (!query || row.search.includes(query)));
    items.replaceChildren();
    status.textContent = `${matches.length} terms · showing ${Math.min(matches.length, pageSize)}`;
    for (const term of matches.slice(0,pageSize)) {
      const row = el('li');
      row.append(link(term.term, `education.html?term=${encodeURIComponent(term.slug)}`),
        el('p', term.short), el('span', term.level, 'rl-meta'));
      items.append(row);
    }
    more.hidden = matches.length <= pageSize;
  }
  function reset() { pageSize = 25; paint(); }
  input.addEventListener('input', reset);
  levels.addEventListener('change', reset);
  more.addEventListener('click', () => { pageSize += 25; paint(); });
  paint();
}

export function mountEducation() {
  const section = document.querySelector('#glossary');

  function mountGlossary() {
    if (section.dataset.intelligence) return;
    section.setAttribute('data-intelligence','loading');
    const target = el('div');
    target.className = 'rl';
    glossary(target).then(() => {
      section.querySelector('#letters')?.remove();
      section.querySelector('#gloss')?.replaceWith(target);
      section.querySelector('#g-n').textContent = params.has('term') ? 'Term detail' : '';
      section.dataset.intelligence = 'ready';
      if (params.has('term')) section.scrollIntoView();
    }).catch(() => { delete section.dataset.intelligence; });
  }

  if (params.has('term') || location.hash === '#glossary' || !('IntersectionObserver' in window)) mountGlossary();
  else {
    const observer = new IntersectionObserver(items => {
      if (!items.some(item => item.isIntersecting)) return;
      observer.disconnect();
      mountGlossary();
    }, {rootMargin:'200px'});
    observer.observe(section);
  }
}
