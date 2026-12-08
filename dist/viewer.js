// The 3D stage: renderer, lights and set, the anatomical body (anatomy.js), camera framing, joint
// guides, leader-line anchors, orbit input, the playback clock and the public API. What a motion
// is (its stance and timing) comes from motion.js; how each motion is framed is decided here. It
// knows nothing about the page around it: pages talk to it through the object createViewer
// returns and the onPick / onView / onFrame callbacks.
import * as THREE from './vendor/three.module.min.js';
import { createBody } from './anatomy.js?v=atlas-refactor-1';
import { MOTIONS, cycle, jointAngle, phaseStart, pose, repSeconds } from './motion.js?v=atlas-refactor-1';

// Camera yaw around the body, in radians: 0 looks at its front, PI at its back. The resting front
// view is turned a little to the side: the plates start there and their posters show it.
const YAW_FRONT = 0;
const YAW_FRONT_RESTING = 0.08;
const YAW_BACK = Math.PI;
/** setCamera() views, the `camera` values in data.js, by yaw; 'angle' is the three-quarter view. */
export const CAMERA_YAWS = { side: Math.PI / 2, front: YAW_FRONT, angle: 0.78 };

const CAMERA_FOV = 32;
const MAX_PIXEL_RATIO = 2;
// Camera height above the framing centre, per unit of distance, plus the user's elevation.
const LIFT = { standing: 0.19, demo: 0.12 };
const ELEVATION = { min: -0.45, max: 0.7 };
const ZOOM = { min: 0.7, max: 1.4 };
const INPUT = {
  tapSlop: 5, // px a press may travel and still be a tap
  yawPerPx: 0.009,
  tiltPerPx: 0.003,
  zoomPerWheel: 0.002, // per unit of deltaY of a Ctrl+wheel (a trackpad pinch)
};
// Easing rates, per second, toward the desired yaw and the panel shift; the shift snaps once
// within SHIFT_SNAP_PX.
const EASE = { yaw: 8, shift: 9 };
const SHIFT_SNAP_PX = 0.3;
const MAX_FRAME_SECONDS = 0.05;
const LABEL_CHECK_EVERY = 6; // frames between the raycasts that hide muscles facing away
const SEEK_END = 0.99999; // seek(1) stays in the current repetition
const FOOT_GUIDE = 0.24; // the ankle guide's toe point, ahead of the ankle

/** Playback speeds, in the order the speed control steps through them. */
export const SPEEDS = [1, 0.5, 0.25];

/** The speed after `speed` in SPEEDS, wrapping around; any other value gives the first. */
export function nextSpeed(speed) {
  return SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
}

// ---------------------------------------------------------------- framing

// Where the camera looks (height y) and how far away it stands (dist) at zoom 1, per shot: one per
// motion.js stance, plus close-ups and a wide floor shot. Shots without fitWidth (standing, seated
// and the close-ups) back away on stages narrower than NARROW_ASPECT; fitWidth shots (floor, wide)
// back away to keep their width in view, but come no closer than MIN_FIT_DIST.
const SHOTS = {
  standing: { y: 1.82, dist: 7.7 }, // also the idle figure
  seated: { y: 1.18, dist: 6.4 },
  floor: { y: 0.65, dist: 6.8, fitWidth: true },
  feet: { y: 0.65, dist: 3.6 },
  hand: { y: 2.25, dist: 4.5 },
  wide: { y: 0.65, dist: 8.6, fitWidth: true },
};
const NARROW_ASPECT = 0.7;
const MIN_FIT_DIST = 4.2;
// Motions shot closer or wider than their stance: close-ups of the feet and the hands, and floor
// motions that reach further out. Every other motion is shot by its stance (motion.js); a motion
// motion.js does not know is shot as a floor motion.
const SHOT_OF = {
  calf: 'feet',
  toeraise: 'feet',
  wrist: 'hand',
  birddog: 'wide',
  pulldown: 'wide',
};

const own = (table, key) =>
  Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;

/**
 * The camera framing of a motion, or of the idle figure (motion null), on a stage of `aspect`
 * (width / height). The camera looks at (0, y, 0) from `dist` away, raised by
 * (lift + elevation) * dist.
 * @param {string | null} motion
 * @param {number} aspect
 * @param {number} zoom
 * @returns {{y: number, dist: number, lift: number, seated: boolean, detail: boolean}} `seated`:
 *   on the chair; `detail`: a close-up.
 */
