// Bakes dist/assets/body.glb from the unchanged Écorché model in dist/assets/ecorche.glb.
//
//   npm run build:body                       bake and overwrite dist/assets/body.glb (--verbose)
//   npm run check:body                       bake in memory; exit 1 if dist/assets/body.glb differs
//   node tools/build-body.mjs --out <file>   bake to another file
//
// Re-bake after changing the bake contract in dist/anatomy.js (bone names and order, muscleGroup,
// bodyPart, skinWeights, GROUP, the wrist and ankle heights in REST, the COLOR_0 encoding) or
// anything in this file, then re-render the posters with `npm run build:images`. The bake is
// deterministic, so check:body tells whether the committed body.glb still matches its inputs
// (byte-identical output verified with Node 22). It cannot see the other REST positions: they
// never reach body.glb and set only the runtime bind pose.
//
// The source has ~1M triangles and needs per-vertex skinning work at load time. This bake moves
// that work offline: simplified meshes, skin weights, exercise groups, low-poly picking proxies,
// and meshopt compression. The flayed face (with eyes and teeth) and the bony hands and feet are
// replaced by smooth clay shells, like an artist's mannequin.
//
// Stages, called in order from main(): loadSource, classify, buildShells, bakeStructure (once per
// structure), appendShells, writeGlb. The bake knows nothing about rendering: the runtime section
// of dist/anatomy.js reads what this writes.
//
// Two copies of three.js load here: the vendored dist/vendor build, used throughout as in the
// browser, and node_modules/three, which MarchingCubes imports by its bare name. Only plain typed
// arrays (the distance field and the vertex positions) pass between them, so no three.js object
// ever mixes the two.
import fs from 'node:fs';
import {pectoralFibers} from './pectoral-fibers.mjs';
import {deltoidFibers} from './deltoid-fibers.mjs';
import {upperArmFibers} from './upper-arm-fibers.mjs';
import {forearmFibers} from './forearm-fibers.mjs';
import {thighFibers} from './thigh-fibers.mjs';
import {calfFibers} from './calf-fibers.mjs';
import {refineFiberChart, fiberStudyForGroup} from './refine-fiber-charts.mjs';
import * as T from '../dist/vendor/three.module.min.js';
import { GLTFLoader } from '../dist/vendor/GLTFLoader.js';
import { mergeVertices } from '../dist/vendor/BufferGeometryUtils.js';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { GROUP, REST, bodyPart, muscleGroup, rigBones, skinWeights } from '../dist/anatomy.js';

const SOURCE = new URL('../dist/assets/ecorche.glb', import.meta.url);
const COMMITTED = new URL('../dist/assets/body.glb', import.meta.url);
const USAGE = 'usage: node tools/build-body.mjs [--verbose] [--out <file> | --check]';

