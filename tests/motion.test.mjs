// The movement demonstrations (motion.js): every pose keeps the animation skeleton's segment
// lengths, contacts stay planted, side switches are continuous, and the facts MOTIONS states about
// each motion (alternates, hold, phase seek points, poster time) match what pose() and cycle() do.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.min.js';
import {
  MOTIONS,
  cycle,
  lengths,
  phaseStart,
  pose,
  posterTime,
  repSeconds,
} from '../dist/motion.js';
import { below, near } from './helpers.mjs';

const SIDES = [-1, 1];
const motions = Object.keys(MOTIONS);
// Two repetitions, so the hand-over between repetitions and the side switch are sampled too.
const samples = Array.from({ length: 201 }, (_, i) => i / 100);
// Every joint of a pose, for comparing two poses.
const joints = (p) => [p.hip, p.shoulder, p.head, ...SIDES.flatMap((s) => Object.values(p[s]))];
const largestMove = (a, b) => Math.max(...joints(a).map((v, i) => v.distanceTo(joints(b)[i])));

describe('animation skeleton', () => {
  for (const motion of motions) {
    it(`${motion}: fixed segment lengths and a bounded cycle over two repetitions`, () => {
      for (const t of samples) {
        const p = pose(motion, t);
        for (const s of SIDES) {
          const a = p[s];
          for (const [from, to, length] of [
            ['shoulder', 'elbow', lengths.upperArm],
            ['elbow', 'wrist', lengths.forearm],
            ['hip', 'knee', lengths.thigh],
            ['knee', 'ankle', lengths.shin],
          ]) {
            near(a[from].distanceTo(a[to]), length, 1e-6, `${motion}: ${from}-${to} at ${t}`);
          }
        }
        near(p.hip.distanceTo(p.shoulder), lengths.spine, 1e-6, `${motion}: spine at ${t}`);
        const { amount } = cycle(t, motion);
        assert.ok(amount >= 0 && amount <= 1, `${motion}: amount ${amount} at ${t}`);
      }
    });
  }
});

describe('contacts', () => {
  it('planted feet stay put', () => {
    for (const motion of ['squat', 'bridge', 'fullpushup', 'crunch', 'split']) {
      for (const s of SIDES) {
        const planted = pose(motion, 0)[s].ankle;
        for (const t of [0.15, 0.3, 0.5, 0.8, 0.99]) {
          below(planted.distanceTo(pose(motion, t)[s].ankle), 0.025, `${motion}: foot ${s} slides`);
        }
      }
    }
  });

  it('the pistol squat support foot stays put', () => {
    const planted = pose('pistol', 0)[1].ankle;
    for (const t of [0.02, 0.28, 0.5, 0.8, 0.99]) {
      below(planted.distanceTo(pose('pistol', t)[1].ankle), 0.025, `pistol: support foot at ${t}`);
    }
  });

  it('the forward lunge rear foot stays in place', () => {
    for (const t of [0.15, 0.3, 0.5, 0.8, 0.99]) {
      near(pose('lunge', t)[-1].ankle.z, 0, 1e-6, `lunge: rear foot z at ${t}`);
    }
  });

  it('plank elbows stay on the floor', () => {
    const plank = pose('plank', 0.5);
    for (const s of SIDES) near(plank[s].elbow.y, 0.12, 0.02, `plank: elbow ${s} height`);
  });

  it('the side plank support knee and elbow are grounded', () => {
    const side = pose('sideplank', 0.5);
    near(side[-1].knee.y, 0.12, 0.005, 'sideplank: support knee height');
    near(side[-1].elbow.y, 0.12, 0.005, 'sideplank: support elbow height');
  });

  it('the glute bridge keeps the shoulders on the floor', () => {
    below(pose('bridge', 0.5).shoulder.y, 0.26, 'bridge: shoulder height');
  });
});

describe('shapes', () => {
  it('the crunch curls the upper trunk', () => {
    const rise = pose('crunch', 0.5).head.y - pose('crunch', 0).head.y;
    assert.ok(rise > 0.2, `crunch: head rises ${rise}, needs more than 0.2`);
  });

  it('the leg raise lifts the legs', () => {
    const rise = pose('legraise', 0.5)[1].ankle.y - pose('legraise', 0)[1].ankle.y;
    assert.ok(rise > 0.8, `legraise: ankle rises ${rise}, needs more than 0.8`);
  });

  it('the Russian twist turns equally both ways', () => {
    assert.equal(pose('twist', 0.5).chestTwist, -pose('twist', 1.5).chestTwist);
  });
});

