import * as T from '../vendor/three.module.min.js';
import * as original from '../anatomy.js';
import * as revised from '../anatomy-study.js';

const $ = (selector) => document.querySelector(selector);
const stage = $('#stage');
const slider = $('#angle');
const status = $('.status');
const capture = new URLSearchParams(location.search).has('capture');
document.documentElement.classList.toggle('capture', capture);

// Camera centres are measured in the shared, unposed source coordinate system.
// In the hand and foot views a medial clipping plane keeps the other limbs out
// of the line of sight during a complete revolution around the selected side.
const views = {
  body:     { at: [0, 1.70, .035], height: 3.76, width: 1.56, tilt: .035 },
  head:     { at: [0, 3.17, .017], height: .68, width: .55, tilt: .018 },
  shoulder: { at: [.17, 2.66, .015], height: .83, width: .84, tilt: .035 },
  hands:    { at: [.542, 1.66, .12], height: .57, width: .37, tilt: .065, cutX: .405 },
  feet:     { at: [.205, .135, .092], height: .57, width: .54, tilt: .24, cutX: .025 },
};
const viewport = { width: 1, height: 1 };
let region = 'body';
let degrees = 0;
let tilt = views.body.tilt;
let renderer;
let panels = [];
let loaded = false;
let playing = false;
let frameId = 0;
let lastTime = 0;

function makePanel() {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 20);
  // A camera-relative studio rig gives both models the same exposure all the
  // way round, including the back and the sides of smaller anatomical forms.
  const lights = new T.Group();
  scene.add(lights, new T.HemisphereLight(0xfffcf6, 0x8e8980, 1.3));
  for (const [color, energy, position] of [
    [0xfff4e5, 2.45, [-3, 4, 4]],
    [0xf4f8ff, .78, [3, 1, 3]],
    [0xffffff, 1.15, [1, 3, -3]],
  ]) {
    const lamp = new T.DirectionalLight(color, energy);
    lamp.position.set(...position);
    lights.add(lamp);
  }
  return { scene, camera, lights };
}

const medialPlane = new T.Plane(new T.Vector3(1, 0, 0));
function render() {
  if (!loaded) return;
  const { width, height } = viewport;
  const leftWidth = Math.floor(width / 2);
  const view = views[region];
  const azimuth = T.MathUtils.degToRad(degrees);
  const target = new T.Vector3(...view.at);
  const direction = new T.Vector3(Math.sin(azimuth) * Math.cos(tilt), Math.sin(tilt), Math.cos(azimuth) * Math.cos(tilt));
  renderer.clippingPlanes = view.cutX === undefined ? [] : [medialPlane];
  if (view.cutX !== undefined) medialPlane.constant = -view.cutX;
  panels.forEach(({ scene, camera, lights }, index) => {
    const panelWidth = index ? width - leftWidth : leftWidth;
    const aspect = panelWidth / height;
    const span = Math.max(view.height, view.width / aspect);
    camera.left = -span * aspect / 2;
    camera.right = -camera.left;
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.position.copy(target).addScaledVector(direction, 5);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    lights.rotation.y = azimuth;
    renderer.setViewport(index ? leftWidth : 0, 0, panelWidth, height);
    renderer.setScissor(index ? leftWidth : 0, 0, panelWidth, height);
    renderer.render(scene, camera);
  });
}

function setAngle(value) {
  if (!Number.isFinite(value)) return;
  degrees = ((value % 360) + 360) % 360;
  const rounded = Math.round(degrees) % 360;
  slider.value = String(rounded);
  $('#bearing').value = String(rounded).padStart(3, '0') + '°';
  render();
}

function setRegion(value) {
  if (!Object.hasOwn(views, value)) return;
  region = value;
  tilt = views[value].tilt;
  for (const button of document.querySelectorAll('[data-region]')) {
    button.setAttribute('aria-pressed', String(button.dataset.region === value));
  }
  render();
}

function tick(time) {
  if (!playing || document.hidden) return;
  if (lastTime) setAngle(degrees + Math.min(150, time - lastTime) * .018);
  lastTime = time;
  frameId = requestAnimationFrame(tick);
}

function setPlaying(value) {
  playing = Boolean(value);
  $('#play').setAttribute('aria-pressed', String(playing));
  $('#play-label').textContent = playing ? 'Pause' : 'Auto-rotate';
  cancelAnimationFrame(frameId);
  lastTime = 0;
  if (playing && !document.hidden) frameId = requestAnimationFrame(tick);
}

function resize() {
  viewport.width = Math.max(2, stage.clientWidth);
  viewport.height = Math.max(1, stage.clientHeight);
  renderer.setSize(viewport.width, viewport.height, false);
  render();
}

async function start() {
  renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.setScissorTest(true);
  stage.append(renderer.domElement);
  panels = [makePanel(), makePanel()];
  await Promise.all([[original, 'body.glb'], [revised, 'body-study.glb']].map(async ([anatomy, file], i) => {
    const asset = await anatomy.bodyLoader().loadAsync(new URL('../assets/' + file, import.meta.url).href);
    const body = await anatomy.createBody(panels[i].scene, asset);
    body.root.updateMatrixWorld(true);
    body.skeleton.update();
  }));
  loaded = true;
  resize();
  new ResizeObserver(resize).observe(stage);
  status.hidden = true;
  stage.classList.add('ready');
  for (const control of [slider, $('#play'), $('#reset')]) control.disabled = false;
  setPlaying(!capture && !matchMedia('(prefers-reduced-motion: reduce)').matches);
}

const ready = start();
window.atlasComparison = { ready, setPlaying, setRegion, setAngle };
ready.catch((error) => {
  status.textContent = 'Showing a still image. Reload in a browser with WebGL to rotate the models.';
  for (const button of document.querySelectorAll('[data-region]')) button.disabled = true;
  console.error('Muscle Atlas comparison', error);
});

for (const button of document.querySelectorAll('[data-region]')) {
  button.addEventListener('click', () => setRegion(button.dataset.region));
}
$('#play').addEventListener('click', () => setPlaying(!playing));
$('#reset').addEventListener('click', () => {
  setPlaying(false);
  tilt = views[region].tilt;
  setAngle(0);
});
slider.addEventListener('input', () => { setPlaying(false); setAngle(Number(slider.value)); });

let drag;
stage.addEventListener('pointerdown', (event) => {
  if (!loaded || drag || event.button !== 0) return;
  setPlaying(false);
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  drag.x = event.clientX;
  drag.y = event.clientY;
  tilt = T.MathUtils.clamp(tilt + dy * .004, -.7, .85);
  setAngle(degrees - dx * .5);
});
stage.addEventListener('lostpointercapture', () => { drag = null; });
stage.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(event.key) || !loaded) return;
  event.preventDefault();
  if (event.key === ' ') { setPlaying(!playing); return; }
  setPlaying(false);
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') setAngle(degrees + (event.key === 'ArrowLeft' ? -5 : 5));
  else { tilt = T.MathUtils.clamp(tilt + (event.key === 'ArrowUp' ? .05 : -.05), -.7, .85); render(); }
});
document.addEventListener('visibilitychange', () => setPlaying(playing));
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
  if (event.matches) setPlaying(false);
});
