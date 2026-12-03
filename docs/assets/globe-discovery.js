// Supplement the Globe's map actions with destinations from the shared catalogue.
(() => {
  const input = document.getElementById('qi'), list = document.getElementById('qr');
  if (!input || !list) return;
  let revision = 0, timer;
  function refresh() {
    const current = ++revision, query = input.value.trim();
    clearTimeout(timer);
    list.querySelector('[data-discovery]')?.remove();
    if (query.length < 2) return;
    timer = setTimeout(async () => {
      try {
        const {results} = await window.InvSearch.search(query, {limit: 5});
        if (revision !== current || document.activeElement !== input || !results.length) return;
        const section = document.createElement('div');
        section.dataset.discovery = '';
        for (const result of results) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = result.title + ' · ' + result.category;
          const destination = new URL(result.url, new URL('../../', location.href));
          button.onclick = () => location.assign(destination.href);
          section.append(button);
        }
        list.append(section);
      } catch { /* Local Globe actions remain available when catalogue loading fails. */ }
    }, 90);
  }
  input.addEventListener('input', refresh);
  input.addEventListener('focus', refresh);
  input.addEventListener('keydown', event => {
    if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
    const buttons = [...list.querySelectorAll('button')];
    if (!buttons.length) return;
    event.preventDefault();
    const selected = buttons.findIndex(button => button.classList.contains('on'));
    const next = Math.max(0, Math.min(buttons.length - 1, selected + (event.key === 'ArrowDown' ? 1 : -1)));
    buttons.forEach((button,index) => button.classList.toggle('on', index === next));
    buttons[next].scrollIntoView({block:'nearest'});
  });
})();
