const assetBase = new URL('./intelligence/', import.meta.url);

export function articleURL(id) {
  return `story.html?id=${encodeURIComponent(id)}&intelligence=1`;
}

export async function intelligenceRecord(article, fetcher = fetch) {
  if (!/^n[0-9a-f]{10}$/.test(article?.id || '')) return null;
  try {
    const response = await fetcher(new URL(`articles/${article.id}.json`, assetBase));
    if (!response.ok) return null;
    const record = await response.json();
    if (record.id !== article.id || record.published_at !== article.published_at ||
        record.source?.url !== article.source?.url || !/^[a-z0-9-]+$/.test(record.event_id || '') ||
        !Array.isArray(record.paragraphs) || !record.paragraphs.length ||
        record.paragraphs.some(part => typeof part !== 'string' || !part.trim())) return null;
    return record;
  } catch {
    return null;
  }
}

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function link(text, href) {
  const node = element('a', text);
  node.href = href;
  return node;
}

function paragraph(text, term) {
  const node = element('p');
  let used = false;
  text.split('**').forEach((part, index) => {
    if (index % 2) {
      node.append(element('strong', part));
      return;
    }
    const at = !used && term?.label ? part.indexOf(term.label) : -1;
    if (at < 0) {
      node.append(part);
      return;
    }

    used = true;
    const wrapper = element('span', null, 'ai2-term');
    const trigger = element('button', term.label);
    trigger.type = 'button';
    trigger.setAttribute('aria-expanded', 'false');
    const definition = element('span', term.definition, 'ai2-definition');
    definition.hidden = true;
    if (term.glossary) {
      trigger.addEventListener('click', async () => {
        try {
          const bucket = /^[a-z]/.test(term.glossary) ? term.glossary[0] : '0';
          const response = await fetch(new URL(`glossary/${bucket}.json`, assetBase));
          if (response.ok && Object.hasOwn(await response.json(), term.glossary)) {
            definition.append(' ', link('Related glossary entry', `education.html?term=${encodeURIComponent(term.glossary)}`));
          }
        } catch {}
      }, {once: true});
    }
    const show = open => {
      definition.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
    };
    trigger.addEventListener('click', () => show(definition.hidden));
    wrapper.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        show(false);
        trigger.focus();
      }
    });
    wrapper.addEventListener('focusout', event => {
      if (!wrapper.contains(event.relatedTarget)) show(false);
    });
    wrapper.append(trigger, definition);
    node.append(part.slice(0, at), wrapper, part.slice(at + term.label.length));
  });
  return node;
}

function volumeFigure(series) {
  const figure = element('figure', null, 'ai2-figure');
  figure.append(element('figcaption', `${series.title} · ${series.unit}`));
  const max = Math.max(...series.values.map(([, value]) => value));
  for (const [label, value] of series.values) {
    const row = element('div', null, 'ai2-series');
    const bar = element('span', null, 'ai2-bar');
    const fill = element('i');
    fill.style.width = `${100 * value / max}%`;
    bar.setAttribute('aria-hidden', 'true');
    bar.append(fill);
    row.append(element('span', label), bar, element('strong', value.toLocaleString('en-US')));
    figure.append(row);
  }
  return figure;
}

function saveButton(id) {
  const button = element('button', 'Save', 'ai2-save');
  button.type = 'button';
  const key = `inv-intelligence-save:${id}`;
  function update(saved) {
    button.textContent = saved ? 'Saved' : 'Save';
    button.setAttribute('aria-pressed', String(saved));
  }
  let saved = false;
  try { saved = localStorage.getItem(key) === '1'; } catch {}
  update(saved);
  button.onclick = () => {
    saved = !saved;
    try {
      if (saved) localStorage.setItem(key, '1');
      else localStorage.removeItem(key);
    } catch {}
    update(saved);
  };
  return button;
}

