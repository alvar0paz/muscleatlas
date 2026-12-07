import * as T from '../vendor/three.module.min.js';
import * as revised from '../anatomy-study.js?study=arms-1';
import { mountRestBody, footRegion, footStudyGeometry, torsoRegion, legRegion } from './rest-body.js?study=arms-1';

const $ = (selector) => document.querySelector(selector);
const stage = $('#stage');
const slider = $('#angle');
const status = $('.status');
const study = document.body.dataset.study;
const chestStudy = study === 'chest-shoulders';
const legStudy = study === 'thighs-calves';
const armStudy = study === 'arms';
const muscleStudy = chestStudy || legStudy || armStudy;
const supportsZoom = armStudy || legStudy;
const halluxStudy = study === 'forefoot';
const ligamentStudy = study === 'sesamoid-ligament';
const regionalFootStudy = halluxStudy || ligamentStudy;
const footStudy = study === 'foot' || regionalFootStudy;
const tiltLimits = footStudy ? [-1.52, 1.41] : [-.7, .85];
const capture = new URLSearchParams(location.search).has('capture');
document.documentElement.classList.toggle('capture', capture);

// Camera centres are measured in the shared, unposed source coordinate system.
// In the hand and foot views a medial clipping plane keeps the other limbs out
// of the line of sight during a complete revolution around the selected side.
const legAtlas = legStudy ? await import('./leg-dissection.js?study=thighs-calves-1') : null;
const armAtlas = armStudy ? await import('./arm-dissection.js?study=arms-1') : null;
const views = {
  ...armAtlas?.armViews,
  ...legAtlas?.legViews,
  body:     { at: [0, 1.70, .035], height: 3.76, width: 1.56, tilt: .035 },
  head:     { at: [0, 3.17, .017], height: .68, width: .55, tilt: .018 },
  face:     { at: [0, 3.156, .065], height: .49, width: .42, tilt: .012 },
  eye:      { at: [.060, 3.193, .17], height: .131, width: .122, tilt: .012 },
  mouth:    { at: [0, 3.071, .193], height: .173, width: .176, tilt: .012 },
  shoulder: { at: [.17, 2.66, .015], height: .83, width: .84, tilt: .035 },
  torso:    { at: [0, 2.58, .018], height: .79, width: 1.10, tilt: .055, angle: 13 },
  pectoral: { at: [.199, 2.596, .141], height: .55, width: .49, tilt: .025, angle: 9, cutX: 0 },
  deltoid:  { at: [.312, 2.70, -.034], height: .43, width: .39, tilt: .075, angle: 69, cutX: 0 },
  posterior:{ at: [.312, 2.70, -.034], height: .43, width: .39, tilt: .08, angle: 146, cutX: 0 },
  hands:    { at: [.542, 1.66, .12], height: .57, width: .37, tilt: .065, cutX: .405 },
  // The source left hand lies at +X. At the wrist the flexors sit forward
  // (+Z) and slightly medial to the extensors. Inspect both surfaces along
  // that axis and frame the index and middle finger pulleys at higher scale.
  palm:     { at: [.539, 1.648, .132], height: .455, width: .265, tilt: .18, angle: 350, cutX: .405 },
  back:     { at: [.539, 1.648, .132], height: .455, width: .265, tilt: -.18, angle: 170, cutX: .405 },
  fingers:  { at: [.574, 1.548, .157], height: .179, width: .155, tilt: .40, angle: 354, cutX: .405 },
  wrist:    { at: [.512, 1.752, .093], height: .208, width: .222, tilt: .06, angle: 350, cutX: .405 },
  feet:     { at: [.205, .135, .092], height: .57, width: .54, tilt: .24, cutX: .025 },
  // The left foot turns outward 20° from +Z. Allow space across its long axis
  // as it turns broadside on a narrow screen. The plantar view starts below it.
  sole:     { at: [.204, .067, .103], height: .50, width: .25, length: .52, tilt: -1.37, angle: 18, cutX: footRegion.medialX },
  foot:     { at: [.200, .139, .097], height: .53, width: .29, length: .54, tilt: .34, angle: 325, cutX: footRegion.medialX },
  arch:     { at: [.203, .132, .096], height: .41, width: .29, length: .54, tilt: .11, angle: 286, cutX: footRegion.medialX },
  heel:     { at: [.141, .164, -.058], height: .39, width: .25, tilt: .05, angle: 207, cutX: footRegion.medialX },
  dorsum:   { at: [.211, .103, .126], height: .46, width: .26, length: .49, tilt: .99, angle: 22, cutX: footRegion.medialX },
  attachments: { at: [.1882, .0244, .19725], height: .049, width: .050, tilt: -1.15, angle: 18, cutX: footRegion.medialX },
  groove:   { at: [.1882, .0244, .19725], height: .067, width: .066, tilt: .25, angle: 345, cutX: footRegion.medialX },
  joint:    { at: [.190, .040, .207], height: .131, width: .126, tilt: -1.31, angle: 18, cutX: footRegion.medialX },
  forefoot: { at: [.233, .050, .210], height: .268, width: .238, tilt: -1.22, angle: 26, cutX: footRegion.medialX },
  'big-toe':{ at: [.194, .035, .220], height: .214, width: .164, tilt: -1.32, angle: 10, cutX: footRegion.medialX },
};
const viewport = { width: 1, height: 1 };
const regionButtons = [...document.querySelectorAll('[data-region]')];
const linkedRegion = location.hash.slice(1);
let region = study && regionButtons.some(button => button.dataset.region === linkedRegion)
  ? linkedRegion : regionButtons[0].dataset.region;