// The bake's tuning numbers, in runtime units unless noted. Changing any of them changes body.glb.
// The few literals left in the code are structural: grid padding, filter kernels, numeric guards
// and the COLOR_0 encoding.
const BAKE = {
  scale: 2, // source units to runtime units: soles on y = 0, about 3.4 tall
  error: 0.0025, // simplification error (about 1.25 mm on the body)
  minIndices: 36, // simplify() never goes below 12 triangles
  // Broad, visible muscle contours spend the budget the head shell frees: a tighter error bound.
  // Internal structures keep the plain error bound and their group membership.
  contour: {
    names:
      /deltoid|pectoralis major|biceps brachii|rectus femoris|vastus lateralis|gastrocnemius|gluteus maximus/i,
    errorScale: 0.72,
  },
  // Open the anterior aponeurotic covering to expose the rectus abdominis: drop the triangles of
  // these structures whose mean |x| is below halfWidth and whose mean z is above front.
  cutaway: {
    names: /external oblique|internal oblique|transversus abdominis/i,
    halfWidth: 0.15,
    front: 0.12,
  },
  // COLOR_0 of each structure (the per-group encoding is the COLOR_0 note in dist/anatomy.js).
  tintPercentile: 0.98, // a tissue's 'brightest tint', the reference for relative occlusion
  occlusionGamma: 0.85, // R = .5 + .5 * ao^gamma: occlusion softened for a clay finish
  tendon: { from: 0.14, span: 0.62 }, // muscle G = clamp((green / red - from) / span, 0, 1)
  // The head shell replaces the skull, eyes, teeth and facial muscles.
  head: {
    // Structures above the rig's neck line that belong to the neck, not the face or skull.
    neck: /vertebra|atlas|axis|intervertebral|trapezius|capitis|cervicis|hyoid/i,
    lift: 0.02, // rays start this far above...
    back: 0.015, // ...and this far behind the centre of the replaced structures
    detail: 22, // icosphere subdivision
    cone: 5, // degrees: each ray takes the farthest source point within this cone
    // Smoothing passes for the face: low keeps a sculpted face, high gives an egg.
    relax: +(process.env.RELAX ?? 8),
    craniumRelax: 10, // further passes, outside the face mask
    relaxWeight: 0.5,
    // Face mask over the ray direction: on from z .1 to .65, faded out from y .45 to .8.
    face: { front: [0.1, 0.65], top: [0.45, 0.8] },
    tint: { base: 0.82, rise: 0.18, from: -0.7, to: 0.3 }, // R: .82 below ray y -.7, 1 above .3
    errorScale: 0.35,
  },
  // Hand and foot shells. Bones of the forearm and shin go in below `cut`, a little above the
  // rest-pose wrist (1.78 + .01 = 1.79) and ankle (.14 + .06 = .2); muscles and tendons `dive`
  // lower.
  hand: { cut: REST.wrist[1] + 0.01, dive: 0.025, radius: 0.011 },
  foot: { cut: REST.ankle[1] + 0.06, dive: 0.05, radius: 0.012 },
  limbShell: {
    voxel: 0.0035, // distance-field grid step
    maxPolygons: 800000, // MarchingCubes buffer size
    blurPasses: 3,
    taubin: { passes: 40, weights: [0.5, -0.53] },
    weld: 0.05, // vertices closer than weld * voxel are merged
    tint: 0.96, // R
    clipMargin: 0.002, // structure triangles this far inside a shell are hidden
    errorScale: 0.4,
  },
  pick: { error: 0.012, ratio: 0.2 }, // picking proxies only need to be close
  compression: 'high', // meshopt encoder level
};

// Which shell covers the lower end of each rig part.
const SHELL_OF = { hand: 'hand', fore: 'hand', foot: 'foot', shin: 'foot' };
// JOINTS_0 stores positions in rigBones(), not names.
const BONE_INDEX = new Map(rigBones().map((bone, i) => [bone.name, i]));

function parseArgs(argv) {
  const args = { out: COMMITTED, check: false, verbose: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--verbose') args.verbose = true;
    else if (arg === '--check') args.check = true;
    else if (arg === '--out' && argv[i + 1] && !argv[i + 1].startsWith('--')) args.out = argv[++i];
    else fail(USAGE);
  }
  if (args.check && args.out !== COMMITTED) fail('--check writes nothing: drop --out');
  // RELAX overrides a tuning number for experiments; the committed body.glb uses the default.
  if (args.check && process.env.RELAX !== undefined) fail('--check needs RELAX unset');
  return args;
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

async function loadSource() {
  const bytes = fs.readFileSync(SOURCE);
  const gltf = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  );
  gltf.scene.updateMatrixWorld(true);
  return gltf;
}

// Positions and normals in runtime units, and the source vertex colours.
function read(o) {
  const g = o.geometry;
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = g.getAttribute('color');
  const n = pos.count;
  const m = new T.Matrix4().makeScale(BAKE.scale, BAKE.scale, BAKE.scale).multiply(o.matrixWorld);
  const nm = new T.Matrix3().getNormalMatrix(m);
  const v = new T.Vector3();
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i)
      .applyMatrix4(m)
      .toArray(P, i * 3);
    v.fromBufferAttribute(nor, i)
      .applyMatrix3(nm)
      .normalize()
      .toArray(N, i * 3);
    C[i * 3] = col.getX(i);
    C[i * 3 + 1] = col.getY(i);
    C[i * 3 + 2] = col.getZ(i);
  }
  return { P, N, C, I: Uint32Array.from(g.index.array) };
}

