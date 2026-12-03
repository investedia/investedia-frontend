import { articleURL } from './article-intelligence.js';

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

function moduleUrl(slug) {
  return `lesson.html?module=${encodeURIComponent(slug)}`;
}

export function mountEducation() {
  const section = document.querySelector('#glossary');
  const courseList = document.querySelector('#intelligence-courses');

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

  courseList.addEventListener('toggle', async () => {
    if (!courseList.open || courseList.dataset.loaded) return;
    courseList.dataset.loaded = 'true';
    const target = courseList.querySelector('div');
    try {
      const [catalog, lessons] = await Promise.all([json('curriculum.json'), json('lessons.json')]);
      target.replaceChildren(el('p', `${catalog.planned_courses} approved courses · ${catalog.planned_lessons} planned lessons`, 'rl-meta'));
      for (const track of catalog.tracks) {
        const group = list();
        target.append(el('h3', track.title), group);
        for (const course of track.courses) {
          const row = el('li', `${course.title} · ${course.lessons} planned lessons`);
          const modules = Object.entries(lessons).filter(([, record]) => record.course === course.number);
          if (modules.length) row.append(' · ', link('Open course', moduleUrl(modules[0][0])));
          group.append(row);
        }
      }
    } catch {
      target.textContent = 'The approved course plan is temporarily unavailable.';
      delete courseList.dataset.loaded;
    }
  });
}

export async function mountLesson(slug) {
  const [lessons, catalog] = await Promise.all([json('lessons.json'), json('curriculum.json')]);
  if (!Object.hasOwn(lessons, slug)) throw new Error('Missing lesson');
  const lesson = lessons[slug];
  const course = catalog.tracks.flatMap(track => track.courses).find(row => row.number === lesson.course);
  const modules = Object.entries(lessons).filter(([, record]) => record.course === lesson.course);
  const count = modules.filter(([, record]) => !record.assessment).length;
  const progressKey = 'inv-intelligence-course-progress';
  let passed = {};
  try { passed = JSON.parse(localStorage.getItem(progressKey) || '{}') || {}; } catch {}
  const at = modules.findIndex(([key]) => key === slug);
  const title = document.querySelector('#l-title');
  const body = document.querySelector('#l-body');
  const extra = document.querySelector('#l-extra');
  const navigation = document.querySelector('#mods');
  const next = document.querySelector('#next');
  const previous = document.querySelector('#prev');
  document.querySelector('#mark').hidden = true;
  document.querySelector('#c-title').textContent = course.title;
  document.querySelector('#c-topic').textContent = 'Investedia Education';
  document.querySelector('#l-meta').textContent = lesson.assessment ? 'Final assessment' : `Lesson ${at + 1} of ${course.lessons}`;
  title.textContent = lesson.title;
  body.replaceChildren(...lesson.body.map(p => el('p', p)), link('Read the source article', articleURL(lesson.article)));
  previous.href = at > 0 ? moduleUrl(modules[at - 1][0]) : 'education.html#courses';
  previous.textContent = at > 0 ? '← Previous' : 'Back to courses';
  next.href = at + 1 < modules.length ? moduleUrl(modules[at + 1][0]) : 'education.html#courses';
  next.textContent = at + 1 < modules.length ? 'Next →' : 'Back to courses';

  function updateProgress() {
    const completed = modules.filter(([key, record]) => !record.assessment && passed[key]).length;
    document.querySelector('#c-prog').textContent = `${completed} of ${course.lessons} lessons passed`;
    document.querySelector('#c-meter').style.width = `${100 * completed / course.lessons}%`;
    navigation.replaceChildren();
    for (const [key, record] of modules) {
      const item = el('li');
      const anchor = link(record.title, moduleUrl(key));
      if (key === slug) anchor.classList.add('cur');
      if (passed[key]) anchor.classList.add('done');
      item.append(anchor);
      navigation.append(item);
    }
    return completed;
  }

  const completed = updateProgress();
  if (lesson.assessment && (completed !== count || completed !== course.lessons)) {
    extra.replaceChildren(el('p', 'Pass each lesson quiz to unlock the final assessment.'));
    return;
  }
  const form = el('form');
  form.className = 'rl';
  const feedback = el('p');
  feedback.setAttribute('role','status');
  lesson.questions.forEach((question, index) => {
    const field = el('fieldset');
    field.append(el('legend', question.prompt));
    question.options.forEach((text, option) => {
      const label = el('label');
      const input = el('input');
      input.type = 'radio';
      input.name = `question-${index}`;
      input.value = String(option);
      input.required = true;
      label.append(input, ' ', text);
      field.append(label);
    });
    form.append(field);
  });
  const submit = el('button', 'Check answers');
  submit.type = 'submit';
  form.append(submit, feedback);
  form.onsubmit = event => {
    event.preventDefault();
    const answers = new FormData(form);
    const correct = lesson.questions.filter((q, i) => answers.get(`question-${i}`) === String(q.answer)).length;
    if (correct === lesson.questions.length) {
      passed[slug] = true;
      try { localStorage.setItem(progressKey, JSON.stringify(passed)); } catch {}
      updateProgress();
    }
    feedback.replaceChildren(el('strong', `${correct} of ${lesson.questions.length} correct`));
    const explanations = el('ol');
    for (const question of lesson.questions) explanations.append(el('li', question.explanation));
    feedback.append(explanations);
  };
  extra.replaceChildren(el('h2', 'Knowledge check'), form);
}
