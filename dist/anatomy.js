// Écorché / BodyParts3D / Z-Anatomy, CC BY-SA 4.0. See assets/ATTRIBUTION.md.
// assets/body.glb is baked from assets/ecorche.glb by tools/build-body.mjs: simplified meshes,
// skinning weights and exercise groups, with runtime tissue shading. It is also CC BY-SA 4.0.
//
// The body rig, in two sections:
//
// 1. Bake contract: the rest (bind) skeleton, the bones and their order, the rules that file each
//    source structure under an exercise group and a rig part, the skin weights, the group ids and
//    the COLOR_0 encoding. tools/build-body.mjs bakes them into assets/body.glb and the runtime
//    reads that file back, so the two must agree. `npm run check:body` tells whether the committed
//    body.glb is stale; if it is, re-bake (`npm run build:body`) and re-render the posters
//    (`npm run build:images`). check:body covers bone names and order, muscleGroup, bodyPart,
//    skinWeights, GROUP, the wrist and ankle heights and tools/build-body.mjs itself, but not the
//    other rest positions (see REST). This section knows nothing about rendering.
// 2. Runtime: loads body.glb, binds it to a skeleton built from rigBones(), stretches each bone to
//    fit the animation skeleton of the current pose (motion.js), and shades, picks and highlights
//    the tissue. Changes there need no re-bake, and it must not re-derive any bake rule.
import { fascicleMaterial } from './fascicle-material.js?v=arms-1';
import * as T from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { CHEST, lengths } from './motion.js?v=atlas-refactor-1';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const Z = V(0, 0, 1);

// -------------------------------------------------------------------------------------------------
// 1. Bake contract. Check every change below, down to the Runtime section, with check:body.
// -------------------------------------------------------------------------------------------------

// The rest (bind) skeleton the baked meshes are skinned to, in runtime units: soles on y = 0,
// about 3.4 tall, facing +z, arms hanging a little away from the body. Limb joints are given for
// the left side (s = 1, at +x); the right side (s = -1) mirrors x. This is not the animation
// skeleton (motion.js `lengths` and joint offsets): the two differ on purpose, and the runtime
// stretches each bone to fit the pose. Never derive one from the other.
// Only the wrist and ankle heights reach body.glb (the bake cuts the hand and foot shells there).
// The other positions set the runtime bind pose only: changing them changes the rendered body and
// the posters (`npm run build:images`) without making check:body fail.
export const REST = {
  hipLine: [0, 1.78, 0], // the trunk bones (pelvis, spine, chest) run from the hip line...
  shoulderLine: [0, 2.8, 0], // ...to the shoulder line, where the head bone starts
  crown: [0, 3.17, 0],
  hip: [0.205, 1.78, 0],
  knee: [0.16, 0.91, 0],
  ankle: [0.14, 0.14, 0],
  shoulder: [0.32, 2.8, 0],
  elbow: [0.44, 2.23, 0],
  wrist: [0.5, 1.78, 0.05],
  knuckles: [0.53, 1.59, 0.062], // end of the hand bone
};

/**
 * The rig's bones as rest segments from `a` to `b`, in the order baked into body.glb: JOINTS_0
 * stores positions in this list, not names. Append new bones at the end; removing or reordering
 * one needs a re-bake. 'spine' has the same segment as 'pelvis' and follows it at runtime; it
 * keeps index 1 only because skinIndex is baked.
 * @returns {{name: string, a: T.Vector3, b: T.Vector3, length: number}[]}
 */
export function rigBones() {
  const at = ([x, y, z], s = 1) => V(s * x, y, z);
  const list = [
    ['pelvis', at(REST.hipLine), at(REST.shoulderLine)],
    ['spine', at(REST.hipLine), at(REST.shoulderLine)],
    ['chest', at(REST.hipLine), at(REST.shoulderLine)],
    ['head', at(REST.shoulderLine), at(REST.crown)],
  ];
  for (const s of [-1, 1]) {
    const hip = at(REST.hip, s);
    const knee = at(REST.knee, s);
    const ankle = at(REST.ankle, s);
    const shoulder = at(REST.shoulder, s);
    const elbow = at(REST.elbow, s);
    const wrist = at(REST.wrist, s);
    list.push(
      ['arm' + s, elbow, shoulder],
      ['fore' + s, wrist, elbow],
      ['hand' + s, wrist, at(REST.knuckles, s)],
      ['thigh' + s, knee, hip],
      ['shin' + s, ankle, knee],
      // update() sets the foot from angles, not from a segment, so its rest segment just points up.
      ['foot' + s, ankle, ankle.clone().add(V(0, 1, 0))],
    );
  }
  return list.map(([name, a, b]) => ({ name, a, b, length: a.distanceTo(b) }));
}