function center(P) {
  return new T.Box3().setFromArray(P).getCenter(new T.Vector3());
}

function simplify(I, P, error, ratio = 0, flags = []) {
  const target = Math.max(BAKE.minIndices, Math.floor((I.length * ratio) / 3) * 3);
  const options = ['ErrorAbsolute', ...flags];
  return MeshoptSimplifier.simplify(I, P, 3, Math.min(target, I.length), error, options)[0];
}

// Keep only the vertices an index buffer uses.
function compact(I, arrays) {
  const remap = new Int32Array(arrays[0].count).fill(-1);
  const index = new Uint32Array(I.length);
  let k = 0;
  for (let j = 0; j < I.length; j++) {
    const v = I[j];
    if (remap[v] < 0) remap[v] = k++;
    index[j] = remap[v];
  }
  const out = arrays.map(({ data, size }) => {
    const a = new data.constructor(k * size);
    for (let v = 0; v < remap.length; v++) {
      if (remap[v] < 0) continue;
      for (let c = 0; c < size; c++) a[remap[v] * size + c] = data[v * size + c];
    }
    return { data: a, size, count: k };
  });
  return { index, out };
}

// Stage 1: classify every structure, set aside the ones the head shell replaces (keeping their
// points), and measure each tissue's brightest tint so baked shading is relative.
function classify(gltf) {
  const structures = [];
  const headPoints = [];
  const replaced = [];
  const tints = {};
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const u = o.userData;
    const name = u.name || o.name;
    const tissue = u.tissue || (u.layer === 'skeleton' ? 'bone' : 'muscle');
    const data = read(o);
    const c = center(data.P);
    const part = bodyPart(name, c);
    const side = u.side === 'right' ? -1 : 1;
    if (tissue === 'eye' || tissue === 'tooth' || (part === 'head' && !BAKE.head.neck.test(name))) {
      replaced.push(name);
      headPoints.push(...data.P);
      return;
    }
    const lum = [];
    for (let i = 0; i < data.C.length; i += 3) {
      lum.push(Math.max(data.C[i], data.C[i + 1], data.C[i + 2]));
    }
    (tints[tissue] ??= []).push(...lum);
    structures.push({ name, tissue, muscle: u.layer !== 'skeleton', side, center: c, part, data });
  });
  const tissueRef = {};
  for (const t in tints) {
    const s = tints[t].sort((a, b) => a - b);
    tissueRef[t] = s[Math.floor(s.length * BAKE.tintPercentile)];
  }
  return { structures, headPoints, replaced, tissueRef };
}

