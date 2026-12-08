// The /explore/ screen: one handheld device with muscle keys on top, the 3D stage in the middle and
// a console below. It owns this page's DOM and wiring only: content comes from data.js and
// catalog.js, motion facts from motion.js, and the 3D stage from viewer.js.
import { createViewer, nextSpeed } from './viewer.js?v=atlas-refactor-1';
import { PHASES, REGIONS, muscles, movements } from './data.js?v=atlas-refactor-1';
import { MOTIONS } from './motion.js?v=atlas-refactor-1';
import { movesFor, muscleById, plateNo, plural, regionNames, searchAtlas } from './catalog.js?v=atlas-refactor-1';

const $ = (id) => document.getElementById(id);
// The selected muscle record, with `featured` set to the movement on show.
let selected;
let sheetOpen = false;
let viewer = null;
const isDemo = () => viewer?.demo ?? false;
const device = $('device'),
  searchBox = $('search'),
  results = $('searchResults'),
  viewport = $('viewport'),
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The muscle keys, one group per region.
function list() {
  $('muscleList').replaceChildren(
    ...REGIONS.map(({ id: region }) => {
      const group = document.createElement('div');
      group.className = 'key-group';
      group.dataset.region = region;
      group.innerHTML = `<span class="group-label">${region}</span><div class="group-keys"></div>`;
      for (const m of muscles) {
        if (m.region !== region) continue;
        const b = document.createElement('button');
        b.className = 'muscle-row' + (selected.id === m.id ? ' active' : '');
        b.setAttribute('aria-pressed', String(selected.id === m.id));
        b.dataset.id = m.id;
        b.title = `${m.name} · ${plural(movesFor(m.id).length, 'movement')}`;
        b.innerHTML = `<span class="key-no">#${plateNo(m.id)}</span><span class="key-name">${m.name}</span><span class="key-led"></span>`;
        b.onclick = () => select(m.id, true);
        group.lastChild.append(b);
      }
      return group;
    }),
  );
  // Keep the selected key in view when the strip scrolls.
  const strip = document.querySelector('.keys'),
    key = strip.querySelector('.muscle-row.active');
  if (key && strip.scrollWidth > strip.clientWidth) {
    const r = key.getBoundingClientRect(),
      sr = strip.getBoundingClientRect();
    strip.scrollTo({
      left: strip.scrollLeft + r.left - sr.left - (sr.width - r.width) / 2,
      behavior: 'smooth',
    });
  }
}

/**
 * Selects a muscle and renders its entry, readout and keys.
 * @param {string} id A muscle id.
 * @param {boolean} [orient] Turn the body to the side the muscle is on.
 * @param {string | null} [variation] A movement key to show instead of the featured one.
 */
function select(id, orient = false, variation = null) {
  const base = muscles.find((m) => m.id === id);
  if (!base) return;
  const m = { ...base, featured: variation || base.featured };
  selected = m;
  const ex = movements[m.featured];
  if (isDemo()) exitDemo();
  $('muscleName').textContent = m.name;
  $('latinName').textContent = m.latin;
  $('muscleDescription').textContent = m.desc;
  $('selectedLabel').textContent = m.name;
  $('exerciseName').textContent = ex.name;
  $('exerciseIntro').textContent = ex.intro;
  $('difficulty').textContent = ex.level;
  $('difficulty').dataset.level = ex.level;
  $('regionTag').textContent = regionNames[m.region];
  $('regionTag').style.setProperty('--region', `var(--${m.region})`);
  $('reps').textContent = ex.reps;
  $('equipment').textContent = ex.equipment || 'None';
  $('tip').textContent = ex.tip;
  $('avoidCue').textContent = ex.avoid;
  const choices = movesFor(m.id);
  $('exerciseSelect').replaceChildren(
    ...choices.map((key) => {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = movements[key].name;
      opt.selected = key === m.featured;
      return opt;
    }),
  );
  $('exerciseIndex').textContent = plateNo(m.id);
  $('steps').replaceChildren(
    ...ex.steps.map((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    }),
  );
  const supporting = ex.works.filter((x) => x !== m.id);
  $('supporting').replaceChildren(
    ...supporting.map((other) => {
      const btn = document.createElement('button');
      btn.textContent = muscleById[other].name;
      btn.onclick = () => select(other, true);
      return btn;
    }),
  );
  if (ex.works.length === 1) {
    $('supporting').innerHTML = '<span class="latin">A focused movement</span>';
  }
  $('readoutNo').textContent = '#' + plateNo(m.id);
  $('readoutMuscle').textContent = m.name;
  $('readoutLatin').textContent = m.latin;
  $('readoutMove').textContent = ex.name;
  $('nowPlaying').textContent = ex.name;
  $('prevMove').disabled = $('nextMove').disabled = choices.length < 2;
  $('movesCount').textContent =
    `${plural(choices.length, 'movement')} in the atlas train this muscle`;
  viewer?.highlight(m.id, supporting);
  if (orient) viewer?.face(m.back);
  $('floatingLabel').style.top = m.region === 'lower' ? '60%' : m.region === 'core' ? '42%' : '30%';
  list();
  viewButtons();
}