export function framing(motion, aspect, zoom) {
  const kind =
    motion === null ? 'standing' : own(SHOT_OF, motion) || own(MOTIONS, motion)?.stance || 'floor';
  const shot = SHOTS[kind];
  const dist =
    (shot.fitWidth
      ? Math.max(MIN_FIT_DIST, shot.dist / aspect)
      : shot.dist * Math.max(1, NARROW_ASPECT / aspect)) * zoom;
  return {
    y: shot.y,
    dist,
    lift: motion === null ? LIFT.standing : LIFT.demo,
    seated: kind === 'seated',
    detail: kind === 'feet' || kind === 'hand',
  };
}

// ---------------------------------------------------------------- scene parts

// Lights, the shadow-catching floor, the chair for seated motions and the rings the idle figure
// stands on. Keep the order things are made and added in: three breaks ties in render order by
// material and object ids, which follow it, and sums the lights in scene order.
function createScenery(scene) {
  scene.add(new THREE.HemisphereLight(0xfffcf1, 0x858071, 1.35));
  const key = new THREE.DirectionalLight(0xfff5e7, 2.35);
  key.position.set(-3, 6, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -4;
  key.shadow.camera.right = 4;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -4;
  key.shadow.normalBias = 0.025;
  key.shadow.bias = -0.0005;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.95);
  fill.position.set(4, 3, -2);
  scene.add(fill);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.ShadowMaterial({ opacity: 0.075 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.015;
  floor.receiveShadow = true;
  scene.add(floor);

  // A lightweight chair makes the seated support and floor contacts explicit.
  const chair = new THREE.Group();
  const chairMaterial = new THREE.MeshStandardMaterial({ color: 0x7a8067, roughness: 0.85 });
  const chairPart = (w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), chairMaterial);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    chair.add(m);
  };
  chairPart(0.94, 0.1, 0.76, 0, 0.82, -0.16); // seat
  // Legs, then back posts.
  for (const x of [-0.4, 0.4]) {
    for (const z of [-0.46, 0.14]) chairPart(0.065, 0.77, 0.065, x, 0.385, z);
  }
  for (const x of [-0.4, 0.4]) chairPart(0.065, 0.9, 0.065, x, 1.24, -0.46);
  chairPart(0.82, 0.28, 0.065, 0, 1.55, -0.46); // backrest
  chair.visible = false;
  scene.add(chair);

  const ring = (inner, outer, color, opacity, y) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, 96),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    scene.add(m);
    return m;
  };
  const rings = [
    ring(0.75, 0.757, 0xa9b099, 0.35, 0.017),
    ring(1.1, 1.104, 0xb3baa4, 0.22, 0.018),
  ];

  return {
    // The chair stands only under seated motions, the rings only around the idle figure.
    show(seated, idle) {
      chair.visible = seated;
      for (const m of rings) m.visible = idle;
    },
  };
}

// The three points of the demonstrated joint, on the side whose shoulder is further toward +x.
function jointPoints(p, joint) {
  const a = p[p[1].shoulder.x >= p[-1].shoulder.x ? 1 : -1];
  if (joint === 'elbow') return [a.shoulder, a.elbow, a.wrist];
  if (joint === 'wrist') return [a.elbow, a.wrist, a.hand];
  if (joint === 'hip') return [a.hip.clone().add(p.shoulder.clone().sub(p.hip)), a.hip, a.knee];
  if (joint === 'ankle') {
    const tilt = p.footTilt || 0;
    const toe = new THREE.Vector3(0, -FOOT_GUIDE * Math.sin(tilt), FOOT_GUIDE * Math.cos(tilt));
    return [a.knee, a.ankle, a.ankle.clone().add(toe)];
  }
  return [a.hip, a.knee, a.ankle];
}