// A smooth head replaces the skull, eyes, teeth and facial muscles. It is the outer envelope of
// those structures, measured along rays from the centre of the head and then relaxed.
function headShell(points) {
  const c = new T.Box3().setFromArray(points).getCenter(new T.Vector3());
  c.y += BAKE.head.lift;
  c.z -= BAKE.head.back;
  let sphere = new T.IcosahedronGeometry(1, BAKE.head.detail);
  sphere.deleteAttribute('normal');
  sphere.deleteAttribute('uv');
  sphere = mergeVertices(sphere);
  const D = sphere.getAttribute('position').array;
  const nd = D.length / 3;
  const np = points.length / 3;
  const PD = new Float32Array(np * 3);
  const PR = new Float32Array(np);
  const R = new Float32Array(nd);
  for (let i = 0; i < np; i++) {
    const x = points[i * 3] - c.x;
    const y = points[i * 3 + 1] - c.y;
    const z = points[i * 3 + 2] - c.z;
    const r = Math.hypot(x, y, z);
    PD[i * 3] = x / r;
    PD[i * 3 + 1] = y / r;
    PD[i * 3 + 2] = z / r;
    PR[i] = r;
  }
  const cone = Math.cos(T.MathUtils.degToRad(BAKE.head.cone));
  for (let j = 0; j < nd; j++) {
    const dx = D[j * 3];
    const dy = D[j * 3 + 1];
    const dz = D[j * 3 + 2];
    let best = 0;
    for (let i = 0; i < np; i++) {
      const d = dx * PD[i * 3] + dy * PD[i * 3 + 1] + dz * PD[i * 3 + 2];
      if (d > cone) {
        const r = PR[i] * d;
        if (r > best) best = r;
      }
    }
    R[j] = best;
  }
  // The source is mirrored at the midline; keep the head symmetric too.
  const key = (x, y, z) => [x, y, z].map((v) => Math.round(v * 1e4)).join();
  const at = new Map();
  for (let j = 0; j < nd; j++) at.set(key(D[j * 3], D[j * 3 + 1], D[j * 3 + 2]), j);
  for (let j = 0; j < nd; j++) {
    const m = at.get(key(-D[j * 3], D[j * 3 + 1], D[j * 3 + 2]));
    if (m !== undefined) R[j] = R[m] = Math.max(R[j], R[m]);
  }
  const I = sphere.getIndex().array;
  const adj = Array.from({ length: nd }, () => new Set());
  for (let j = 0; j < I.length; j += 3) {
    for (let k = 0; k < 3; k++) {
      adj[I[j + k]].add(I[j + ((k + 1) % 3)]);
      adj[I[j + k]].add(I[j + ((k + 2) % 3)]);
    }
  }
  const relax = (times, weight) => {
    for (let t = 0; t < times; t++) {
      const next = R.slice();
      for (let j = 0; j < nd; j++) {
        let sum = 0;
        let n = 0;
        for (const k of adj[j]) {
          if (R[k] > 0) {
            sum += R[k];
            n++;
          }
        }
        if (n) next[j] = R[j] > 0 ? R[j] + (sum / n - R[j]) * weight : sum / n;
      }
      R.set(next);
    }
  };
  // Preserve the brow, nose, cheek and jaw envelope. The cranium can be
  // smoothed more strongly, without erasing the smaller facial contours.
  relax(BAKE.head.relax, BAKE.head.relaxWeight);
  const faceR = R.slice();
  relax(BAKE.head.craniumRelax, BAKE.head.relaxWeight);
  for (let j = 0; j < nd; j++) {
    const front = T.MathUtils.smoothstep(D[j * 3 + 2], ...BAKE.head.face.front);
    const face = front * (1 - T.MathUtils.smoothstep(D[j * 3 + 1], ...BAKE.head.face.top));
    R[j] = T.MathUtils.lerp(R[j], faceR[j], face);
  }
  const P = new Float32Array(nd * 3);
  for (let j = 0; j < nd; j++) {
    P[j * 3] = c.x + D[j * 3] * R[j];
    P[j * 3 + 1] = c.y + D[j * 3 + 1] * R[j];
    P[j * 3 + 2] = c.z + D[j * 3 + 2] * R[j];
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(P, 3));
  geo.setIndex(new T.BufferAttribute(Uint32Array.from(I), 1));
  geo.computeVertexNormals();
  const N = geo.getAttribute('normal').array;
  const C = new Float32Array(nd * 3);
  const { base, rise, from, to } = BAKE.head.tint;
  for (let j = 0; j < nd; j++) {
    C[j * 3] = base + rise * T.MathUtils.smoothstep(D[j * 3 + 1], from, to);
    C[j * 3 + 1] = 1;
  }
  return { P, N, C, I: Uint32Array.from(I) };
}