// Front/Back rocker state follows the body's facing.
function viewButtons() {
  const back = viewer?.facingBack ?? false;
  $('frontBtn').classList.toggle('active', !back);
  $('backBtn').classList.toggle('active', back);
  $('frontBtn').setAttribute('aria-pressed', String(!back));
  $('backBtn').setAttribute('aria-pressed', String(back));
}

function pauseLabel() {
  const playing = viewer?.playing ?? true;
  $('pauseBtn').textContent = playing ? 'Ⅱ' : '▶';
  $('pauseBtn').setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation');
}

function startDemo() {
  if (!viewer?.loaded) return;
  const ex = movements[selected.featured];
  viewer.setMotion(ex.motion, { joint: ex.joint, camera: ex.camera });
  viewer.playing = !reduced;
  cameraButtons(ex.camera);
  document.querySelector('.body-stage').classList.add('is-demo');
  $('demoViews').hidden = false;
  $('phaseControls').hidden = false;
  $('jointReadout').hidden = !viewer.guides;
  $('demoControls').hidden = false;
  $('motionLabel').hidden = false;
  $('floatingLabel').style.display = 'none';
  document.querySelector('.view-tools').style.display = 'none';
  $('stageTitle').textContent = 'THE MOVEMENT / ' + ex.name.toUpperCase();
  $('stageHint').textContent = '↔  Drag to inspect from any angle';
  pauseLabel();
  setSheet(false);
  closeResults();
}

function exitDemo() {
  viewer?.setMotion(null, { back: selected.back });
  document.querySelector('.body-stage').classList.remove('is-demo');
  $('demoViews').hidden = true;
  $('phaseControls').hidden = true;
  $('jointReadout').hidden = true;
  document.querySelectorAll('#steps li').forEach((li) => li.classList.remove('current'));
  $('demoControls').hidden = true;
  $('motionLabel').hidden = true;
  $('floatingLabel').style.display = 'flex';
  document.querySelector('.view-tools').style.display = 'flex';
  $('stageTitle').textContent = 'YOUR BODY, EXPLAINED';
  $('stageHint').textContent = '↔  Drag to rotate · Tap a muscle to explore';
  viewButtons();
}

$('frontBtn').onclick = () => viewer?.turnTo(0);
$('backBtn').onclick = () => viewer?.turnTo(Math.PI);
$('resetBtn').onclick = () => viewer?.reset();
document.querySelectorAll('[data-rotate]').forEach(
  (b) =>
    (b.onclick = () => {
      const d = b.dataset.rotate;
      if (d === 'left' || d === 'right') viewer?.turnBy(d === 'left' ? Math.PI / 4 : -Math.PI / 4);
      else viewer?.tilt(d === 'up' ? 0.2 : -0.2);
    }),
);
$('demoBtn').onclick = startDemo;
$('exitBtn').onclick = exitDemo;
$('pauseBtn').onclick = () => {
  if (!viewer) return;
  viewer.playing = !viewer.playing;
  pauseLabel();
};
$('speedBtn').onclick = () => {
  if (!viewer) return;
  viewer.speed = nextSpeed(viewer.speed);
  $('speedBtn').textContent = viewer.speed + '×';
};
$('scrub').addEventListener('input', (e) => {
  if (!viewer) return;
  viewer.seek(Number(e.target.value) / 100);
  viewer.playing = false;
  pauseLabel();
});
$('aboutBtn').onclick = () => $('about').showModal();
$('closeAbout').onclick = $('startExplore').onclick = () => $('about').close();
// A click on the dialog element itself outside its box is a click on the backdrop.
$('about').onclick = (e) => {
  if (e.target === $('about')) {
    const r = $('about').getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      $('about').close();
    }
  }
};

