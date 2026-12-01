import { articleURL } from './article-intelligence.js';

const root = document.querySelector('#rl-content');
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

function dateLabel(date) {
  return new Intl.DateTimeFormat('en-GB', {dateStyle:'long', timeZone:'UTC'}).format(new Date(date));
}

async function events() {
  const records = (await json('events.json')).sort((a,b) => b.date.localeCompare(a.date));
  const types = Object.fromEntries([...new Set(records.map(event=>event.type))].map(type=>[type,type.replaceAll('-', ' ')]));
  const selected = params.get('event');
  if (selected) {
    const event = records.find(record=>record.event_id === selected);
    if (!event) throw new Error('Event unavailable');
    root.replaceChildren(link('All historical events', 'research-library.html'),
      el('h2', event.title), el('p', `${dateLabel(event.date)} · ${types[event.type]} · ${event.countries.join(', ')}`, 'rl-meta'),
      el('p', event.summary), link('Read the related article', articleURL(event.article_id)),
      el('h3', 'Primary sources'));
    const sources = list();
    for (const source of event.sources) {
      const row = el('li');
      row.append(link(source.name, source.url));
      sources.append(row);
    }
    root.append(sources);
    return;
  }
  const filter = options([['','All event types'], ...Object.entries(types)]);
  const regions = options([['', 'All countries'], ...[...new Set(records.flatMap(event => event.countries))]
    .sort().map(code => [code, new Intl.DisplayNames(['en'], {type:'region'}).of(code)])]);
  const items = list();
  const status = el('p', '', 'rl-meta');
  const controls = el('div', null, 'rl-toolbar');
  controls.append(labeled('Event type', filter), labeled('Country', regions));
  root.replaceChildren(el('h2', 'Historical events'), controls, status, items);
  function paint() {
    items.replaceChildren();
    const matches = records.filter(record => (!filter.value || record.type === filter.value) &&
      (!regions.value || record.countries.includes(regions.value)));
    status.textContent = `${matches.length} evidence-backed events`;
    for (const event of matches) {
      const row = el('li');
      row.append(el('div', dateLabel(event.date), 'rl-meta'),
        link(event.title, `research-library.html?event=${encodeURIComponent(event.event_id)}`), el('p', event.summary));
      items.append(row);
    }
  }
  filter.addEventListener('change', paint);
  regions.addEventListener('change', paint);
  paint();
}

async function glossary() {
  const slug = params.get('term');
  if (slug) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Invalid term');
    const bucket = /^[a-z]/.test(slug) ? slug[0] : '0';
    const rows = await json(`glossary/${bucket}.json`);
    if (!Object.hasOwn(rows, slug)) throw new Error('Term unavailable');
    const term = rows[slug];
    root.replaceChildren(link('Browse glossary', 'research-library.html?view=glossary'),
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
        row.append(link(item.label, `research-library.html?term=${encodeURIComponent(item.slug)}`));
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
  root.replaceChildren(el('h2', 'Financial glossary'), controls, status, items, more);
  let pageSize = 25;
  function paint() {
    const query = normalize(input.value);
    const matches = rows.filter(row => (!levels.value || row.level === levels.value) &&
      (!query || row.search.includes(query)));
    items.replaceChildren();
    status.textContent = `${matches.length} terms · showing ${Math.min(matches.length, pageSize)}`;
    for (const term of matches.slice(0,pageSize)) {
      const row = el('li');
      row.append(link(term.term, `research-library.html?term=${encodeURIComponent(term.slug)}`),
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

async function learn() {
  const lessons = await json('lessons.json');
  const selected = params.get('lesson');
  if (selected) {
    if (!Object.hasOwn(lessons, selected)) throw new Error('Lesson unavailable');
    const lesson = lessons[selected];
    const form = el('form');
    const feedback = el('p');
    feedback.setAttribute('role','status');
    lesson.questions.forEach((question, index) => {
      const group = el('fieldset');
      group.append(el('legend', question.prompt));
      question.options.forEach((text, option) => {
        const label = el('label');
        const input = el('input');
        input.type = 'radio';
        input.name = `question-${index}`;
        input.value = String(option);
        input.required = true;
        label.append(input, ' ', text);
        group.append(label);
      });
      form.append(group);
    });
    form.append(el('button','Check answers'), feedback);
    form.onsubmit = event => {
      event.preventDefault();
      const answers = new FormData(form);
      const results = lesson.questions.map((q,i) => answers.get(`question-${i}`) === String(q.answer));
      feedback.replaceChildren(el('strong', `${results.filter(Boolean).length} of ${results.length} correct`));
      for (const [i,q] of lesson.questions.entries()) feedback.append(el('span', ` · Q${i + 1}: ${q.explanation}`));
    };
    root.replaceChildren(link('Course catalog','research-library.html?view=learn'),el('h2',lesson.title),
      ...lesson.body.map(p=>el('p',p)),link('Open the source article',articleURL(lesson.article)),
      el('h3','Knowledge check'),form);
    return;
  }
  const catalog = await json('curriculum.json');
  root.replaceChildren(el('h2','Course catalog'),
    el('p',`${catalog.planned_courses} approved courses · ${catalog.planned_lessons} planned lessons`, 'rl-meta'));
  for (const track of catalog.tracks) {
    root.append(el('h3', `${track.id} · ${track.title}`));
    const courses = list();
    for (const course of track.courses) {
      const row = el('li', `${course.title} · ${course.lessons} planned lessons`);
      const available = Object.entries(lessons).filter(([, record]) => record.course === course.number);
      if (available.length) {
        const details = el('details');
        const count = available.filter(([, record]) => !record.assessment).length;
        details.append(el('summary', `${count} lessons available`));
        const lessonList = el('ol');
        for (const [slug, record] of available) {
          const item = el('li');
          item.append(link(record.title, `research-library.html?lesson=${encodeURIComponent(slug)}`));
          lessonList.append(item);
        }
        details.append(lessonList);
        row.append(details);
      }
      courses.append(row);
    }
    root.append(courses);
  }
}

const selected = params.has('term') || params.get('view') === 'glossary' ? 'glossary'
  : params.has('lesson') || params.get('view') === 'learn' ? 'learn' : 'events';
const navigation = document.querySelectorAll('.rl nav a');
navigation[['events','glossary','learn'].indexOf(selected)]?.setAttribute('aria-current', 'page');
({events,glossary,learn})[selected]().catch(() => {
  root.replaceChildren(el('p','This item is unavailable.'),
    link('Return to the Research Library','research-library.html'));
});