// Heights below are rest-pose y in runtime units; the joints they sit near are the ones in REST.

// Centre below y 2.1 and within x .38 of the midline: inside the hanging arms (elbows at x .44).
const inThighZone = (center) => center.y < 2.1 && Math.abs(center.x) < 0.38;

// Exercise groups by structure name, tried in order; the first matching rule wins.
const GROUP_RULES = [
  ['chest', /pectoralis/],
  ['shoulders', /deltoid/],
  ['biceps', /biceps brachii|brachialis|coracobrachialis/],
  ['triceps', /triceps|anconeus/],
  ['upperback', /trapezius|rhomboid|levator scapula/],
  ['lats', /latissimus/],
  ['abs', /rectus abdominis/],
  // Unanchored, so it also takes the oblique heads of adductor hallucis and adductor pollicis in
  // the feet and hands. Those lie inside the clay shells and are clipped out of body.glb.
  ['obliques', /oblique|transversus abdominis|serratus anterior/],
  [
    'lowerback',
    /iliocostalis|longissimus|spinalis|multifidus|quadratus lumborum|thoracolumbar|rotatores/,
  ],
  ['glutes', /gluteus|piriformis|tensor fascia/],
  ['quads', /vastus|rectus femoris/],
  ['hamstrings', /biceps femoris|semitendinosus|semimembranosus/],
  // bodyPart's thigh zone. The transverse heads of adductor hallucis (feet) still pass; the foot
  // shells clip them out of body.glb.
  ['adductors', /adductor|gracilis|pectineus|sartorius/, inThighZone],
  ['calves', /gastrocnemius|soleus|plantaris/],
  ['shins', /tibialis anterior|extensor hallucis|fibularis/],
  // Above y 1.35: on the arms (the hands reach down to about 1.46), not on the legs, where the
  // digitorum muscles sit below the knee.
  [
    'forearms',
    /carpi|digitorum|pollicis|pronator|supinator|brachioradialis|palmaris|extensor indicis|extensor digiti minimi/,
    (center) => center.y > 1.35,
  ],
];

/**
 * Exercise group of a source structure, or null. The ids are the muscle ids in data.js and the
 * group names baked into body.glb.
 * @param {string} name structure name in ecorche.glb
 * @param {T.Vector3} center bounding-box centre, rest pose, runtime units
 * @returns {string | null}
 */
export function muscleGroup(name, center) {
  const n = name.toLowerCase();
  const rule = GROUP_RULES.find(([, names, where]) => names.test(n) && (!where || where(center)));
  return rule ? rule[0] : null;
}

const FOREARM_NAMES = /radius|ulna|carpi|pronator|supinator|brachioradialis|palmaris|extensor indicis|extensor digiti minimi/;
const THIGH_NAMES =
  /femur|vastus|rectus femoris|biceps femoris|semitendinosus|semimembranosus|sartorius|gracilis|adductor|pectineus|iliotibial/;

/**
 * Rig part a source structure follows: 'torso', 'head', 'arm', 'fore', 'hand', 'thigh', 'shin'
 * or 'foot'. Rules are tried in order; the first match wins.
 * @param {string} name structure name in ecorche.glb
 * @param {T.Vector3} center bounding-box centre, rest pose, runtime units
 * @returns {string}
 */
