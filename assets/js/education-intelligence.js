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

function moduleUrl(slug) {
  return `lesson.html?module=${encodeURIComponent(slug)}`;
}

export function mountEducation() {
  const courseList = document.querySelector('#intelligence-courses');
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
  body.replaceChildren(...lesson.body.map(p => el('p', p)), link('Read the source article', `story.html?id=${encodeURIComponent(lesson.article)}&intelligence=1`));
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
