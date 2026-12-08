// The header search on every page: muscles by name, Latin name or region and movements by name,
// each opening its page. The box is hidden in the markup and shown here, so pages without
// JavaScript have no dead control. The content loads on first use. Press / to focus it.
const box = document.querySelector('[data-search]');
if (box) {
  const input = box.querySelector('input');
  const list = box.querySelector('[role="listbox"]');
  let content = null;
  let hits = [];
  let active = -1;
  box.hidden = false;

  const load = () => {
    if (!content) {
      content = Promise.all([
        import('./catalog.js?v=atlas-refactor-1'),
        import('./data.js?v=atlas-refactor-1'),
      ]).then(([catalog, data]) => ({ ...catalog, ...data }));
    }
    return content;
  };

  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };

  const mark = (i) => {
    active = i;
    [...list.querySelectorAll('[role="option"]')].forEach((li, n) =>
      li.setAttribute('aria-selected', String(n === i)),
    );
    if (i < 0) input.removeAttribute('aria-activedescendant');
    else input.setAttribute('aria-activedescendant', `search-hit-${i}`);
  };

  const go = (hit) => {
    if (hit) location.href = hit.href;
  };

  async function run() {
    const query = input.value;
    if (!query.trim()) {
      hits = [];
      close();
      return;
    }
    const c = await load();
    if (input.value !== query) return; // a newer keystroke has its own run
    hits = c.searchAtlas(query).map(({ muscleId, movementKey }) => {
      const m = c.muscleById[muscleId];
      return movementKey
        ? { href: c.movePath(movementKey), tag: 'Move', name: c.movements[movementKey].name, hint: m.name }
        : { href: c.musclePath(muscleId), tag: `Plate ${c.plateNo(muscleId)}`, name: m.name, hint: c.regionNames[m.region] };
    });
    list.replaceChildren(
      ...(hits.length
        ? hits.map((h, i) => {
            const li = document.createElement('li');
            li.id = `search-hit-${i}`;
            li.setAttribute('role', 'option');
            for (const [cls, text] of [['tag', h.tag], ['name', h.name], ['hint', h.hint]]) {
              const span = document.createElement('span');
              span.className = cls;
              span.textContent = text;
              li.append(span);
            }
            // Keep focus in the box, so the click lands before blur closes the list.
            li.onmousedown = (e) => e.preventDefault();
            li.onclick = () => go(h);
            return li;
          })
        : [Object.assign(document.createElement('li'), { className: 'empty', textContent: 'No match. Try “abs” or “squat”.' })]),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    mark(hits.length ? 0 : -1);
  }

  input.addEventListener('focus', load, { once: true });
  input.addEventListener('input', run);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!hits.length) return;
      e.preventDefault();
      if (list.hidden) run();
      else mark((active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(hits[Math.max(active, 0)]);
    } else if (e.key === 'Escape') {
      if (list.hidden) input.blur();
      input.value = '';
      hits = [];
      close();
    }
  });
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      input.focus();
    }
  });
}