// Hands and feet become the smooth surface lying a few millimetres outside their bones, intrinsic
// muscles and tendons: a distance field around those points, polygonized and relaxed.
function fieldShell(points, R, h) {
  const { maxPolygons, blurPasses, taubin, weld, tint } = BAKE.limbShell;
  const box = new T.Box3().setFromArray(points).expandByScalar(R + 3 * h);
  const c = box.getCenter(new T.Vector3());
  const dim = box.getSize(new T.Vector3());
  const size = Math.ceil(Math.max(dim.x, dim.y, dim.z) / h) + 4;
  const half = size / 2;
  const size2 = size * size;
  const dist = new Float32Array(size * size2).fill(Infinity);
  const reach = Math.ceil((R + 2 * h) / h);
  const grid = (v, o) => (v - o) / h + half;
  const cells = (g) => [
    Math.max(0, Math.floor(g - reach)),
    Math.min(size - 1, Math.ceil(g + reach)),
  ];
  for (let i = 0; i < points.length; i += 3) {
    const gx = grid(points[i], c.x);
    const gy = grid(points[i + 1], c.y);
    const gz = grid(points[i + 2], c.z);
    const [x0, x1] = cells(gx);
    const [y0, y1] = cells(gy);
    const [z0, z1] = cells(gz);
    for (let z = z0; z <= z1; z++) {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d = Math.hypot(x - gx, y - gy, z - gz) * h;
          const q = z * size2 + y * size + x;
          if (d < dist[q]) dist[q] = d;
        }
      }
    }
  }
  const mc = new MarchingCubes(size, { flatShading: false }, false, false, maxPolygons);
  mc.isolation = 0;
  const f = mc.field;
  for (let q = 0; q < dist.length; q++) f[q] = R - Math.min(dist[q], R * 3);
  // Blur the field so the surface reads as one soft form rather than a cluster of beads.
  const tmp = new Float32Array(f.length);
  for (let pass = 0; pass < blurPasses; pass++) {
    for (const step of [1, size, size2]) {
      tmp.set(f);
      for (let q = step; q < f.length - step; q++) {
        f[q] = (tmp[q - step] + 2 * tmp[q] + tmp[q + step]) / 4;
      }
    }
  }
  mc.update();
  const P = mc.positionArray.slice(0, mc.count * 3);
  for (let i = 0; i < P.length; i += 3) {
    P[i] = c.x + P[i] * half * h;
    P[i + 1] = c.y + P[i + 1] * half * h;
    P[i + 2] = c.z + P[i + 2] * half * h;
  }
  let geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(P, 3));
  geo = mergeVertices(geo, h * weld);
  const pos = geo.getAttribute('position').array;
  const I = geo.getIndex().array;
  const n = pos.length / 3;
  const adj = Array.from({ length: n }, () => []);
  for (let j = 0; j < I.length; j += 3) {
    for (let k = 0; k < 3; k++) adj[I[j + k]].push(I[j + ((k + 1) % 3)], I[j + ((k + 2) % 3)]);
  }
  // Taubin smoothing removes voxel steps without shrinking the shape.
  for (let t = 0; t < taubin.passes; t++) {
    for (const w of taubin.weights) {
      const next = pos.slice();
      for (let v = 0; v < n; v++) {
        const a = adj[v];
        if (!a.length) continue;
        for (let k = 0; k < 3; k++) {
          let sum = 0;
          for (const u of a) sum += pos[u * 3 + k];
          next[v * 3 + k] = pos[v * 3 + k] + w * (sum / a.length - pos[v * 3 + k]);
        }
      }
      pos.set(next);
    }
  }
  // Face outward.
  let volume = 0;
  const a = new T.Vector3();
  const b = new T.Vector3();
  const d = new T.Vector3();
  for (let j = 0; j < I.length; j += 3) {
    a.fromArray(pos, I[j] * 3);
    b.fromArray(pos, I[j + 1] * 3);
    d.fromArray(pos, I[j + 2] * 3);
    volume += a.dot(b.cross(d));
  }
  if (volume < 0) {
    for (let j = 0; j < I.length; j += 3) {
      const t = I[j + 1];
      I[j + 1] = I[j + 2];
      I[j + 2] = t;
    }
  }
  geo.computeVertexNormals();
  const N = geo.getAttribute('normal').array;
  const C = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    C[v * 3] = tint;
    C[v * 3 + 1] = 1;
  }
  const inside = (x, y, z, margin) => {
    const gx = Math.round(grid(x, c.x));
    const gy = Math.round(grid(y, c.y));
    const gz = Math.round(grid(z, c.z));
    if (gx < 0 || gy < 0 || gz < 0 || gx >= size || gy >= size || gz >= size) return false;
    return dist[gz * size2 + gy * size + gx] < R - margin;
  };
  return { P: pos, N, C, I: Uint32Array.from(I), inside };
}