describe('seated curls', () => {
  for (const type of ['legcurl', 'leghold']) {
    it(`${type}: support, palm contact and arm separation`, () => {
      const base = pose(type, 0);
      for (const t of samples) {
        const p = pose(type, t);
        assert.ok(p[1].ankle.y > 0.12, `${type}: working foot rests at ${p[1].ankle.y} at ${t}`);
        below(p[-1].ankle.distanceTo(base[-1].ankle), 1e-6, `${type}: support foot moves at ${t}`);
        below(p.hip.distanceTo(base.hip), 1e-6, `${type}: pelvis moves at ${t}`);
        for (const s of SIDES) {
          for (const joint of ['elbow', 'wrist', 'hand']) {
            const out = p[s][joint].x * s;
            assert.ok(out > 0.12, `${type}: ${joint} ${s} crosses the body (${out}) at ${t}`);
          }
        }
        const underThigh = p[1].knee.clone().add(new THREE.Vector3(0, -0.16, -0.16));
        below(p[1].hand.distanceTo(underThigh), 0.003, `${type}: palm leaves the thigh at ${t}`);
      }
      const lift = pose(type, 0.5)[1].knee.y - base[1].knee.y;
      assert.ok(lift > 0.2, `${type}: the arm lifts the knee ${lift}, needs more than 0.2`);
    });
  }

  it('the hold stays still while held', () => {
    const a = pose('leghold', 0.35)[1].wrist,
      b = pose('leghold', 0.75)[1].wrist;
    below(a.distanceTo(b), 1e-6, 'leghold: wrist moves during the hold');
  });
});

describe('transitions', () => {
  it('the working arm switches continuously between repetitions', () => {
    for (const type of ['legcurl', 'leghold', 'wrist']) {
      const before = pose(type, 0.99999),
        after = pose(type, 1);
      for (const s of SIDES) {
        below(before[s].wrist.distanceTo(after[s].wrist), 0.001, `${type}: wrist ${s} jumps`);
      }
    }
  });
});

describe('MOTIONS facts match behaviour', () => {
  for (const motion of motions) {
    const { alternates, hold } = MOTIONS[motion];

    it(`${motion}: alternates (${alternates}) iff consecutive repetitions differ`, () => {
      const move = largestMove(pose(motion, 0.5), pose(motion, 1.5));
      if (alternates) assert.ok(move > 0.1, `${motion}: repetitions differ by only ${move}`);
      else assert.equal(move, 0, `${motion}: repetitions differ by ${move}`);
    });

    it(`${motion}: hold (${hold}) iff it has hold timing`, () => {
      // A hold eases in by 0.28 of the repetition and stays at its peak until 0.82; a repetition
      // reaches its peak at 0.44 and leaves it at 0.58.
      const atPeak = samples.filter((t) => t < 1 && cycle(t, motion).amount === 1).length / 100;
      if (hold) {
        near(atPeak, 0.54, 0.011, `${motion}: share of the repetition at the peak`);
        assert.equal(repSeconds(motion), 8);
      } else {
        near(atPeak, 0.14, 0.011, `${motion}: share of the repetition at the peak`);
        assert.equal(repSeconds(motion), 6.8);
      }
    });

    it(`${motion}: each phase's seek point lies in that phase`, () => {
      for (let i = 0; i < 4; i++) {
        assert.equal(cycle(phaseStart(motion, i), motion).phase, i, `phaseStart(${i})`);
      }
    });

    it(`${motion}: the poster shows the ${hold ? 'hold' : 'movement near its peak'}`, () => {
      const { phase, amount } = cycle(posterTime(motion), motion);
      if (hold) {
        assert.equal(phase, 2, `${motion}: poster phase`);
      } else {
        assert.equal(phase, 1, `${motion}: poster phase`);
        assert.ok(amount > 0.95, `${motion}: poster amount ${amount}, needs more than 0.95`);
      }
    });
  }
});