export function mountIntelligence(root, article, record) {
  const brief = root.querySelector('.sp-sum');
  const layout = root.querySelector('.sp-pg');
  const actions = root.querySelector('.sp-acts');
  if (!brief || !layout || !actions) return;

  const body = element('article', null, 'ai2-prose');
  const termIndex = record.term ? record.paragraphs.findIndex(text => text.includes(record.term.label)) : -1;
  for (const [index, text] of record.paragraphs.entries()) {
    body.append(paragraph(text, index === termIndex ? record.term : null));
    if (index === 0 && record.series) body.append(volumeFigure(record.series));
  }
  const original = element('details', null, 'ai2-before');
  original.append(element('summary', 'Compare with the original brief'),
    element('p', record.original.summary), element('p', record.original.context));
  brief.replaceWith(body, original);

  const context = element('aside', null, 'ai2-side');
  context.append(element('h2', 'In context'),
    element('p', [article.location?.place, article.location?.country].filter(Boolean).join(', ')),
    link('Historical evidence', '#historical-evidence'),
    link('Open on Globe', `assets/globe/news.html?story=${encodeURIComponent(article.id)}`));
  if (record.lesson) {
    fetch(new URL('lessons.json', assetBase)).then(async response => {
      if (response.ok && Object.hasOwn(await response.json(), record.lesson)) {
        context.append(link('Related lesson and quiz', `lesson.html?module=${encodeURIComponent(record.lesson)}`));
      }
    }).catch(() => {});
  }
  const assets = [...new Set((article.impacts || []).filter(impact => impact.asset?.id)
    .map(impact => impact.asset.n || impact.name).filter(Boolean))];
  if (assets.length) {
    const exposure = element('details', null, 'ai2-exposure');
    const names = element('ul');
    for (const name of assets) names.append(element('li', name));
    exposure.append(element('summary', 'Assets linked in the archive'), names);
    original.after(exposure);
  }
  layout.querySelector('.sp-side')?.replaceWith(context);
  const evidence = element('details', null, 'ai2-exposure');
  evidence.id = 'historical-evidence';
  evidence.append(element('summary', 'Historical evidence'), link(article.source.name, article.source.url));
  evidence.addEventListener('toggle', async () => {
    if (!evidence.open || evidence.dataset.loaded) return;
    evidence.dataset.loaded = 'true';
    try {
      const response = await fetch(new URL('events.json', assetBase));
      if (!response.ok) return;
      const match = (await response.json()).find(event => event.event_id === record.event_id);
      if (match) evidence.append(element('p', `${match.date} · ${match.summary}`));
      const explorer = await fetch(new URL('../research/verified-events.json', assetBase));
      if (!explorer.ok) return;
      const records = await explorer.json();
      if (Array.isArray(records) && records.some(event =>
          event.event_id === record.event_id && event.article_id === article.id)) {
        evidence.append(link('Open in Historical Explorer',
          `research.html#event/${encodeURIComponent(record.event_id)}`));
      }
    } catch {}
  });
  context.append(evidence);
  context.querySelector('a[href="#historical-evidence"]').addEventListener('click', () => { evidence.open = true; });
  const oldTimeline = layout.querySelector('.sp-tl')?.closest('section');
  if (oldTimeline) oldTimeline.hidden = true;
  for (const item of layout.querySelectorAll('#sp-mi, #sp-px, .sp-more')) item.hidden = true;
  const caption = root.querySelector('.sp-im .cr');
  if (caption && article.image?.source_url && /^https:\/\//.test(article.image.source_url)) {
    caption.replaceChildren(document.createTextNode('Illustration · '),
      link([article.image.credit, article.image.source].filter(Boolean).join(' · '), article.image.source_url));
  }
  actions.append(saveButton(article.id));
  const styles = element('link');
  styles.rel = 'stylesheet';
  styles.href = new URL('./article-intelligence.css', import.meta.url).href;
  document.head.append(styles);
  root.classList.add('ai2');
  root.dataset.intelligence = 'ready';
}