// Stage 2: the head shell, then the hand and foot shells, right side (-1) first. This order is
// the order the shells are appended to the skeleton group, so it fixes vertex order in body.glb.
function buildShells(structures, headPoints) {
  const limbs = [];
  for (const side of [-1, 1]) {
    for (const part of ['hand', 'foot']) limbs.push({ part, side, points: [] });
  }
  // Hand and foot bones go in whole, forearm and shin bones below the wrist or ankle. Muscles and
  // tendons go in a little lower, so the cuff is shaped by bone and tendons dive in smoothly.
  for (const s of structures) {
    const part = SHELL_OF[s.part];
    if (!part) continue;
    const { points } = limbs.find((limb) => limb.part === part && limb.side === s.side);
    const bone = s.tissue !== 'muscle';
    const whole = bone && s.part === part;
    const below = BAKE[part].cut - (bone ? 0 : BAKE[part].dive);
    const P = s.data.P;
    for (let i = 0; i < P.length; i += 3) {
      if (whole || P[i + 1] < below) points.push(P[i], P[i + 1], P[i + 2]);
    }
  }
  return [
    { name: 'head', part: 'head', side: 1, ...headShell(Float32Array.from(headPoints)) },
    ...limbs.map(({ part, side, points }) => ({
      name: part + side,
      part,
      side,
      ...fieldShell(Float32Array.from(points), BAKE[part].radius, BAKE.limbShell.voxel),
    })),
  ];
}

// Hide what each limb shell now covers, so tendon ends cannot poke through when wrists and ankles
// bend.
function clip(s, I, shells) {
  const part = SHELL_OF[s.part];
  const shell = part && shells.find((sh) => sh.part === part && sh.side === s.side);
  if (!shell) return I;
  const P = s.data.P;
  const covered = (v) =>
    shell.inside(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], BAKE.limbShell.clipMargin);
  const keep = [];
  for (let j = 0; j < I.length; j += 3) {
    if (!(covered(I[j]) && covered(I[j + 1]) && covered(I[j + 2]))) {
      keep.push(I[j], I[j + 1], I[j + 2]);
    }
  }
  return Uint32Array.from(keep);
}

// R: ambient occlusion relative to the tissue's brightest tint, softened for a clay finish.
// G: 0 for muscle belly, 1 for tendon, fascia, bone and cartilage. B identifies the named fascicle field for the study material.
function shade(C, tissue, ref, surface, P) {
  const out = new Float32Array(C.length);
  for (let i = 0; i < C.length; i += 3) {
    const r = C[i];
    const g = C[i + 1];
    const ao = Math.min(1, Math.max(C[i], C[i + 1], C[i + 2]) / ref);
    out[i] = 0.5 + 0.5 * Math.pow(ao, BAKE.occlusionGamma);
    const tendon = (g / Math.max(r, 1e-4) - BAKE.tendon.from) / BAKE.tendon.span;
    out[i + 1] = tissue === 'muscle' ? T.MathUtils.clamp(tendon, 0, 1) : 1;
    if (surface) {
      out[i + 1] = Math.max(out[i + 1], surface.mask(P[i], P[i + 1], P[i + 2]));
      out[i + 2] = surface.code / 255;
    }
  }
  return out;
}