export function bodyPart(name, center) {
  const n = name.toLowerCase();
  if (/gluteus maximus|gluteus medius/.test(n)) return 'thigh';
  if (/humerus|brachii|brachialis|coracobrachialis|deltoid/.test(n)) return 'arm';
  // Above y 1.4: on the arms. muscleGroup's forearm rule uses 1.35; no structure matching either
  // rule's names is centred in between (they sit below .45 or above 1.67), so both split arms from
  // legs the same way.
  if (FOREARM_NAMES.test(n) && center.y > 1.4) return 'fore';
  // Centred below .16, just above the ankle (.14).
  if (center.y < 0.16) return 'foot';
  // Centred below .92, just above the knee (.91).
  if (center.y < 0.92 && !/femur/.test(n)) return 'shin';
  if (THIGH_NAMES.test(n) && inThighZone(center)) return 'thigh';
  // Centred below 1.82, just above the wrist (1.78), and out beyond the elbow's x (.44).
  if (center.y < 1.82 && Math.abs(center.x) > 0.44) return 'hand';
  // Centred between 1.4 and 2.24, just above the elbow (2.23), and out beyond x .35 (between the
  // shoulder's .32 and the elbow's .44).
  if (center.y < 2.24 && center.y > 1.4 && Math.abs(center.x) > 0.35) return 'fore';
  // Centred above 2.98, between the shoulder line (2.80) and the crown (3.17).
  if (center.y > 2.98) return 'head';
  return 'torso';
}

// Rises smoothly from 0 at y = lo to 1 at y = hi. Unlike T.MathUtils.smoothstep(x, min, max), the
// height comes last.
const band = (lo, hi, y) => T.MathUtils.smoothstep(y, lo, hi);

/**
 * Skin weights of a vertex at rest height `y` on rig part `part` of side `s` (±1): up to three
 * [bone name, weight] pairs, in a fixed order, summing to 1. Each band blends across a joint of
 * REST. The bands are kept exactly as baked: the elbow band starts at 2.16 on the arm and 2.17 on
 * the forearm, and the knee band ends at 1.02 on the thigh and 1.01 on the shin; nothing records
 * whether those differences were deliberate.
 * @param {string} part a bodyPart() result
 * @param {number} s side, 1 or -1
 * @param {number} y rest-pose height
 * @returns {[string, number][]}
 */
export function skinWeights(part, s, y) {
  const ws = [];
  const put = (bone, w) => {
    if (w > 0) ws.push([bone, w]);
  };
  if (part === 'torso') {
    // The pelvis fades out from 1.76 (just below the hip line, 1.78) to 2.23; the chest fades in
    // from 2.10 to 2.67 (below the shoulder line, 2.80); the spine takes what is left.
    const upper = band(2.1, 2.67, y);
    const lower = 1 - band(1.76, 2.23, y);
    put('pelvis', lower);
    put('chest', upper);
    put('spine', Math.max(0, 1 - lower - upper));
  } else if (part === 'head') {
    put('head', 1);
  } else if (part === 'arm') {
    const shoulder = band(2.66, 2.88, y) * 0.65; // around the shoulder (2.80)
    const elbow = (1 - band(2.16, 2.32, y)) * 0.5; // around the elbow (2.23)
    put('chest', shoulder);
    put('fore' + s, elbow);
    put('arm' + s, 1 - shoulder - elbow);
  } else if (part === 'fore') {
    const elbow = band(2.17, 2.32, y) * 0.65; // around the elbow (2.23)
    const wrist = (1 - band(1.72, 1.87, y)) * 0.5; // around the wrist (1.78)
    put('arm' + s, elbow);
    put('hand' + s, wrist);
    put('fore' + s, 1 - elbow - wrist);
  } else if (part === 'hand') {
    put('hand' + s, 1);
  } else if (part === 'thigh') {
    const hip = band(1.68, 1.97, y); // around the hip (1.78)
    const knee = (1 - band(0.85, 1.02, y)) * 0.5; // around the knee (0.91)
    put('pelvis', hip);
    put('shin' + s, knee);
    put('thigh' + s, 1 - hip - knee);
  } else if (part === 'shin') {
    const knee = band(0.85, 1.01, y) * 0.5; // around the knee (0.91)
    const ankle = 1 - band(0.13, 0.28, y); // around the ankle (0.14)
    put('thigh' + s, knee);
    put('foot' + s, ankle);
    put('shin' + s, 1 - knee - ankle);
  } else {
    put('foot' + s, 1);
  }
  const total = ws.reduce((sum, [, w]) => sum + w, 0);
  return ws.map(([bone, w]) => [bone, w / total]);
}

// Group ids in body.glb's node extras ({group, structures} per mesh, {group, pick: true} per
// picking proxy): every muscleGroup() id, plus these two.
export const GROUP = Object.freeze({ SKELETON: 'skeleton', OTHER_MUSCLE: 'other-muscle' });