// Joint guides: a dashed line through the joint's three points, the spine line and three dots.
function createGuides(scene) {
  const group = new THREE.Group();
  const dots = [];
  scene.add(group);
  group.visible = false;
  const dashed = (color, dashSize, gapSize, opacity) => {
    const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineDashedMaterial({
        color,
        dashSize,
        gapSize,
        depthTest: false,
        transparent: true,
        opacity,
      }),
    );
    line.renderOrder = 8;
    group.add(line);
    return line;
  };
  const jointLine = dashed(0x385d3b, 0.05, 0.035, 0.75);
  const spineLine = dashed(0xc47b3f, 0.06, 0.04, 0.65);
  for (let i = 0; i < 3; i++) {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.021, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x365d36, depthTest: false }),
    );
    dot.renderOrder = 9;
    group.add(dot);
    dots.push(dot);
  }
  return {
    // Shows the guides on pose p, or hides them; returns the joint readout while shown.
    update(p, joint, show) {
      group.visible = show;
      if (!group.visible) return null;
      const points = jointPoints(p, joint);
      jointLine.geometry.setFromPoints(points);
      jointLine.computeLineDistances();
      spineLine.geometry.setFromPoints([p.head, p.neck || p.shoulder, p.hip]);
      spineLine.computeLineDistances();
      dots.forEach((d, i) => d.position.copy(points[i]));
      const name = joint[0].toUpperCase() + joint.slice(1);
      return `${name} ${jointAngle(...points)}° · illustrated pose`;
    },
    hide() {
      group.visible = false;
    },
  };
}

// Leader-line anchors: each tracked muscle's left and right centres in the standing pose
// (body.muscleCentres), projected to the stage every frame; the side further right on screen is
// used, and a raycast every few frames hides muscles facing away.
function createLabels(el, camera) {
  let tracked = [];
  let seen = new Map();
  let tick = 0;
  const raycaster = new THREE.Raycaster();
  const projected = new THREE.Vector3();
  const toAnchor = new THREE.Vector3();
  return {
    track(ids) {
      tracked = [...ids];
      seen = new Map();
      tick = 0;
    },
    // [{id, x, y, visible}] in stage pixels, or null when nothing is tracked.
    positions(body) {
      if (!tracked.length) return null;
      const w = el.clientWidth;
      const h = el.clientHeight;
      const check = tick++ % LABEL_CHECK_EVERY === 0;
      return tracked.map((id) => {
        let best = null;
        for (const a of body.muscleCentres(id)) {
          projected.copy(a).project(camera);
          const x = ((projected.x + 1) / 2) * w;
          const y = ((1 - projected.y) / 2) * h;
          if (!best || x > best.x) best = { id, x, y, point: a };
        }
        if (!best) return { id, visible: false };
        if (check) {
          toAnchor.copy(best.point).sub(camera.position).normalize();
          raycaster.set(camera.position, toAnchor);
          seen.set(id, body.pick(raycaster) === id);
        }
        return { id, x: best.x, y: best.y, visible: !!seen.get(id) };
      });
    },
  };
}

// Drag to turn and tilt, tap to pick, hover for the cursor, Ctrl+wheel (a trackpad pinch) to
// zoom. Every listener goes when `signal` aborts.
function bindOrbitInput(el, { onDrag, onTap, onHover, onZoom }, signal) {
  let down = null;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  el.addEventListener(
    'pointerdown',
    (e) => {
      down = { x: e.clientX, y: e.clientY };
      lastX = e.clientX;
      lastY = e.clientY;
      dragging = false;
      el.setPointerCapture(e.pointerId);
    },
    { signal },
  );
  el.addEventListener(
    'pointermove',
    (e) => {
      if (down) {
        if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > INPUT.tapSlop) dragging = true;
        if (dragging) onDrag(e.clientX - lastX, e.clientY - lastY);
        lastX = e.clientX;
        lastY = e.clientY;
      } else onHover(e.clientX, e.clientY);
    },
    { signal },
  );
  el.addEventListener(
    'pointerup',
    (e) => {
      if (down && !dragging) onTap(e.clientX, e.clientY);
      down = null;
      dragging = false;
      el.style.cursor = 'grab';
    },
    { signal },
  );
  el.addEventListener(
    'pointercancel',
    () => {
      down = null;
      dragging = false;
    },
    { signal },
  );
  el.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        onZoom(e.deltaY);
      }
    },
    { passive: false, signal },
  );
  return {
    get pressed() {
      return down !== null;
    },
  };
}

// ---------------------------------------------------------------- viewer