// Stage 3: cut, simplify and shade one structure, and name its exercise group. Returns null when
// the limb shells cover it entirely.
function bakeStructure(s, shells, tissueRef) {
  const { P, N, C } = s.data;
  let I = clip(s, s.data.I, shells);
  if (!I.length) return null;
  let flags = [];
  if (BAKE.cutaway.names.test(s.name)) {
    const keep = [];
    for (let j = 0; j < I.length; j += 3) {
      const t = [I[j], I[j + 1], I[j + 2]];
      const x = t.reduce((a, i) => a + Math.abs(P[i * 3]), 0) / 3;
      const z = t.reduce((a, i) => a + P[i * 3 + 2], 0) / 3;
      if (!(x < BAKE.cutaway.halfWidth && z > BAKE.cutaway.front)) keep.push(...t);
    }
    // Lock the cut edge so simplification cannot turn it into a saw-tooth.
    I = Uint32Array.from(keep);
    flags = ['LockBorder'];
  }
  const contour = BAKE.contour.names.test(s.name);
  const error = contour ? BAKE.error * BAKE.contour.errorScale : BAKE.error;
  const group = s.muscle ? muscleGroup(s.name, s.center) || GROUP.OTHER_MUSCLE : GROUP.SKELETON;
  const limb = upperArmFibers(s) || (group === 'forearms' && forearmFibers(s)) || thighFibers(s) || calfFibers(s);
  const surface = limb || pectoralFibers(s) || deltoidFibers(s);
  const simple = simplify(I, P, error, 0, flags);
  const { index, out } = compact(simple, [
    { data: P, size: 3, count: P.length / 3 },
    { data: N, size: 3 },
    { data: shade(C, s.tissue, tissueRef[s.tissue], surface, P), size: 3 },
  ]);
  const [p, n, c] = out;
  const data = { P: p.data, N: n.data, C: c.data, I: index };
  if (group === 'chest' && !surface) data.UV = new Float32Array(2 * p.count);
  const render = surface ? refineFiberChart(data, surface, 1, limb ? .0027 : undefined) : data;
  if (limb) render.crossUV = limb.crossCoordinates(render.P);
  return { group, ...render };
}

function bucket(buckets, group) {
  if (!buckets.has(group)) {
    buckets.set(group, { names: [], P: [], N: [], C: [], UV: [], crossUV: [], J: [], W: [], I: [], count: 0 });
  }
  return buckets.get(group);
}

// Add a mesh to a group, with four skin weights per vertex from the rig rules.
function append(b, { P, N, C, UV, crossUV, I }, part, side) {
  const base = b.count;
  const n = P.length / 3;
  for (let i = 0; i < n; i++) {
    b.P.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    b.N.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    b.C.push(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]);
    if (UV) b.UV.push(UV[i * 2], UV[i * 2 + 1]);
    if (crossUV) b.crossUV.push(crossUV[i * 2], crossUV[i * 2 + 1]);
    const ws = skinWeights(part, side, P[i * 3 + 1]);
    while (ws.length < 4) ws.push(['pelvis', 0]);
    for (const [bone, w] of ws.slice(0, 4)) {
      const j = BONE_INDEX.get(bone);
      if (j === undefined) throw new Error(`skinWeights() named an unknown bone: ${bone}`);
      b.J.push(j);
      b.W.push(w);
    }
  }
  for (const v of I) b.I.push(base + v);
  b.count += n;
}

// Stage 4: the shells join the skeleton group, whose R the shader uses as is: it is not a tissue
// group (isTissueGroup and the COLOR_0 note in dist/anatomy.js).
function appendShells(b, shells, log) {
  let kept = 0;
  for (const shell of shells) {
    const scale = shell.part === 'head' ? BAKE.head.errorScale : BAKE.limbShell.errorScale;
    // Spend triangles on the silhouette, not the uniform sampling grid.
    const simple = simplify(shell.I, shell.P, BAKE.error * scale);
    const { index, out } = compact(simple, [
      { data: shell.P, size: 3, count: shell.P.length / 3 },
      { data: shell.N, size: 3 },
      { data: shell.C, size: 3 },
    ]);
    const [p, n, c] = out;
    append(b, { P: p.data, N: n.data, C: c.data, I: index }, shell.part, shell.side);
    kept += index.length / 3;
    log(shell.name.padEnd(14), String(index.length / 3).padStart(7), 'shell triangles');
  }
  return kept;
}