function cameraButtons(view) {
  document.querySelectorAll('[data-camera]').forEach((b) => {
    b.classList.toggle('active', b.dataset.camera === view);
    b.setAttribute('aria-pressed', String(b.dataset.camera === view));
  });
}

// Switching movements during a demo restarts the demo with the new movement.
$('exerciseSelect').onchange = (e) => {
  const resume = isDemo();
  select(selected.id, false, e.target.value);
  if (resume) startDemo();
};
function stepMove(d) {
  const s = $('exerciseSelect'),
    n = s.options.length;
  if (n < 2) return;
  s.selectedIndex = (s.selectedIndex + d + n) % n;
  s.dispatchEvent(new Event('change'));
}
$('prevMove').onclick = () => stepMove(-1);
$('nextMove').onclick = () => stepMove(1);

// Console search: muscles and movements in one list.
let hits = [],
  hit = 0;
function closeResults() {
  results.hidden = true;
  searchBox.setAttribute('aria-expanded', 'false');
}
function runSearch() {
  if (!searchBox.value.trim()) {
    closeResults();
    return;
  }
  hits = searchAtlas(searchBox.value).map(({ muscleId, movementKey }) => {
    const m = muscleById[muscleId];
    return movementKey
      ? { muscleId, movementKey, tag: 'Move', name: movements[movementKey].name, hint: m.name }
      : {
          muscleId,
          movementKey,
          tag: '#' + plateNo(muscleId),
          name: m.name,
          hint: regionNames[m.region],
        };
  });
  hit = 0;
  results.replaceChildren(
    ...(hits.length
      ? hits.map((h, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'result';
          b.setAttribute('role', 'option');
          b.setAttribute('aria-selected', String(i === hit));
          b.append(...['b', 'span', 'small'].map((t) => document.createElement(t)));
          b.children[0].textContent = h.tag;
          b.children[1].textContent = h.name;
          b.children[2].textContent = h.hint;
          // Keep focus in the search box so its blur does not close the list before the click.
          b.onmousedown = (e) => e.preventDefault();
          b.onclick = () => choose(h);
          return b;
        })
      : [
          Object.assign(document.createElement('p'), {
            className: 'result-empty',
            textContent: 'No match. Try “abs” or “squat”.',
          }),
        ]),
  );
  results.hidden = false;
  searchBox.setAttribute('aria-expanded', 'true');
}
function choose(h) {
  if (!h) return;
  select(h.muscleId, true, h.movementKey);
  searchBox.value = '';
  closeResults();
  searchBox.blur();
}
searchBox.addEventListener('input', runSearch);
searchBox.addEventListener('focus', runSearch);
searchBox.addEventListener('blur', () => setTimeout(closeResults, 120));
searchBox.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!hits.length) return;
    e.preventDefault();
    hit = (hit + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length;
    [...results.children].forEach((b, i) => b.setAttribute('aria-selected', String(i === hit)));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    choose(hits[hit]);
  } else if (e.key === 'Escape') {
    searchBox.value = '';
    closeResults();
    searchBox.blur();
  }
});

