// The generated pages' front-end: mounts the 3D viewer (viewer.js, about 1.2 MB with the model)
// into each figure once it comes near the screen, and runs its controls and leader-line labels.
// The pages read fine without it.
//
// The markup tools/build-pages.mjs emits for it:
// - script#atlas-links: JSON {muscle id: plate URL}, where tapping a muscle goes.
// - .stage[data-stage] inside a <figure>: "explore" (turn the body, tap a muscle to open its
//   plate) or "demo" (play a movement). data-muscle is highlighted, data-supporting (ids joined
//   by commas) shown as supporting, data-back starts from the back; a demo's data-motion,
//   data-joint and data-camera go to setMotion().
// - In the stage: p.stage-status, for the failure message, and on plates li[data-callout] per
//   labelled muscle id, the plate's own muscle first.
// - In the figure: button[data-face] ("front" | "back") on plates; on demos button[data-play],
//   button[data-speed], button[data-guides], [data-joint-readout], button[data-phase] (0-3) and
//   button[data-view] (a setCamera() view), input[data-scrub] (0-1000 through the repetition).
//   Anywhere on the page, li[data-phase-item] (0-3).
// The stage gets data-ready once the live model shows, or data-failed if it cannot load.
const links = JSON.parse(document.getElementById('atlas-links')?.textContent || '{}');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// How far below the screen a figure starts mounting, in px.
const MOUNT_AHEAD = 300;
// Leader-line labels (see callouts()). LABEL_EDGE matches the labels' `right` in site.css and
// LABEL_HALF_HEIGHT half their line height there.
const LABEL_GAP = 24;
const LABEL_EDGE = 10;
const LABEL_HALF_HEIGHT = 10;
const LINE_TO_LABEL = 4; // gap between a line's end and its label
const ELBOW_RUN = 18; // how far a line runs right from its dot before it bends
const NARROW_STAGE = 420; // narrower stages name only the plate's own muscle

for (const el of document.querySelectorAll('[data-stage]')) {
  // A figure already on screen mounts at once; an observer's first callback can wait for a slow
  // frame.
  if (el.getBoundingClientRect().top < innerHeight + MOUNT_AHEAD) {
    mount(el);
    continue;
  }
  const io = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        mount(el);
      }
    },
    { rootMargin: `${MOUNT_AHEAD}px` },
  );
  io.observe(el);
}

async function mount(el) {
  const figure = el.closest('figure') || document;
  const status = el.querySelector('.stage-status');
  let viewer = null;
  try {
    const { createViewer, nextSpeed } = await import('/viewer.js?v=atlas-refactor-1');
    const faces = [...figure.querySelectorAll('[data-face]')];
    const syncFaces = () =>
      faces.forEach((b) =>
        b.setAttribute('aria-pressed', String((b.dataset.face === 'back') === viewer.facingBack)),
      );
    const demo = el.dataset.stage === 'demo' ? demoControls(figure, nextSpeed) : null;
    // The leader lines' svg goes into the stage before the viewer's canvas.
    const notes = callouts(el);
    viewer = createViewer(el, {
      onPick: (id) => {
        if (links[id] && id !== el.dataset.muscle) location.href = links[id];
      },
      onView: () => viewer && syncFaces(),
      onFrame: (f) => {
        demo?.frame(f);
        notes?.place(f.labels);
      },
    });
    if (notes) viewer.track(notes.ids);
    viewer.highlight(
      el.dataset.muscle || null,
      el.dataset.supporting ? el.dataset.supporting.split(',') : [],
    );
    if (!demo) {
      viewer.face('back' in el.dataset);
      for (const b of faces) {
        b.onclick = () => viewer.turnTo(b.dataset.face === 'back' ? Math.PI : 0);
      }
    }
    await viewer.ready;
    if (demo) {
      viewer.setMotion(el.dataset.motion, { joint: el.dataset.joint, camera: el.dataset.camera });
      viewer.playing = !reduced;
      demo.bind(viewer);
    }
    el.dataset.ready = '';
  } catch (error) {
    console.error(error);
    viewer?.destroy();
    el.dataset.failed = '';
    status.textContent =
      'The 3D model could not load in this browser. Everything on this page is also written out below.';
  }
}