// Stage 5: one skinned primitive per group plus a coarse picking proxy, meshopt-compressed.
// Node order follows the group insertion order.
async function writeGlb(buckets, log) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('Body');
  const accessor = (array, type) =>
    doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  const addNode = (extras, P, I, more = []) => {
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', accessor(P, 'VEC3'))
      .setIndices(accessor(I, 'SCALAR'));
    for (const [semantic, array, type] of more) prim.setAttribute(semantic, accessor(array, type));
    const name = (extras.pick ? 'pick ' : '') + extras.group;
    const node = doc.createNode(name);
    scene.addChild(node.setMesh(doc.createMesh(name).addPrimitive(prim)).setExtras(extras));
  };
  let pickTris = 0;
  for (const [group, b] of buckets) {
    const P = Float32Array.from(b.P);
    const I = Uint32Array.from(b.I);
    const J = Uint8Array.from(b.J);
    const W = Float32Array.from(b.W);
    const fiberStudy = fiberStudyForGroup(group);
    const charts = [];
    if (fiberStudy === 'arms' || fiberStudy === 'thighs-calves') {
      if (b.crossUV.length !== 2 * b.count) throw Error('Incomplete secondary fiber chart in ' + group);
      charts.push(['TEXCOORD_1', Float32Array.from(b.crossUV), 'VEC2']);
    }
    if (fiberStudy) {
      if (b.UV.length !== 2 * b.count) throw Error('Incomplete fiber chart in ' + group);
      charts.push(['TEXCOORD_0', Float32Array.from(b.UV), 'VEC2']);
    }
    addNode({ group, structures: b.names, ...(fiberStudy ? { fiberStudy } : {}) }, P, I, [
      ...charts,
      ['NORMAL', Float32Array.from(b.N), 'VEC3'],
      ['COLOR_0', Float32Array.from(b.C), 'VEC3'],
      ['JOINTS_0', J, 'VEC4'],
      ['WEIGHTS_0', W, 'VEC4'],
    ]);
    const { index, out } = compact(simplify(I, P, BAKE.pick.error, BAKE.pick.ratio), [
      { data: P, size: 3, count: P.length / 3 },
      { data: J, size: 4 },
      { data: W, size: 4 },
    ]);
    const [p, j, w] = out;
    addNode({ group, pick: true }, p.data, index, [
      ['JOINTS_0', j.data, 'VEC4'],
      ['WEIGHTS_0', w.data, 'VEC4'],
    ]);
    pickTris += index.length / 3;
    log(
      group.padEnd(14),
      String(b.I.length / 3).padStart(7),
      'triangles',
      b.names.length,
      'structures',
    );
  }
  const asset = doc.getRoot().getAsset();
  asset.copyright =
    'BodyParts3D (c) The Database Center for Life Science, CC BY 4.0; Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0; Écorché and Muscle Atlas adaptation: CC BY-SA 4.0';
  asset.generator = 'Muscle Atlas tools/build-body.mjs';
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: BAKE.compression }));
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  return { glb: await io.writeBinary(doc), pickTris };
}

async function main(argv) {
  const { out, check, verbose } = parseArgs(argv);
  const log = verbose ? console.log : () => {};
  const gltf = await loadSource();
  await MeshoptSimplifier.ready;
  await MeshoptEncoder.ready;
  const { structures, headPoints, replaced, tissueRef } = classify(gltf);
  const shells = buildShells(structures, headPoints);
  // Insertion order fixes node order in body.glb: groups appear as their first structure does.
  const buckets = new Map();
  let sourceTris = 0;
  let keptTris = 0;
  for (const s of structures) {
    sourceTris += s.data.I.length / 3;
    const baked = bakeStructure(s, shells, tissueRef);
    if (!baked) {
      replaced.push(s.name);
      continue;
    }
    keptTris += baked.I.length / 3;
    const b = bucket(buckets, baked.group);
    b.names.push(s.name);
    append(b, baked, s.part, s.side);
  }
  keptTris += appendShells(bucket(buckets, GROUP.SKELETON), shells, log);
  const { glb, pickTris } = await writeGlb(buckets, log);
  if (!check) fs.writeFileSync(out, glb);
  log('dropped:', replaced.join(', '));
  const megabytes = (glb.byteLength / 1048576).toFixed(2);
  console.log(
    `body.glb: ${megabytes} MB, ${keptTris.toLocaleString()} of ${sourceTris.toLocaleString()} ` +
      `triangles kept, ${pickTris.toLocaleString()} picking triangles, ${buckets.size} groups, ` +
      `${replaced.length} structures replaced by head, hand and foot shells`,
  );
  if (check) {
    const committed = fs.readFileSync(COMMITTED);
    if (!committed.equals(Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength))) {
      console.error('body.glb is stale: run npm run build:body');
      process.exit(1);
    }
    console.log('body.glb is up to date: a fresh bake is byte-identical');
  }
}

await main(process.argv.slice(2));
