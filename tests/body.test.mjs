// The baked display model (assets/body.glb) as the runtime in anatomy.js binds it: download and
// render budgets, skin weights, one selectable mesh per muscle, every motion posing it with finite
// transforms, picking and highlighting, and the rig contract between the bake and the runtime.
// Whether body.glb matches the bake rules themselves is `npm run check:body` (needs npm install).
import fs from 'node:fs';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.min.js';
import { bodyLoader, createBody, rigBones } from '../dist/anatomy.js';
import { MOTIONS, lengths, pose } from '../dist/motion.js';
import { muscles } from '../dist/data.js';
import { below, near } from './helpers.mjs';

const bytes = fs.readFileSync(new URL('../dist/assets/body.glb', import.meta.url));
let source, scene, body;

before(async () => {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  source = await bodyLoader().parseAsync(buffer, '');
  scene = new THREE.Scene();
  body = await createBody(scene, source);
});

describe('budgets', () => {
  it('body.glb stays within its 1.25 MB download budget', () => {
    below(bytes.byteLength, 1250000, 'body.glb bytes');
  });

  it('renders fewer than 135,000 triangles in fewer than 25 draw calls', () => {
    const triangles = body.renderMeshes.reduce((n, m) => n + m.geometry.index.count / 3, 0);
    below(triangles, 135000, 'render triangles');
    below(body.renderMeshes.length, 25, 'render meshes');
  });

  it('keeps the 374 structures outside the head, hand and foot shells', () => {
    // 634 source structures less the 260 the shells cover.
    const structures = body.renderMeshes.reduce((n, m) => n + m.userData.structures.length, 0);
    assert.equal(structures, 374);
  });
});

describe('meshes', () => {
  it('every render mesh has vertices and normalised skin weights', () => {
    for (const m of body.renderMeshes) {
      assert.ok(m.geometry.getAttribute('position').count > 0, `${m.name} is empty`);
      const w = m.geometry.getAttribute('skinWeight');
      for (let i = 0; i < w.count; i++) {
        const sum = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i);
        near(sum, 1, 1e-5, `${m.name}: skin weights of vertex ${i}`);
      }
    }
  });

  it('every muscle in data.js has a selectable mesh', () => {
    for (const m of muscles) {
      assert.ok(
        body.muscleMeshes.some((mesh) => mesh.userData.muscle === m.id),
        `Missing mesh: ${m.id}`,
      );
    }
  });

  it('binds the regional fascicle shaders to all nine studied muscle groups', () => {
    const expected = [
      ['atlas-chest-shoulder-fascicles-v1', ['chest', 'shoulders']],
      ['atlas-leg-fascicles-v1', ['quads', 'hamstrings', 'adductors', 'calves']],
      ['atlas-arm-fascicles-v1', ['biceps', 'triceps', 'forearms']],
    ];
    for (const [shader, groups] of expected) {
      for (const group of groups) {
        const mesh = body.muscleMeshes.find((m) => m.userData.muscle === group);
        assert.equal(mesh.material.customProgramCacheKey(), shader, group);
      }
    }
  });

  it('the standing body is human scale', () => {
    body.update(pose());
    scene.updateMatrixWorld(true);
    const top = new THREE.Box3().setFromObject(body.root).max.y;
    assert.ok(top > 3 && top < 4, `standing height ${top}, expected between 3 and 4`);
  });
});

describe('posing', () => {
  for (const motion of Object.keys(MOTIONS)) {
    it(`${motion}: finite transforms over two repetitions`, () => {
      for (let frame = 0; frame <= 200; frame++) {
        const t = frame / 100;
        body.update(pose(motion, t));
        scene.updateMatrixWorld(true);
        scene.traverse((obj) => {
          assert.ok(
            obj.matrixWorld.elements.every(Number.isFinite),
            `${motion}: invalid transform of ${obj.name || obj.type} at ${t}`,
          );
        });
      }
    });
  }
});

describe('picking and highlighting', () => {
  const pickAt = (x, y) =>
    body.pick(new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1)));

  before(() => {
    body.update(pose());
    scene.updateMatrixWorld(true);
  });

  it('the pectoral is tappable', () => {
    assert.equal(pickAt(0.15, 2.6), 'chest');
  });

  it('the abdominal cutaway exposes a selectable rectus', () => {
    assert.equal(pickAt(0.075, 2.25), 'abs');
  });

  it('selected, supporting and other muscles get distinct tints', () => {
    body.highlight('chest', ['triceps']);
    const tint = (id) =>
      body.muscleMeshes
        .find((m) => m.userData.muscle === id)
        .material.userData.uniforms.uBase.value.getHex();
    assert.notEqual(tint('chest'), tint('triceps'));
    assert.notEqual(tint('triceps'), tint('abs'));
  });
});

describe('rig contract', () => {
  it('rigBones() keeps the bone order baked into JOINTS_0', () => {
    // body.glb stores bone positions in this list, not names: reordering needs a re-bake.
    assert.deepEqual(
      rigBones().map((b) => b.name),
      ['pelvis', 'spine', 'chest', 'head']
        .concat(['arm-1', 'fore-1', 'hand-1', 'thigh-1', 'shin-1', 'foot-1'])
        .concat(['arm1', 'fore1', 'hand1', 'thigh1', 'shin1', 'foot1']),
    );
  });

  it('every baked joint index names a bone', () => {
    let largest = -1;
    source.scene.traverse((o) => {
      const joints = o.isMesh && o.geometry.getAttribute('skinIndex');
      if (!joints) return;
      for (let i = 0; i < joints.count; i++) {
        largest = Math.max(largest, joints.getX(i), joints.getY(i), joints.getZ(i), joints.getW(i));
      }
    });
    assert.ok(largest >= 0, 'body.glb has no JOINTS_0');
    below(largest, rigBones().length, 'largest JOINTS_0 index');
  });

  it('the runtime stretches each rest bone to the animation skeleton by fixed factors', () => {
    // The rig's bind skeleton (anatomy.js REST) and the animation skeleton (motion.js lengths)
    // differ on purpose: the meshes are skinned to the first and posed on the second, and
    // createBody stretches each bone to fit. These factors pin both sets of numbers. Never
    // "deduplicate" the two skeletons or derive one from the other: that moves the rendered body.
    const rest = Object.fromEntries(rigBones().map((b) => [b.name, b.length]));
    const standing = pose('stand', 0)[1];
    for (const [bone, animated, factor] of [
      ['pelvis', lengths.spine, 1.0980392156862748],
      ['chest', lengths.spine, 1.0980392156862748],
      ['arm1', lengths.upperArm, 0.9785497849867492],
      ['fore1', lengths.forearm, 1.0947447024610966],
      ['hand1', standing.wrist.distanceTo(standing.hand), 0.9858464244078641],
      ['thigh1', lengths.thigh, 0.9871860770692108],
      ['shin1', lengths.shin, 1.038610748647994],
    ]) {
      near(animated / rest[bone], factor, 1e-9, `${bone}: stretch factor`);
      for (const s of [-1, 1]) {
        const mirrored = bone.replace(/1$/, String(s));
        if (mirrored !== bone) near(rest[mirrored], rest[bone], 1e-12, `${mirrored}: rest length`);
      }
    }
  });
});