/** Every group but the skeleton is soft tissue: muscle-coloured, its COLOR_0 R decoded. */
export function isTissueGroup(id) {
  return id !== GROUP.SKELETON;
}

// COLOR_0, per vertex, written by tools/build-body.mjs and read by the tissue shader below:
// - R, tissue groups: ambient occlusion relative to the tissue's brightest tint, stored as
//   .5 + .5 * ao^.85; the shader decodes it with (R - .5) * 2.
// - R, the skeleton group: a shade the shader uses as is (bones .5 to 1, the head shell .82 to 1,
//   the hand and foot shells .96).
// - G: tendon mask, 0 for muscle belly and 1 for tendon, fascia, bone, cartilage and the shells.
// - B: study-specific muscle part identifier for fascicle shading, zero on generic tissue.

// -------------------------------------------------------------------------------------------------
// 2. Runtime. Binds body.glb to the bind skeleton above, stretches each bone to the pose's
// animation skeleton on update(), and shades, picks and highlights the tissue. No re-bake needed.
// -------------------------------------------------------------------------------------------------

/**
 * Tissue colours, [base, pale] per state: base tints muscle belly, pale tendon and fascia (COLOR_0
 * G blends between them). The selected and supporting bases are repeated as --sel and --sup in
 * site.css; change both together.
 */
export const palette = {
  muscle: [0xa65043, 0xeee2cc],
  bone: [0xe8dfd0, 0xe8dfd0],
  selected: [0xe88b43, 0xf5e3c9],
  support: [0x91a579, 0xe4e5cf],
};

// The tissue shading is GLSL injected into three's MeshStandardMaterial shaders: each entry
// replaces the first occurrence of a chunk marker with code that keeps or replaces the chunk.
// Fibers are illustrative surface detail, not a map of individual anatomical fascicles.

// Vertex: the unposed, dequantized position, so the fiber pattern follows the skinned surface.
const TISSUE_VERTEX = [
  [
    '#include <common>',
    `#include <common>
uniform mat4 uRestMatrix;
varying vec3 vTissuePosition;`,
  ],
  [
    '#include <begin_vertex>',
    `#include <begin_vertex>
vTissuePosition=(uRestMatrix*vec4(position,1.0)).xyz;`,
  ],
];

// The uFiberGroup of each group with its own fiber pattern, as tested in fiberPhase() below:
// 0 and 1 fan out over the chest and shoulder, 2 and 3 run diagonally over the flanks and back,
// 4 fans over the lats. Every other group gets -1, the lengthwise bundles of the limbs.
const FIBER = { chest: 0, shoulders: 1, obliques: 2, upperback: 3, lats: 4 };