// The movement player's controls. bind() wires them once the viewer is ready; frame() marks the
// current phase and the joint readout.
function demoControls(figure, nextSpeed) {
  const q = (s) => figure.querySelector(s);
  const qa = (s) => [...document.querySelectorAll(s)];
  const play = q('[data-play]');
  const speed = q('[data-speed]');
  const guides = q('[data-guides]');
  const readout = q('[data-joint-readout]');
  const phaseBtns = [...figure.querySelectorAll('[data-phase]')];
  const phaseItems = qa('[data-phase-item]');
  const views = [...figure.querySelectorAll('[data-view]')];
  const scrub = q('[data-scrub]');
  let viewer = null;
  let shown = -1;
  let scrubbing = false;
  const playLabel = () => {
    play.textContent = viewer.playing ? 'Pause' : 'Play';
    play.setAttribute('aria-label', viewer.playing ? 'Pause animation' : 'Play animation');
  };
  return {
    bind(v) {
      viewer = v;
      playLabel();
      play.onclick = () => {
        viewer.playing = !viewer.playing;
        playLabel();
      };
      for (const b of phaseBtns) {
        b.onclick = () => {
          viewer.seekPhase(Number(b.dataset.phase));
          viewer.playing = false;
          playLabel();
        };
      }
      for (const b of views) {
        b.onclick = () => {
          viewer.setCamera(b.dataset.view);
          views.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        };
      }
      // Dragging the slider pauses on the chosen moment; the player follows it from there.
      scrub.oninput = () => {
        viewer.seek(Number(scrub.value) / 1000);
        viewer.playing = false;
        playLabel();
      };
      scrub.onpointerdown = () => (scrubbing = true);
      scrub.onpointerup = scrub.onpointercancel = () => (scrubbing = false);
      speed.onclick = () => {
        viewer.speed = nextSpeed(viewer.speed);
        speed.textContent = viewer.speed + '×';
      };
      guides.onclick = () => {
        viewer.guides = !viewer.guides;
        guides.textContent = viewer.guides ? 'Guides on' : 'Guides off';
        guides.setAttribute('aria-pressed', String(viewer.guides));
        readout.hidden = !viewer.guides;
      };
    },
    // Called every frame: the slider follows the clock; the phase marks and the readout change the
    // page only when they change.
    frame({ state, jointText, progress }) {
      if (!state) return;
      if (!scrubbing) scrub.value = String(Math.round((progress % 1) * 1000));
      if (state.phase !== shown) {
        shown = state.phase;
        phaseBtns.forEach((b) =>
          b.setAttribute('aria-pressed', String(Number(b.dataset.phase) === shown)),
        );
        phaseItems.forEach((li) => {
          if (Number(li.dataset.phaseItem) === shown) li.setAttribute('aria-current', 'step');
          else li.removeAttribute('aria-current');
        });
      }
      if (jointText && readout.textContent !== jointText) readout.textContent = jointText;
    },
  };
}

// Leader lines: a dot on each muscle, a line out to its name at the stage's right edge. Names
// are stacked so they never overlap; on narrow stages only the plate's own muscle is named.
function callouts(el) {
  const items = [...el.querySelectorAll('[data-callout]')];
  if (!items.length) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'leaders');
  svg.setAttribute('aria-hidden', 'true');
  el.append(svg);
  const parts = new Map(
    items.map((li) => {
      li.hidden = true;
      const line = document.createElementNS(NS, 'polyline');
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('r', '4');
      svg.append(line, dot);
      return [li.dataset.callout, { li, line, dot }];
    }),
  );
  const main = items[0].dataset.callout;
  let last = '';
  const hide = (p) => {
    p.li.hidden = true;
    p.line.style.display = p.dot.style.display = 'none';
  };
  return {
    ids: [...parts.keys()],
    place(labels) {
      const w = el.clientWidth;
      const shown = (labels || [])
        .filter((l) => l.visible && (w >= NARROW_STAGE || l.id === main))
        .map((l) => ({ ...l, x: Math.round(l.x), y: Math.round(l.y) }));
      const key = w + '|' + shown.map((l) => `${l.id}:${l.x},${l.y}`).join(';');
      if (key === last) return;
      last = key;
      shown.sort((a, b) => a.y - b.y);
      let prev = -Infinity;
      for (const l of shown) {
        l.ly = Math.max(l.y, prev + LABEL_GAP);
        prev = l.ly;
      }
      const ids = new Set(shown.map((l) => l.id));
      for (const [id, p] of parts) if (!ids.has(id)) hide(p);
      for (const l of shown) {
        const p = parts.get(l.id);
        p.li.hidden = false;
        p.li.style.transform = `translateY(${l.ly - LABEL_HALF_HEIGHT}px)`;
        const end = w - LABEL_EDGE - p.li.offsetWidth - LINE_TO_LABEL;
        const bend = Math.min(l.x + ELBOW_RUN, end);
        p.line.setAttribute('points', `${l.x},${l.y} ${bend},${l.ly} ${end},${l.ly}`);
        p.dot.setAttribute('cx', l.x);
        p.dot.setAttribute('cy', l.y);
        p.line.style.display = p.dot.style.display = '';
      }
    },
  };
}
