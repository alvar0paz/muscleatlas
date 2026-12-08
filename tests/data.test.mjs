// The content in data.js: every reference resolves, every address is unique and cannot shadow a
// hand-written path, and each record holds what the pages, the explorer and the viewer read.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PHASES, REGIONS, muscles, movements } from '../dist/data.js';
import { MOTIONS } from '../dist/motion.js';
import { CAMERA_YAWS } from '../dist/viewer.js';

const moveKeys = Object.keys(movements);
const muscleIds = new Set(muscles.map((m) => m.id));
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Top-level paths in dist/ that are not muscle plates; a plate's slug must not take one.
const RESERVED = ['explore', 'about', 'assets', 'images', 'vendor', 'movements', '404'];
// The joints the viewer draws angle guides for (viewer.js jointPoints).
const JOINTS = ['elbow', 'wrist', 'hip', 'ankle', 'knee'];

describe('muscles', () => {
  it('has 16 groups with unique ids', () => {
    assert.equal(muscleIds.size, 16);
    assert.equal(muscles.length, 16);
  });

  it('slugs are unique kebab-case and leave the hand-written paths alone', () => {
    for (const m of muscles) {
      assert.match(m.slug, SLUG, `Muscle ${m.id} has a malformed slug`);
      assert.ok(!RESERVED.includes(m.slug), `Muscle ${m.id} takes the reserved path /${m.slug}/`);
    }
    assert.equal(
      new Set(muscles.map((m) => m.slug)).size,
      muscles.length,
      'Two muscles share an address',
    );
  });

  it('each featured movement exists and trains its muscle', () => {
    for (const m of muscles) {
      assert.ok(movements[m.featured], `${m.id}: no movement ${m.featured}`);
      assert.ok(
        movements[m.featured].works.includes(m.id),
        `${m.id}: featured movement must train it`,
      );
    }
  });

  it("each region's muscles are contiguous in plate order", () => {
    // The home index heads each column with a first–last plate range.
    const runs = muscles.map((m) => m.region).filter((region, i, all) => region !== all[i - 1]);
    assert.equal(
      new Set(runs).size,
      runs.length,
      `A region's muscles are split up: ${runs.join(', ')}`,
    );
    assert.deepEqual(
      [...runs].sort(),
      REGIONS.map((r) => r.id).sort(),
      'Every muscle needs a region from REGIONS, and every region a muscle',
    );
  });
});

describe('movements', () => {
  it('slugs are unique kebab-case', () => {
    for (const k of moveKeys) {
      assert.match(movements[k].slug, SLUG, `Movement ${k} has a malformed slug`);
    }
    assert.equal(
      new Set(moveKeys.map((k) => movements[k].slug)).size,
      moveKeys.length,
      'Two movements share an address',
    );
  });

  it('works lists known muscles', () => {
    for (const k of moveKeys) {
      assert.ok(movements[k].works.length > 0, `${k} works no muscle`);
      for (const id of movements[k].works) assert.ok(muscleIds.has(id), `${k} works unknown ${id}`);
    }
  });

  it('has one cue per phase', () => {
    assert.deepEqual(
      PHASES.map((p) => p.name),
      ['Setup', 'Move', 'Hold', 'Return'],
    );
    for (const k of moveKeys) {
      assert.equal(movements[k].cues.length, PHASES.length, `${k}: one cue per phase`);
    }
  });

  it('starts the player on a joint the viewer guides and a camera it knows', () => {
    const cameras = Object.keys(CAMERA_YAWS);
    for (const k of moveKeys) {
      const { joint, camera } = movements[k];
      assert.ok(JOINTS.includes(joint), `${k}: unknown joint ${joint}`);
      assert.ok(cameras.includes(camera), `${k}: unknown camera ${camera}`);
    }
  });

  it('demonstrates every motion in motion.js exactly once', () => {
    const used = moveKeys.map((k) => movements[k].motion);
    for (const k of moveKeys) assert.ok(MOTIONS[movements[k].motion], `${k}: unknown motion`);
    assert.equal(new Set(used).size, used.length, 'Two movements share a motion');
    assert.deepEqual([...used].sort(), Object.keys(MOTIONS).sort(), 'A motion has no movement');
  });

  it('lists the chair exactly for the seated motions', () => {
    for (const k of moveKeys) {
      const seated = MOTIONS[movements[k].motion].stance === 'seated';
      assert.equal(movements[k].equipment, seated ? 'Sturdy chair' : undefined, `${k}: equipment`);
    }
  });
});