let degrees = views[region].angle ?? (study === 'face' ? 12 : 0);
let tilt = views[region].tilt;
let renderer;
let setTissueDepth;
let panels = [];
let loaded = false;
let playing = false;
let magnification = 1;
let frameId = 0;
let lastTime = 0;

// A single linear-HDR studio environment supplies broad highlights at the roughness
// of each material. The camera sees the page background, while the specimens see
// the light cards. Both panels share the same filtered texture.
function createStudioEnvironment(renderer) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) return null;
  const studio = new T.Scene();
  studio.background = new T.Color().setScalar(.16);
  const plane = new T.PlaneGeometry();
  const materials = [];
  for (const [x, y, z, width, height, radiance] of [
    [-3.2, 2.8, 3.8, 3.4, 3.0, 6.0],
    [3.4, .6, 2.4, 1.4, 3.3, 1.8],
    [1.8, 2.5, -3.8, 2.2, 3.5, 4.2],
  ]) {
    const material = new T.MeshBasicMaterial();
    material.color.setScalar(radiance);
    const card = new T.Mesh(plane, material);
    card.position.set(x, y, z);
    card.scale.set(width, height, 1);
    card.lookAt(0, 0, 0);
    studio.add(card);
    materials.push(material);
  }
  const generator = new T.PMREMGenerator(renderer);
  try {
    return generator.fromScene(studio, .025);
  } finally {
    generator.dispose();
    plane.dispose();
    materials.forEach(material => material.dispose());
  }
}