// Entry sheet: the muscle's page slides over the screen instead of the page scrolling.
function showTab(tab) {
  document
    .querySelectorAll('[data-tab]')
    .forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  document.querySelectorAll('[data-panel]').forEach((p) => (p.hidden = p.dataset.panel !== tab));
}
function setSheet(open, tab) {
  sheetOpen = open;
  device.classList.toggle('sheet-open', open);
  $('infoSheet').inert = !open;
  $('infoBtn').setAttribute('aria-expanded', String(open));
  if (tab) showTab(tab);
  if (open) $('closeSheet').focus({ preventScroll: true });
}
$('infoBtn').onclick = () => setSheet(!sheetOpen);
$('readoutBtn').onclick = () => setSheet(true, 'muscle');
$('closeSheet').onclick = () => setSheet(false);
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
document.querySelector('[data-action=watch]').onclick = startDemo;
addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement !== searchBox && !$('about').open) {
    e.preventDefault();
    searchBox.focus();
  } else if (e.key === 'Escape' && sheetOpen && !$('about').open) setSheet(false);
});
// A vertical wheel scrolls the key strip sideways when it overflows.
document.querySelector('.keys').addEventListener(
  'wheel',
  (e) => {
    const s = e.currentTarget;
    if (s.scrollWidth > s.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      s.scrollLeft += e.deltaY;
      e.preventDefault();
    }
  },
  { passive: false },
);
document.querySelectorAll('[data-camera]').forEach(
  (b) =>
    (b.onclick = () => {
      viewer?.setCamera(b.dataset.camera);
      cameraButtons(b.dataset.camera);
    }),
);
$('guidesBtn').onclick = () => {
  if (!viewer) return;
  viewer.guides = !viewer.guides;
  $('guidesBtn').textContent = viewer.guides ? 'Guides on' : 'Guides off';
  $('guidesBtn').setAttribute('aria-pressed', String(viewer.guides));
  $('jointReadout').hidden = !viewer.guides;
};
document.querySelectorAll('[data-phase]').forEach(
  (b) =>
    (b.onclick = () => {
      if (!viewer) return;
      viewer.seekPhase(Number(b.dataset.phase));
      viewer.playing = false;
      pauseLabel();
    }),
);
select('chest');

// The 3D stage. The muscle list, search and entries above work without it.
function onFrame({ state, jointText, seated, detail, progress }) {
  if (state) {
    const ex = movements[selected.featured];
    $('scrub').value = String((progress % 1) * 100);
    $('phaseLabel').textContent = PHASES[state.phase].caption;
    $('formCue').textContent = ex.cues[state.phase];
    document.querySelectorAll('[data-phase]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.phase) === state.phase);
      b.setAttribute('aria-pressed', String(Number(b.dataset.phase) === state.phase));
    });
    $('sideCue').textContent = MOTIONS[ex.motion].alternates
      ? `Repetition ${Math.floor(progress) + 1} · alternating sides`
      : seated
        ? 'Same side for the set · then switch sides'
        : detail
          ? 'Detail view · demonstration timing'
          : 'Study the movement · demonstration timing';
    // Four phases over three steps: Setup is the first step, Move and Hold the second, Return
    // the third.
    document
      .querySelectorAll('#steps li')
      .forEach((li, i) =>
        li.classList.toggle('current', i === (state.phase === 0 ? 0 : state.phase === 3 ? 2 : 1)),
      );
    if (jointText) $('jointReadout').textContent = jointText;
  }
  const mode = isDemo() ? (viewer.playing ? 'playing' : 'paused') : 'ready';
  if (device.dataset.state !== mode) device.dataset.state = mode;
  // An open sheet covers the right of a wide stage: shift the body into the space left.
  viewer.setShift(
    sheetOpen && viewport.clientWidth > 760
      ? Math.min($('infoSheet').offsetWidth + 24, viewport.clientWidth * 0.5) / 2
      : 0,
  );
}

function failed(error) {
  console.error(error);
  device.dataset.state = 'error';
  $('loading').hidden = false;
  $('loading').textContent =
    'The anatomical model could not load. Reload to retry, or check WebGL support. The muscle list and exercise instructions are still available.';
  $('demoBtn').disabled = true;
  $('demoBtn').querySelector('.key-label').textContent = 'No 3D';
  $('floatingLabel').style.display = 'none';
}

try {
  $('loading').textContent = 'Loading anatomical model…';
  $('demoBtn').disabled = true;
  viewer = createViewer(viewport, { onPick: (id) => select(id), onView: viewButtons, onFrame });
  viewer.highlight(
    selected.id,
    movements[selected.featured].works.filter((x) => x !== selected.id),
  );
  await viewer.ready;
  $('loading').hidden = true;
  $('demoBtn').disabled = false;
} catch (error) {
  failed(error);
}