/**
 * Mounts the stage in `el` and starts loading the body.
 * @param {HTMLElement} el
 * @param {object} [callbacks]
 * @param {(id: string) => void} [callbacks.onPick] A muscle was tapped (not during a demo).
 * @param {(viewer: object) => void} [callbacks.onView] The view was turned, tilted or reset.
 * @param {(frame: object) => void} [callbacks.onFrame] Each frame, before rendering:
 *   {progress, state (cycle() in a demo, else null), jointText (the guides' readout, or null),
 *   seated, detail (see framing()), labels (the tracked muscles' stage positions, or null in a
 *   demo or when none are tracked)}.
 * @returns {object} The viewer. `ready` resolves to it once the body has loaded and the loop
 *   runs (or once loading ends, if destroy() came first).
 */
export function createViewer(el, { onPick, onView, onFrame } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  el.append(renderer.domElement);
  const scenery = createScenery(scene);
  const guides = createGuides(scene);
  const labels = createLabels(el, camera);

  let body = null;
  let input = null;
  let destroyed = false;
  let raf = 0;
  let last = performance.now();
  // What is shown: the highlight ([id, supporting], kept for a body still loading), the demo
  // (motion null: the idle figure) and the clock, in repetitions.
  let highlighted = null;
  let motion = null;
  let joint = 'elbow';
  let playing = true;
  let speed = 1;
  let progress = 0;
  let showGuides = true;
  // The camera: yaw eases toward desiredYaw; shift (px) toward targetShift.
  let yaw = YAW_FRONT_RESTING;
  let desiredYaw = YAW_FRONT_RESTING;
  let elevation = 0;
  let zoom = 1;
  let shift = 0;
  let targetShift = 0;
  let hover = null;
  const target = new THREE.Vector3();
  const cam = new THREE.Vector3();
  const listeners = new AbortController();
  const demo = () => motion !== null;
  const clampElevation = (e) => Math.max(ELEVATION.min, Math.min(ELEVATION.max, e));
  const turned = () => onView?.(viewer);

  // With a panel open beside the stage, the view slides sideways so the panel does not cover
  // the body.
  const applyShift = () => {
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (shift) camera.setViewOffset(w, h, shift, 0, w, h);
    else camera.clearViewOffset();
  };
  const resize = () => {
    const w = el.clientWidth;
    const h = el.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyShift();
  };
  const observer = new ResizeObserver(resize);

  // Hover picking runs at most once per frame, against the body's low-poly picking proxies.
  const aim = (x, y) => {
    const r = el.getBoundingClientRect();
    pointer.set(((x - r.left) / r.width) * 2 - 1, (-(y - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    return body.pick(raycaster);
  };
  function pickHover() {
    if (!hover || demo() || input.pressed) return;
    const id = aim(hover.x, hover.y);
    hover = null;
    el.style.cursor = id ? 'pointer' : 'grab';
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME_SECONDS);
    last = now;
    draw(dt);
  }
  // One frame. The order matters: the pose, set and guides, then the camera, then onFrame (whose
  // labels need this frame's camera position), the panel shift, hover picking and the render.
  function draw(dt) {
    if (demo() && playing) progress += (dt * speed) / repSeconds(motion);
    yaw += (desiredYaw - yaw) * Math.min(1, dt * EASE.yaw);
    const shot = framing(motion, camera.aspect, zoom);
    const p = pose(demo() ? motion : 'stand', progress);
    body.update(p);
    scenery.show(shot.seated, !demo());
    const jointText = guides.update(p, joint, demo() && showGuides);
    target.set(0, shot.y, 0);
    cam.set(
      Math.sin(yaw) * shot.dist,
      shot.y + (shot.lift + elevation) * shot.dist,
      Math.cos(yaw) * shot.dist,
    );
    camera.position.copy(cam);
    camera.lookAt(target);
    // Labels are worked out only for an onFrame to report them to.
    if (onFrame) {
      onFrame({
        progress,
        state: demo() ? cycle(progress, motion) : null,
        jointText,
        seated: shot.seated,
        detail: shot.detail,
        labels: demo() ? null : labels.positions(body),
      });
    }
    if (targetShift !== shift) {
      shift += (targetShift - shift) * Math.min(1, dt * EASE.shift);
      if (Math.abs(targetShift - shift) < SHIFT_SNAP_PX) shift = targetShift;
      applyShift();
    }
    pickHover();
    renderer.render(scene, camera);
  }

  async function load() {
    const loaded = await createBody(scene);
    if (destroyed) {
      scene.remove(loaded.root);
      loaded.root.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
      return viewer;
    }
    body = loaded;
    body.update(pose());
    if (highlighted) body.highlight(...highlighted);
    observer.observe(el);
    resize();
    input = bindOrbitInput(
      el,
      {
        onDrag(dx, dy) {
          desiredYaw -= dx * INPUT.yawPerPx;
          elevation = clampElevation(elevation + dy * INPUT.tiltPerPx);
          turned();
        },
        onTap(x, y) {
          if (demo()) return;
          const id = aim(x, y);
          if (id) onPick?.(id);
        },
        onHover(x, y) {
          if (!demo()) hover = { x, y };
        },
        onZoom(deltaY) {
          zoom = Math.max(ZOOM.min, Math.min(ZOOM.max, zoom + deltaY * INPUT.zoomPerWheel));
        },
      },
      listeners.signal,
    );
    // Start at the view chosen before loading (a back-facing plate starts from the back),
    // matching its poster.
    yaw = desiredYaw;
    raf = requestAnimationFrame(frame);
    return viewer;
  }

  const viewer = {
    // Loading starts here, as the viewer is made.
    ready: load(),
    get loaded() {
      return body !== null;
    },
    get facingBack() {
      return Math.cos(desiredYaw) < 0;
    },
    get demo() {
      return demo();
    },
    get playing() {
      return playing;
    },
    set playing(value) {
      playing = value;
    },
    get speed() {
      return speed;
    },
    set speed(value) {
      speed = value;
    },
    // The demo clock, in repetitions.
    get progress() {
      return progress;
    },
    set progress(value) {
      progress = value;
    },
    get guides() {
      return showGuides;
    },
    set guides(value) {
      showGuides = value;
    },
    highlight(id, supporting = []) {
      highlighted = [id, supporting];
      body?.highlight(id, supporting);
    },
    // Muscles whose stage positions onFrame reports as `labels` while the body stands.
    track(ids) {
      labels.track(ids);
    },
    // Turn to a yaw in radians (0 front, PI back), or by a step; tilt adds to the elevation.
    turnTo(to) {
      desiredYaw = to;
      turned();
    },
    turnBy(step) {
      desiredYaw += step;
      turned();
    },
    tilt(step) {
      elevation = clampElevation(elevation + step);
      turned();
    },
    face(back) {
      desiredYaw = back ? YAW_BACK : YAW_FRONT_RESTING;
      elevation = 0;
      zoom = 1;
      turned();
    },
    reset() {
      desiredYaw = YAW_FRONT;
      elevation = 0;
      zoom = 1;
      turned();
    },
    setCamera(view) {
      desiredYaw = CAMERA_YAWS[view];
      elevation = 0;
      turned();
    },
    setShift(px) {
      targetShift = px;
    },
    // Render the current view at once, with the camera already at its target, and return the
    // image.
    snapshot(type = 'image/webp', quality = 0.86) {
      yaw = desiredYaw;
      draw(0);
      return renderer.domElement.toDataURL(type, quality);
    },
    // Start the demonstration of a motion, or pass null to return to the standing body.
    setMotion(next, { joint: nextJoint = 'elbow', camera: view, back = false } = {}) {
      motion = next;
      joint = nextJoint;
      progress = 0;
      elevation = 0;
      zoom = 1;
      if (next === null) {
        playing = true;
        guides.hide();
        desiredYaw = back ? YAW_BACK : YAW_FRONT_RESTING;
        turned();
      } else if (view) viewer.setCamera(view);
    },
    // Jump to Setup (0), Move (1), Hold (2) or Return (3) of the current repetition.
    seekPhase(i) {
      progress = Math.floor(progress) + phaseStart(motion, i);
    },
    seek(fraction) {
      progress = Math.floor(progress) + Math.min(SEEK_END, fraction);
    },
    // Stops the loop, input and rendering. A load still running settles without starting them.
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf);
      listeners.abort();
      observer.disconnect();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
  return viewer;
}