function makePanel(environment) {
  const scene = new T.Scene();
  scene.environmentRotation.order = 'YXZ';
  scene.environment = environment?.texture ?? null;
  scene.environmentIntensity = .8;
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 20);

  const lights = new T.Group();
  lights.rotation.order = 'YXZ';
  scene.add(lights, new T.HemisphereLight(0xfffcf6, 0x837f7a, environment ? .34 : 1.15));
  const key = new T.DirectionalLight(0xfff7ed, 1.65);
  key.position.set(-3, 2.5, 4);
  const rim = new T.DirectionalLight(0xeef2ff, .65);
  rim.position.set(2, 2, -3);
  lights.add(key, rim);

  // One fixed overhead source supplies the shadows between tissue layers and on the
  // floor. With both models at rest, its depth map is valid for all camera angles.
  const top = new T.DirectionalLight(0xfffaf3, 1.35);
  top.position.set(-.68, 7, .88);
  top.target.position.set(armStudy ? .41 : 0, armStudy ? 2.17 : chestStudy ? 2.58 : legStudy ? 1.0 : 1.5, 0);
  top.castShadow = true;
  const shadow = top.shadow;
  shadow.mapSize.set(1024, 1024);
  Object.assign(shadow.camera, { left: -.95, right: .95, top: 1.1, bottom: -1.1, near: 2, far: 10 });
  shadow.camera.updateProjectionMatrix();
  shadow.normalBias = .002;
  shadow.bias = -.00012;
  shadow.autoUpdate = false;
  shadow.needsUpdate = true;
  scene.add(top, top.target);

  const floor = new T.Mesh(new T.PlaneGeometry(18, 18), new T.ShadowMaterial({ opacity: .18, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.008;
  floor.receiveShadow = true;
  scene.add(floor);
  return { scene, camera, lights, floor, shadow };
}

const medialPlane = new T.Plane(new T.Vector3(1, 0, 0));
const lowerLegPlane = new T.Plane(new T.Vector3(0, -1, 0));
const torsoLower = new T.Plane(new T.Vector3(0, 1, 0), -torsoRegion.lowerY);
const torsoUpper = new T.Plane(new T.Vector3(0, -1, 0), torsoRegion.upperY);
const legRight = new T.Plane(new T.Vector3(-1, 0, 0), legRegion.lateralX);
const legTop = new T.Plane(new T.Vector3(0, -1, 0), legRegion.upperY);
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
  if (footStudy) {
    // From below, higher parts of the leg can project beyond the heel. From
    // the sides keep the shin continuous to the upper edge of both panes.
    lowerLegPlane.constant = T.MathUtils.lerp(.48, footRegion.upperY, T.MathUtils.smoothstep(tilt, -1.27, -.60));
    renderer.clippingPlanes.push(lowerLegPlane);
  }
  if (chestStudy) renderer.clippingPlanes.push(torsoUpper, torsoLower);
  if (legStudy) {
    medialPlane.constant = -legRegion.medialX;
    renderer.clippingPlanes.push(medialPlane, legTop, legRight);
  }
  const turn = azimuth - T.MathUtils.degToRad(20);
  const fitWidth = view.length
    ? Math.hypot(view.width * Math.cos(turn), view.length * Math.sin(turn))
    : view.width;
  panels.forEach(({ scene, camera, lights, floor }, index) => {
    const panelWidth = index ? width - leftWidth : leftWidth;
    const aspect = panelWidth / height;
    const span = Math.max(view.height, fitWidth / aspect) / magnification;
    camera.left = -span * aspect / 2;
    camera.right = -camera.left;
    camera.top = span / 2;
    camera.bottom = -camera.top;
    camera.position.copy(target).addScaledVector(direction, 5);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    lights.rotation.y = azimuth;
    scene.environmentRotation.y = azimuth;
    if (footStudy) {
      // The same studio key and light cards follow both cameras beneath the
      // sole. An overhead-only setup leaves the plantar surface backlit.
      lights.rotation.x = -tilt * .85;
      scene.environmentRotation.x = -tilt * .85;
    }
    // The extremity close-ups clip away the opposite limb and trunk. Hide
    // their still-present floor shadows in those isolated views.
    floor.visible = region === 'body';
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

function setRegion(value, depth) {
  if (!Object.hasOwn(views, value)) return;
  region = value;
  if (muscleStudy) stage.dataset.view = region;
  if (supportsZoom) setZoom(1);
  tilt = views[value].tilt;
  if ((ligamentStudy || muscleStudy) && setTissueDepth) setTissueDepth(depth ?? defaultDepth(value));
  for (const button of regionButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.region === value));
  }
  // Surface presets have a defined viewing direction; bring both panels back
  // to it on selection. Other region presets preserve the current bearing.
  if (views[value].angle !== undefined) {
    setAngle(views[value].angle);
  } else {
    render();
  }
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
  const width = Math.max(2, stage.clientWidth);
  const height = Math.max(1, stage.clientHeight);
  if (viewport.width === width && viewport.height === height) return;
  viewport.width = width;
  viewport.height = height;
  renderer.setSize(viewport.width, viewport.height, false);
  render();
}

// These rest-pose assets contain exactly the same regional cut. Filter both
// scenes together so each camera always sees the same dissection depth.
function defaultDepth(view) {
  if (armStudy) return view === 'arm' ? 'all' : 'focus';
  if (legStudy) return view === 'leg' ? 'all' : 'focus';
  if (chestStudy) return view === 'torso' ? 'all' : 'focus';
  if (ligamentStudy && view === 'attachments') return 'pair';
  if (ligamentStudy && view === 'groove') return 'tendon';
  if (ligamentStudy && view === 'sole') return 'all';
  return 'bone';
}

function setLayerParam(url) {
  const depth = $('#tissue-depth').value;
  if (depth === defaultDepth(region)) url.searchParams.delete('layers');
  else url.searchParams.set('layers', depth);
}

// In each close-up the user can remove overlying structures and orbit the
// selected side's complete muscle surface, including its deep face.
function initMuscleLayers() {
  const layers = $('#tissue-depth');
  function updateLayers() {
    for (const panel of panels) {
      for (const mesh of panel.scene.children) {
        if (!mesh.isMesh || mesh === panel.floor) continue;
        const focus = armStudy ? armAtlas.armFocusVisible(region, mesh.userData.armLayer) :
          legStudy ? legAtlas.legFocusVisible(region, mesh.name) :
          (mesh.name === 'chest' && (region === 'torso' || region === 'pectoral')) ||
          (mesh.name === 'shoulders' && region !== 'pectoral');
        mesh.visible = layers.value === 'all' || focus;
      }
      panel.shadow.needsUpdate = true;
    }
    render();
  }
  setTissueDepth = depth => {
    layers.value = depth === 'all' || depth === 'focus' ? depth : defaultDepth(region);
    updateLayers();
  };
  setTissueDepth(new URLSearchParams(location.search).get('layers'));
  layers.disabled = false;
  layers.addEventListener('change', () => {
    const url = new URL(location.href);
    setLayerParam(url);
    history.replaceState(null, '', url);
    updateLayers();
  });
}

function initHalluxLayers() {
  const layers = $('#tissue-depth');
  const highlight = $('.forefoot-layers input');
  const marked = panels[1].scene.getObjectByName(ligamentStudy ? 'intersesamoid-ligament' : 'hallux-sesamoids');
  const tissueColor = marked.material.color.clone();
  const pair = new Set(['hallux-sesamoids', 'intersesamoid-ligament']);
  const bones = new Set(['skeleton', 'hallux-metatarsals', 'hallux-phalanges', 'hallux-sesamoids']);
  if (ligamentStudy) bones.add('intersesamoid-ligament');
  const superficial = new Set(['plantar-aponeurosis', 'ankle-retinaculum']);
  function updateLayers() {
    for (const panel of panels) {
      for (const mesh of panel.scene.children) {
        if (!mesh.isMesh || mesh === panel.floor) continue;
        if (mesh.name === 'hallux-long-flexor') {
          mesh.visible = layers.value === 'tendon';
          continue;
        }
        mesh.visible = layers.value === 'all' ||
          (layers.value === 'deep' && !superficial.has(mesh.name)) ||
          (layers.value === 'bone' && bones.has(mesh.name)) ||
          ((layers.value === 'pair' || layers.value === 'tendon') && pair.has(mesh.name));
      }
      panel.shadow.needsUpdate = true;
    }
    render();
  }
  function updateHighlight() {
    marked.material.color.copy(tissueColor);
    if (highlight.checked) marked.material.color.setHex(0xd39436);
    render();
  }
  const linkedDepth = new URLSearchParams(location.search).get('layers');
  const choices = Array.from(layers.options, option => option.value);
  layers.value = choices.includes(linkedDepth) ? linkedDepth : defaultDepth(region);
  setTissueDepth = depth => {
    if (choices.includes(depth) && layers.value !== depth) {
      layers.value = depth;
      updateLayers();
    }
  };
  layers.disabled = highlight.disabled = false;
  layers.addEventListener('change', () => {
    const url = new URL(location.href);
    setLayerParam(url);
    history.replaceState(null, '', url);
    updateLayers();
  });
  highlight.addEventListener('change', updateHighlight);
  updateLayers();
  updateHighlight();
}

async function start() {
  renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  const environment = createStudioEnvironment(renderer);
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.shadowMap.enabled = true;
  renderer.setScissorTest(true);
  stage.append(renderer.domElement);
  panels = [makePanel(environment), makePanel(environment)];
  let pair;
  if (armStudy) {
    pair = [[revised, 'arm-study-v18.glb'], [revised, 'arm-study-v19.glb']];
  } else if (legStudy) {
    // Only the v18 nodes carry the new muscle material marker. The v17
    // nodes retain their original shader, coordinate fields and tissue masks.
    pair = [[revised, 'leg-study-v17.glb'], [revised, 'leg-study-v18.glb']];
  } else if (chestStudy) {
    // Upper-torso surfaces kept the v10 material through v16. The later hand
    // and foot shader branches are inactive throughout this regional cut.
    const reference = await import('./face/previous-materials.js');
    pair = [[reference, 'chest-study-v16.glb'], [revised, 'chest-study-v17.glb']];
  } else if (ligamentStudy) {
    pair = [[revised, 'foot-study-v15.glb'], [revised, 'foot-study.glb?study=ligament-1']];
  } else if (halluxStudy) {
    pair = [[revised, 'foot-study-v14.glb'], [revised, 'foot-study-v15.glb']];
  } else {
    const reference = study
      ? [await import('./face/previous-materials.js'), 'body-study-v10.glb']
      : [await import('../anatomy.js?study=arms-1'), 'body-original.glb'];
    pair = [reference, [revised, 'body-study.glb?study=arms-1']];
  }
  await Promise.all(pair.map(async ([anatomy, file], i) => {
    const asset = await revised.bodyLoader().loadAsync(new URL('../assets/' + file, import.meta.url).href);
    const extract = footStudy && !regionalFootStudy ? footStudyGeometry : undefined;
    mountRestBody(panels[i].scene, asset, anatomy, extract);
  }));
  if (ligamentStudy) {
    const { mountHalluxFlexor } = await import('./hallux-flexor.js?study=ligament-1');
    for (const panel of panels) mountHalluxFlexor(panel.scene);
  }
  if (regionalFootStudy) initHalluxLayers();
  if (legStudy) for (const panel of panels) legAtlas.prepareLegDissection(panel.scene);
  if (muscleStudy) initMuscleLayers();
  const layerControl = $('#show-fascia');
  if (layerControl) {
    const updated = panels[1];
    const fascia = updated.scene.getObjectByName('plantar-aponeurosis');
    if (fascia) {
      layerControl.disabled = false;
      fascia.visible = layerControl.checked;
      layerControl.addEventListener('change', () => {
        fascia.visible = layerControl.checked;
        updated.shadow.needsUpdate = true;
        render();
      });
    }
  }
  setRegion(region, $('#tissue-depth')?.value);
  setAngle(degrees);
  loaded = true;
  resize();
  new ResizeObserver(resize).observe(stage);
  status.hidden = true;
  stage.classList.add('ready');
  for (const control of [slider, $('#play'), $('#reset')]) control.disabled = false;
  if (supportsZoom) setZoom(1);
  setPlaying(!study && !capture && !matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function setZoom(value) {
  if (!supportsZoom) return;
  magnification = T.MathUtils.clamp(value, 1, 2.5);
  $('#zoom-in').disabled = !loaded || magnification >= 2.5;
  $('#zoom-out').disabled = !loaded || magnification <= 1;
}

if (supportsZoom) {
  for (const [id, step] of [['#zoom-in', .5], ['#zoom-out', -.5]]) {
    $(id).addEventListener('click', () => { setZoom(magnification + step); render(); });
  }
}

const ready = start();
window.atlasComparison = { ready, setPlaying, setRegion, setAngle };
ready.catch((error) => {
  status.textContent = 'Showing a still image. Reload in a browser with WebGL to rotate the models.';
  for (const button of regionButtons) button.disabled = true;
  console.error('Muscle Atlas comparison', error);
});

for (const button of regionButtons) {
  button.addEventListener('click', () => {
    setRegion(button.dataset.region);
    if (study) {
      const url = new URL(location.href);
      url.hash = region;
      if (ligamentStudy || muscleStudy) setLayerParam(url);
      history.replaceState(null, '', url);
    }
  });
}
if (study) window.addEventListener('hashchange', () => {
  const preset = location.hash.slice(1) || regionButtons[0].dataset.region;
  if (regionButtons.some(button => button.dataset.region === preset)) {
    setPlaying(false);
    setRegion(preset, new URLSearchParams(location.search).get('layers') ?? undefined);
  }
});
$('#play').addEventListener('click', () => setPlaying(!playing));
$('#reset').addEventListener('click', () => {
  setPlaying(false);
  tilt = views[region].tilt;
  if (supportsZoom) setZoom(1);
  setAngle(views[region].angle ?? 0);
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
  tilt = T.MathUtils.clamp(tilt + dy * .004, ...tiltLimits);
  setAngle(degrees - dx * .5);
});
stage.addEventListener('lostpointercapture', () => { drag = null; });
stage.addEventListener('keydown', (event) => {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(event.key) || !loaded) return;
  event.preventDefault();
  if (event.key === ' ') { setPlaying(!playing); return; }
  setPlaying(false);
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') setAngle(degrees + (event.key === 'ArrowLeft' ? -5 : 5));
  else { tilt = T.MathUtils.clamp(tilt + (event.key === 'ArrowUp' ? .05 : -.05), ...tiltLimits); render(); }
});
document.addEventListener('visibilitychange', () => setPlaying(playing));
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
  if (event.matches) setPlaying(false);
});