// Fragment: tints belly and tendon (decoding COLOR_0 as noted in the bake contract above), adds
// the fibers, and bends the normal along them for shallow relief.
const TISSUE_FRAGMENT = [
  [
    '#include <common>',
    `#include <common>
uniform vec3 uBase, uPale;
uniform float uTissue, uFiberGroup;
varying vec3 vTissuePosition;
float fiberPhase(vec3 p){
 float x=abs(p.x), y=p.y, z=p.z;
 // Broad fan patterns on the chest and shoulder; diagonal flanks/back;
 // lengthwise bundles on the limbs. Mirrored in the anatomical rest pose.
 if(uFiberGroup==0.0) return atan(y-2.76,x-.49)*30.0+z*12.0;
 if(uFiberGroup==1.0) return atan(x-.51,y-2.43)*32.0+z*35.0;
 if(uFiberGroup==2.0) return (y+x*.82+z*.28)*205.0;
 if(uFiberGroup==3.0) return (y-x*.64+z*.22)*190.0;
 if(uFiberGroup==4.0) return atan(y-2.67,x-.44)*33.0+z*12.0;
 return (x+z*.65+.018*sin(y*4.5))*310.0;
}
`,
  ],
  [
    '#include <color_fragment>',
    `
float tendon=smoothstep(.12,.82,vColor.g);
float belly=(1.0-smoothstep(.18,.7,vColor.g))*uTissue;
float phase=fiberPhase(vTissuePosition);
// Fade before the fibers become sub-pixel; avoid moire at whole-body scale.
float resolved=1.0-smoothstep(.8,2.8,fwidth(phase));
float strands=sin(phase+.24*sin(phase*.37+vTissuePosition.y*7.0));
float fiber=strands*resolved*belly;
float cavity=mix(vColor.r,clamp((vColor.r-.5)*2.0,0.0,1.0)*.66+.34,uTissue);
diffuseColor.rgb*=mix(uBase,uPale,tendon)*cavity*(1.0+.075*fiber);
`,
  ],
  [
    // After the colour chunk above, which declares `fiber`.
    '#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
// Screen-space surface gradient adds shallow relief without vertices or textures.
vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
vec3 rx=cross(dy,normal), ry=cross(normal,dx);
float det=dot(dx,rx);
vec3 grad=(rx*dFdx(fiber)+ry*dFdy(fiber))/max(abs(det),1e-8)*sign(det);
normal=normalize(normal-.00045*grad);
`,
  ],
];

// Applies [marker, code] injections in order. A missing marker (a three update renaming a chunk)
// throws here instead of dropping the effect or failing to compile far from the cause.
function inject(src, injections) {
  return injections.reduce((out, [marker, code]) => {
    const at = out.indexOf(marker);
    if (at < 0) throw new Error(`Tissue shader: no ${marker} to inject into`);
    return out.slice(0, at) + code + out.slice(at + marker.length);
  }, src);
}

// One render mesh's material. Everything that differs between materials lives in the uniforms,
// so every tissue material compiles to the same program. That needs no customProgramCacheKey:
// three keys programs by onBeforeCompile's source text by default, the same for all of them.
function tissueMaterial([base, pale], id, restMatrix) {
  const uniforms = {
    uBase: { value: new T.Color(base) },
    uPale: { value: new T.Color(pale) },
    uTissue: { value: isTissueGroup(id) ? 1 : 0 },
    uFiberGroup: { value: Object.prototype.hasOwnProperty.call(FIBER, id) ? FIBER[id] : -1 },
    uRestMatrix: { value: restMatrix.clone() },
  };
  const m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.73,
    metalness: 0,
    side: T.DoubleSide,
  });
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = inject(shader.vertexShader, TISSUE_VERTEX);
    shader.fragmentShader = inject(shader.fragmentShader, TISSUE_FRAGMENT);
  };
  return m;
}

// A bone matrix: origin at a, y toward b, z toward `front` as far as square to y allows.
function frame(a, b, front = Z) {
  const y = b.clone().sub(a).normalize();
  let x = y.clone().cross(front).normalize();
  if (x.lengthSq() < 0.01) x = V(1, 0, 0).addScaledVector(y, -y.x).normalize();
  return new T.Matrix4().makeBasis(x, y, x.clone().cross(y).normalize()).setPosition(a);
}

// The head bone's length along the chest's up axis: the rig's head segment (REST.shoulderLine to
// REST.crown) as a literal, because the subtraction gives 0.3700000000000001 and so different
// skinning matrices.
const HEAD_LENGTH = 0.37;

// Vertex i of a skinned mesh, skinned on the CPU for the current pose, in world space.
function skinnedVertex(mesh, position, i, out) {
  out.fromBufferAttribute(position, i);
  return mesh.applyBoneTransform(i, out).applyMatrix4(mesh.matrixWorld);
}

export function createDisplayMaterial(source) {
  const { group, fiberStudy } = source.userData;
  if (['chest-shoulders', 'thighs-calves', 'arms'].includes(fiberStudy)) {
    return fascicleMaterial(source, palette.muscle);
  }
  return tissueMaterial(isTissueGroup(group) ? palette.muscle : palette.bone, group, source.matrixWorld);
}

/** A GLTFLoader that decodes body.glb's meshopt compression. */
export function bodyLoader() {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
}

/**
 * The anatomical body, added to `scene` under `root`.
 * - update(p): poses the body from a motion.js Pose.
 * - pick(raycaster): the id of the muscle group the ray hits first, or null.
 * - highlight(id, support): tints one group as selected and others as supporting.
 * - muscleCentres(id): the centres of a group's left and right halves (see below).
 * @param {T.Scene} scene
 * @param {object} [gltf] body.glb, parsed with bodyLoader(); loaded from assets/ when omitted.
 * @returns {Promise<{root: T.Group, muscleMeshes: T.SkinnedMesh[], renderMeshes: T.SkinnedMesh[],
 *   update: Function, pick: Function, highlight: Function, muscleCentres: Function}>}
 *   muscleMeshes are the render meshes of the selectable groups; renderMeshes every visible mesh.
 */
export async function createBody(scene, gltf = null) {
  if (!gltf) {
    gltf = await bodyLoader().loadAsync(new URL('./assets/body.glb?study=arms-1', import.meta.url).href);
  }
  gltf.scene.updateMatrixWorld(true);
  const root = new T.Group();
  scene.add(root);
  const specs = rigBones();
  const bones = [];
  const index = {};
  for (const spec of specs) {
    index[spec.name] = bones.length;
    const bone = new T.Bone();
    bone.name = spec.name;
    bone.matrixAutoUpdate = false;
    bone.matrix.copy(frame(spec.a, spec.b));
    root.add(bone);
    bones.push(bone);
  }
  root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  skeleton.calculateInverses();
  const posed = new Float32Array(bones.length * 16);

  const muscleMeshes = [];
  const renderMeshes = [];
  const pickProxies = [];
  const posedPickMeshes = [];
  const nodes = [];
  gltf.scene.traverse((o) => {
    if (o.isMesh) nodes.push(o);
  });
  for (const o of nodes) {
    const { group: id, pick: isPickProxy } = o.userData;
    const muscle = [GROUP.SKELETON, GROUP.OTHER_MUSCLE].includes(id) ? null : id;
    const material = isPickProxy
      ? new T.MeshBasicMaterial()
      : createDisplayMaterial(o);
    const m = new T.SkinnedMesh(o.geometry, material);
    // Baked positions are quantized; the node matrix restores runtime units (2 x metres), so
    // bind with it.
    m.name = id;
    m.matrixAutoUpdate = false;
    m.matrix.copy(o.matrixWorld);
    m.userData = { muscle, structures: o.userData.structures || [] };
    root.add(m);
    m.updateMatrixWorld(true);
    m.bind(skeleton, m.matrixWorld.clone());
    m.frustumCulled = false;
    if (isPickProxy) {
      m.visible = false;
      pickProxies.push(m);
      continue;
    }
    m.castShadow = true;
    m.receiveShadow = true;
    renderMeshes.push(m);
    if (muscle) muscleMeshes.push(m);
  }

  // The baked meshes are bound to the rig's rest skeleton (REST). Every frame each bone is put on
  // the pose's animation skeleton (motion.js) and stretched along its length to fit, because the
  // two skeletons' segment lengths differ on purpose.
  function set(name, a, b, front) {
    const i = index[name];
    bones[i].matrix.copy(frame(a, b, front));
    bones[i].matrix.scale(V(1, a.distanceTo(b) / specs[i].length, 1));
  }

  function update(p) {
    const up = p.shoulder.clone().sub(p.hip).normalize();
    const right = p[1].hip.clone().sub(p[-1].hip).normalize();
    const front = right.clone().cross(up).normalize();
    const qBend = new T.Quaternion().setFromAxisAngle(right, p.spineBend || 0);
    const qTwist = new T.Quaternion().setFromAxisAngle(up, p.chestTwist || 0);
    set('pelvis', p.hip, p.shoulder, front);
    // 'spine' follows the pelvis exactly (see rigBones).
    bones[index.spine].matrix.copy(bones[index.pelvis].matrix);
    // The upper trunk turns about CHEST.pivot up the spine, as in motion.js, so the pelvis stays
    // still in crunches and twists; the chest bone spans the spine's length through the pivot and
    // the head sits on its top. chestUp takes only the bend. That matches motion.js because no
    // motion both bends and twists; one that did would need chestUp from the same twist-after-bend
    // rotation as chestFront.
    const chestUp = up.clone().applyQuaternion(qBend);
    const chestFront = front.clone().applyQuaternion(qBend).applyQuaternion(qTwist);
    const pivot = p.hip.clone().addScaledVector(up, CHEST.pivot);
    const chestTop = pivot.clone().addScaledVector(chestUp, CHEST.above);
    // chestEnd (where the chest bone ends) and chestTop (where the head starts) agree only up to
    // rounding (~2e-16). Keep both sums: merging them changes the bone matrices in the last bits.
    const chestOrigin = pivot.clone().addScaledVector(chestUp, -CHEST.pivot);
    const chestEnd = chestOrigin.clone().addScaledVector(chestUp, lengths.spine);
    set('chest', chestOrigin, chestEnd, chestFront);
    const headEnd = chestTop.clone().addScaledVector(chestUp, HEAD_LENGTH);
    set('head', chestTop, headEnd, chestFront);
    for (const s of [-1, 1]) {
      const a = p[s];
      set('arm' + s, a.elbow, a.shoulder, front);
      set('fore' + s, a.wrist, a.elbow, front);
      set('hand' + s, a.wrist, a.hand, p.handFront?.[s] || front);
      set('thigh' + s, a.knee, a.hip, front);
      set('shin' + s, a.ankle, a.knee, front);
      // The foot only turns, about the ankle: by its own Euler angles, or tilted by footTilt.
      const rotation = new T.Euler(...(p.footAngles?.[s] || [p.footTilt || 0, 0, 0]));
      bones[index['foot' + s]].matrix.makeRotationFromEuler(rotation).setPosition(a.ankle);
    }
    root.updateMatrixWorld(true);
    skeleton.update();
    // Re-skin the picking proxies only when the pose changes; the explorer pose is static.
    const now = skeleton.boneMatrices;
    if (now.some((v, i) => Math.abs(v - posed[i]) > 1e-6)) {
      posed.set(now);
      posedPickMeshes.length = 0;
    }
  }

  // Picking uses low-poly proxies, skinned once on the CPU for the current pose and then cached.
  function pick(raycaster) {
    if (!posedPickMeshes.length) {
      for (const proxy of pickProxies) {
        const source = proxy.geometry;
        const position = source.getAttribute('position');
        const out = new Float32Array(position.count * 3);
        const v = V();
        for (let i = 0; i < position.count; i++) {
          skinnedVertex(proxy, position, i, v).toArray(out, i * 3);
        }
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.BufferAttribute(out, 3));
        geometry.setIndex(source.getIndex());
        geometry.computeBoundingSphere();
        const posedMesh = new T.Mesh(geometry);
        posedMesh.userData = proxy.userData;
        posedPickMeshes.push(posedMesh);
      }
    }
    const hit = raycaster.intersectObjects(posedPickMeshes, false)[0];
    return hit ? hit.object.userData.muscle : null;
  }

  function highlight(id, support = []) {
    for (const m of muscleMeshes) {
      const muscle = m.userData.muscle;
      const [base, pale] =
        muscle === id
          ? palette.selected
          : support.includes(muscle)
            ? palette.support
            : palette.muscle;
      const u = m.material.userData.uniforms;
      u.uBase.value.set(base);
      u.uPale.value.set(pale);
    }
  }

  // The centres of a muscle group's right (x < 0) and left halves, each the mean of about 600
  // skinned vertices per mesh, in world space; halves with no vertices are left out. Computed in
  // the pose of the first call for that group and then cached (the viewer asks while the body
  // stands).
  const centres = new Map();
  function muscleCentres(id) {
    if (centres.has(id)) return centres.get(id);
    const sides = [
      [V(), 0],
      [V(), 0],
    ];
    const v = V();
    for (const m of muscleMeshes.filter((x) => x.userData.muscle === id)) {
      const position = m.geometry.getAttribute('position');
      const step = Math.max(1, Math.floor(position.count / 600));
      m.updateMatrixWorld(true);
      for (let i = 0; i < position.count; i += step) {
        skinnedVertex(m, position, i, v);
        const side = sides[v.x < 0 ? 0 : 1];
        side[0].add(v);
        side[1]++;
      }
    }
    const out = sides.filter(([, n]) => n).map(([sum, n]) => sum.divideScalar(n));
    centres.set(id, out);
    return out;
  }

  return {
    root, muscleMeshes, renderMeshes, update, pick, highlight, muscleCentres,
    // Earlier exercise viewers import createBody through model.js and read these properties.
    meshes: muscleMeshes, occluders: renderMeshes, skeleton,
    structureCount: renderMeshes.reduce((sum, mesh) => sum + mesh.userData.structures.length, 0),
  };
}
