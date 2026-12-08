// Kinematics and timing of the movement demonstrations. This module owns the animation skeleton
// (`lengths` and the body constants below), the facts about each motion (MOTIONS), the repetition
// clock (cycle, phaseStart, repSeconds, posterTime) and pose(), which sketches a motion over a
// standing body and solves it into a skeleton with exact segment lengths. It knows nothing about
// meshes, bones or the rig's bind skeleton (anatomy.js), the camera, or the page.
import * as T from './vendor/three.module.min.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const SIDES = [-1, 1];

// ---------------------------------------------------------------- body

// The animation skeleton: the segment lengths solve() keeps exact in every pose. The rig's bind
// skeleton (anatomy.js rest joints) differs on purpose, and anatomy.js stretches each bone to the
// pose every frame: never derive one set of numbers from the other.
export const lengths = { upperArm: 0.57, forearm: 0.5, thigh: 0.86, shin: 0.8, spine: 1.12 };

// The upper trunk bends and twists about a point CHEST.pivot up the spine from the hip; the rest
// of the spine, CHEST.above, is the part that turns. pivot + above === lengths.spine exactly; both
// are literals because lengths.spine - pivot is 0.6700000000000002, not 0.67.
export const CHEST = Object.freeze({ pivot: 0.45, above: 0.67 });

const HIP_HALF_WIDTH = 0.16;
const SHOULDER_HALF_WIDTH = 0.39;
const HAND_LENGTH = 0.19; // wrist to the hand point
const NECK = 0.355; // shoulder line to the head point, along the spine

// Starting hip heights, as designed today: stand()'s bind stance at 1.78 (calf, toeraise, wrist and
// lateral start from it), the idle figure, squat, reverse and lunge at 1.76, and pistol at 1.74.
// Changing any of them moves the figure in the posters (npm run build:images).
const BIND_HIP_Y = 1.78;
const BIND_SHOULDER_Y = 2.97;
const STANDING_HIP_Y = 1.76;

/**
 * A pose of the animation skeleton, in model units: y is up and the standing figure faces +z.
 * Each side's joints are a Limb at p[-1] and p[1]. Side 1 is always the model's LEFT: +x when
 * standing. Supine sketches also draw side 1 at +x and solve() mirrors x, which puts the left side
 * at -x as it is when lying face up; in the side plank the left side is up.
 *
 * What solve() does with what a sketch writes: `hip` is kept; `shoulder` and each side's `hand` are
 * used only as directions; each `wrist` and `ankle` is an IK target and each `elbow` and `knee` a
 * bend hint; `head`, `neck` and each side's `hip` and `shoulder` are recomputed. spineBend,
 * chestTwist, footTilt, footAngles and handFront pass through unchanged.
 *
 * @typedef {object} Pose
 * @property {T.Vector3} hip Pelvis centre.
 * @property {T.Vector3} shoulder Centre of the shoulder line on the unbent spine, lengths.spine
 *   from the hip in the sketched direction. The trunk bend and twist leave it in place.
 * @property {T.Vector3} head NECK beyond the shoulder line along the spine, turned with the trunk.
 * @property {T.Vector3} [neck] Base of the neck: where the trunk bend and twist take `shoulder`,
 *   the top of the bent spine. Set only when spineBend or chestTwist is non-zero.
 * @property {number} [spineBend] Radians the upper trunk curls about the side axis at CHEST.pivot.
 * @property {number} [chestTwist] Radians the upper trunk turns about the spine at CHEST.pivot.
 * @property {number} [footTilt] Pitch of the feet in radians, for any side footAngles leaves out.
 * @property {Object<string, number[]>} footAngles Per side, a foot's Euler angles [x, y, z], from
 *   the motion's feet(); often empty.
 * @property {Object<string, T.Vector3>} [handFront] Per side, the direction the palm faces where it
 *   is not the body's front (the seated curls).
 */

/**
 * One side's joints. In a sketch, `wrist` and `ankle` are targets, `elbow` and `knee` bend hints
 * and `hand` only a direction from the wrist. solve() replaces them with the solved joints (the
 * hand HAND_LENGTH from the wrist) and sets `hip` and `shoulder` HIP_HALF_WIDTH and
 * SHOULDER_HALF_WIDTH from the spine toward this side.
 *
 * @typedef {object} Limb
 * @property {T.Vector3} hip
 * @property {T.Vector3} shoulder
 * @property {T.Vector3} elbow
 * @property {T.Vector3} wrist
 * @property {T.Vector3} hand
 * @property {T.Vector3} knee
 * @property {T.Vector3} ankle
 */

// ---------------------------------------------------------------- timing

// One repetition, in fractions of its length: Setup until `move`, Move until `peak`, Hold until
// `release`, then Return. A hold eases in quickly and stays; a repetition moves slowly both ways.
// The spans are literals because .28 - .12, 1 - .82 and 1 - .58 are not exactly .16, .18 and .42.
// `starts` are hand-picked seek points inside each phase, `seconds` is one repetition at normal
// speed, and `poster` is the moment the posters show.
const TIMING = {
  hold: {
    move: 0.12,
    peak: 0.28,
    release: 0.82,
    moveSpan: 0.16,
    returnSpan: 0.18,
    starts: [0.02, 0.22, 0.5, 0.92],
    seconds: 8,
    poster: 0.6,
  },
  rep: {
    move: 0.12,
    peak: 0.44,
    release: 0.58,
    moveSpan: 0.32,
    returnSpan: 0.42,
    starts: [0.02, 0.28, 0.5, 0.8],
    seconds: 6.8,
    poster: 0.42,
  },
};
const timing = (type) => (entry(type)?.hold ? TIMING.hold : TIMING.rep);

const smooth = (x) => {
  const v = T.MathUtils.clamp(x, 0, 1);
  return v * v * (3 - 2 * v);
};

/**
 * Where `time` (in repetitions; each whole repetition loops) falls within one repetition.
 * @param {number} time
 * @param {string} type A MOTIONS key; anything else has repetition timing.
 * @returns {{phase: number, amount: number, fraction: number}} The phase (0 Setup, 1 Move,
 *   2 Hold, 3 Return), the eased amount of movement (0 at rest, 1 at the peak) and the fraction
 *   of the repetition.
 */
export function cycle(time, type) {
  const t = ((time % 1) + 1) % 1,
    { move, peak, release, moveSpan, returnSpan } = timing(type);
  const phase = t < move ? 0 : t < peak ? 1 : t < release ? 2 : 3;
  const amount =
    t < move
      ? 0
      : t < peak
        ? smooth((t - move) / moveSpan)
        : t < release
          ? 1
          : 1 - smooth((t - release) / returnSpan);
  return { phase, amount, fraction: t };
}

/** The fraction of a repetition to seek to for phase `i` (0 Setup, 1 Move, 2 Hold, 3 Return). */
export function phaseStart(type, i) {
  return timing(type).starts[i];
}

/** Seconds one repetition of `type` lasts at normal speed. */
export function repSeconds(type) {
  return timing(type).seconds;
}

/** The fraction of a repetition the posters of `type` show. */
export function posterTime(type) {
  return timing(type).poster;
}

// ---------------------------------------------------------------- motions

// The bind stance every sketch starts from. solve() recomputes the head and each side's hip and
// shoulder, so they start at the origin.
function stand() {
  const p = { hip: V(0, BIND_HIP_Y, 0), shoulder: V(0, BIND_SHOULDER_Y, 0), head: V() };
  for (const s of SIDES) {
    p[s] = {
      hip: V(),
      shoulder: V(),
      elbow: V(s * 0.62, 2.35, 0),
      wrist: V(s * 0.71, 1.84, 0.025),
      hand: V(s * 0.74, 1.64, 0.035),
      knee: V(s * 0.19, 0.91, 0.025),
      ankle: V(s * 0.21, 0.14, 0),
    };
  }
  return p;
}

// The spine as a vector from the hip, leaning forward (toward +z) by `angle` from vertical.
const trunk = (angle) => V(0, Math.cos(angle), Math.sin(angle)).multiplyScalar(lengths.spine);

// Moves the trunk line and every limb point up by dy.
function raise(p, dy) {
  p.hip.y += dy;
  p.shoulder.y += dy;
  for (const s of SIDES) for (const v of Object.values(p[s])) v.y += dy;
}

// Leg curl and leg hold, seated on a chair. The side 1 palm follows the underside of the same
// thigh and lifts it. There is no across-body arm swap; a set ends before the user changes sides.
function seatedCurl(p, u) {
  p.hip.set(0, 1.02, 0);
  p.shoulder.copy(p.hip).add(trunk(0.72));
  for (const s of SIDES) {
    const a = p[s],
      theta = s === 1 ? 0.04 + 0.32 * u : -0.1165;
    a.knee.set(s * 0.16, 1.02 + lengths.thigh * Math.sin(theta), lengths.thigh * Math.cos(theta));
    a.ankle.copy(a.knee).add(V(0, -lengths.shin, 0));
    if (s === 1) {
      a.hand.copy(a.knee).add(V(0, -0.16, -0.16));
      a.wrist.copy(a.hand).add(V(0.18, -0.015, -0.059));
      a.elbow.set(0.55, 1.35, 0.35);
    } else {
      a.hand.copy(a.knee).add(V(-0.08, 0.16, -0.16));
      a.wrist.copy(a.hand).add(V(-0.18, 0.015, -0.059));
      a.elbow.set(-0.6, 1.38, 0.45);
    }
  }
  p.handFront = { 1: V(0, 1, 0), '-1': V(0, -1, 0) };
}

// Push-ups and plank: a straight body line rising at `alpha` from the knees (knee push-up) or the
// ankles; the hip sits a thigh (or thigh + shin, 1.66) along it.
function frontSupport(p, { onToes, alpha }) {
  const axis = V(0, Math.sin(alpha), Math.cos(alpha)),
    anchor = V(0, onToes ? 0.3 : 0.12, onToes ? -1.78 : -0.55);
  p.hip.copy(anchor).addScaledVector(axis, onToes ? 1.66 : 0.86);
  p.shoulder.copy(p.hip).addScaledVector(axis, lengths.spine);
  for (const s of SIDES) {
    const a = p[s];
    a.ankle.set(s * 0.18, onToes ? 0.3 : 0.44, onToes ? -1.78 : -1.27);
    a.knee.copy(anchor).add(V(s * 0.18, 0, 0));
  }
}

// Hands planted under the shoulders; the elbows flare as the body lowers.
function pushupArms(p, u) {
  for (const s of SIDES) {
    const a = p[s];
    a.wrist.set(s * 0.43, 0.1, 0.89);
    a.elbow.set(s * (0.48 + 0.12 * u), 0.35, 0.58);
    a.hand.set(s * 0.43, 0.085, 1.08);
  }
}

// Split squat (feet stay apart, side 1 in front) and forward lunge (the `lead` leg steps out from
// standing and back); `step` scales how far apart the feet are.
function staggered(p, u, { moving, lead }) {
  const step = moving ? u : 1;
  p.hip.set(
    0,
    (moving ? STANDING_HIP_Y : 1.48) - (moving ? 0.66 : 0.49) * u,
    moving ? 0.45 * u : 0.08,
  );
  p.shoulder.copy(p.hip).add(V(0, 1.12, 0.08));
  for (const s of SIDES) {
    const a = p[s],
      front = s === lead;
    a.ankle.set(
      s * 0.2,
      front ? 0.12 : 0.12 + 0.1 * step,
      front ? (moving ? 1.2 * u : 0.72) : moving ? 0 : -0.62,
    );
    a.knee.set(
      s * 0.2,
      front ? 0.87 - 0.1 * u : 0.84 - 0.59 * u,
      front ? (moving ? 1.25 * u : 0.85) : (moving ? 0.65 : -0.26) * step,
    );
    a.elbow.copy(p.shoulder).add(V(s * 0.4, -0.44, 0.15));
    a.wrist.copy(p.shoulder).add(V(s * 0.16, -0.4, 0.6));
    a.hand.copy(a.wrist).add(V(-s * 0.05, 0.02, 0.16));
  }
}

const noFeet = () => null;

// A MOTIONS entry; see MOTIONS for the fields.
function defineMotion({
  stance,
  hold = false,
  alternates = false,
  supine = false,
  onSide = false,
  mirrorsOddReps = false,
  feet = noFeet,
  sketch,
}) {
  return Object.freeze({ stance, hold, alternates, supine, onSide, mirrorsOddReps, feet, sketch });
}

/**
 * Every demonstrated motion, keyed by the `motion` of a movement in data.js. Frozen. 'stand' (the
 * idle figure between demonstrations) is not a motion and has no entry.
 *
 * Facts for the viewer and pages:
 * - `stance`: 'standing', 'seated' (on a chair) or 'floor'.
 * - `hold`: held still rather than repeated; sets the timing (cycle, phaseStart, repSeconds,
 *   posterTime).
 * - `alternates`: the working side changes every repetition.
 *
 * How pose() draws it:
 * - `sketch(p, u, side)` writes over stand() what solve() reads (see Pose). `u` is the eased amount
 *   (0 at rest, 1 at the peak); `side` is -1 on even repetitions and 1 on odd ones.
 * - `feet(s, u, side)` gives side s's foot Euler angles, or null to leave that foot to footTilt.
 * - `supine`: lying face up (solve() mirrors x); `onSide`: lying on side -1, side 1 up.
 * - `mirrorsOddReps`: odd repetitions are the mirror image of the solved pose, with a hand-over
 *   blend at the end of each repetition.
 */
export const MOTIONS = Object.freeze({
  squat: defineMotion({
    stance: 'standing',
    sketch(p, u) {
      p.hip.set(0, STANDING_HIP_Y - 0.62 * u, -0.4 * u);
      p.shoulder.copy(p.hip).add(trunk(0.08 + 0.36 * u));
      for (const s of SIDES) {
        const a = p[s];
        a.ankle.set(s * 0.3, 0.12, 0);
        a.knee.set(s * 0.28, 0.9 - 0.18 * u, 0.45 * u);
        a.wrist.copy(p.shoulder).add(V(s * 0.28, -0.16, 0.85));
        a.elbow.copy(p.shoulder).add(V(s * 0.4, -0.36, 0.4));
        a.hand.copy(a.wrist).add(V(0, 0, 0.18));
      }
    },
  }),
  lateral: defineMotion({
    stance: 'standing',
    alternates: true,
    sketch(p, u, side) {
      // Feet wide; the hips shift over the `side` foot, whose knee bends.
      const shift = side * u;
      p.hip.set(shift * 0.45, BIND_HIP_Y - u * 0.38, -0.23 * u);
      p.shoulder.set(shift * 0.42, BIND_SHOULDER_Y - u * 0.45, -0.03 * u);
      for (const s of SIDES) {
        const a = p[s],
          near = s === side;
        a.ankle.x = s * 0.78;
        a.knee.set(s * (near ? 0.69 : 0.52), 0.84 - u * (near ? 0.13 : 0), near ? 0.29 * u : 0);
        a.elbow.copy(p.shoulder).add(V(s * 0.46, -0.45, 0.27));
        a.wrist.copy(p.shoulder).add(V(s * 0.15, -0.45, 0.65));
        a.hand.copy(a.wrist).add(V(-s * 0.08, 0, 0.1));
      }
    },
  }),
  reverse: defineMotion({
    stance: 'standing',
    alternates: true,
    feet: (s, u, side) => (s === -side ? [0.8 * u, 0, 0] : null),
    sketch(p, u, side) {
      const back = -side; // the side whose leg steps back
      p.hip.set(0, STANDING_HIP_Y - 0.55 * u, -0.12 * u);
      p.shoulder.copy(p.hip).add(V(0, 1.12, 0.06));
      for (const s of SIDES) {
        const a = p[s],
          stepping = s === back;
        a.ankle.set(s * 0.2, 0.12 + (stepping ? 0.14 * u : 0), stepping ? -1.0 * u : 0.03);
        a.knee.set(
          s * 0.2,
          stepping ? 0.89 - 0.61 * u : 0.89 - 0.08 * u,
          stepping ? -0.5 * u : 0.4 * u,
        );
        a.elbow.copy(p.shoulder).add(V(s * 0.42, -0.4, 0.25));
        a.wrist.copy(p.shoulder).add(V(s * 0.16, -0.4, 0.63));
        a.hand.copy(a.wrist).add(V(-s * 0.04, 0.04, 0.16));
      }
    },
  }),
  pistol: defineMotion({
    stance: 'standing',
    feet: (s, u) => (s === -1 ? [-1.25 * u, 0, 0] : null),
    sketch(p, u) {
      // Squats on the side 1 leg while the side -1 leg swings forward, straight.
      p.hip.set(0.16, 1.74 - 1.0 * u, -0.43 * u);
      p.shoulder.copy(p.hip).add(trunk(0.1 + 0.58 * u));
      for (const s of SIDES) {
        const a = p[s];
        if (s === 1) {
          a.ankle.set(0.32, 0.12, 0);
          a.knee.set(0.32, 0.9 - 0.1 * u, 0.35 + 0.36 * u);
        } else {
          const theta = 0.13 + 1.24 * u;
          a.ankle.copy(p.hip).add(V(-0.16, -1.65 * Math.cos(theta), 1.65 * Math.sin(theta)));
          a.knee.copy(p.hip).add(V(-0.16, -0.86 * Math.cos(theta), 0.86 * Math.sin(theta)));
        }
        a.elbow.copy(p.shoulder).add(V(s * 0.39, -0.14, 0.55));
        a.wrist.copy(p.shoulder).add(V(s * 0.28, -0.18, 1.0));
        a.hand.copy(a.wrist).add(V(0, 0, 0.19));
      }
    },
  }),
  split: defineMotion({
    stance: 'standing',
    feet: (s) => (s === -1 ? [0.65, 0, 0] : null),
    sketch: (p, u) => staggered(p, u, { moving: false, lead: 1 }),
  }),
  lunge: defineMotion({
    stance: 'standing',
    alternates: true,
    feet: (s, u, side) => (s === side ? [0.65 * u, 0, 0] : null),
    sketch: (p, u, side) => staggered(p, u, { moving: true, lead: -side }),
  }),
  calf: defineMotion({
    stance: 'standing',
    sketch(p, u) {
      // Up on the toes: the body rises .18 then settles .08 (net .10, two steps to keep the exact
      // numbers).
      p.footTilt = 0.4 * u;
      raise(p, 0.18 * u);
      raise(p, -0.08 * u);
    },
  }),
  toeraise: defineMotion({
    stance: 'standing',
    sketch(p, u) {
      p.footTilt = -0.35 * u;
    },
  }),
  wrist: defineMotion({
    stance: 'standing',
    alternates: true,
    mirrorsOddReps: true,
    sketch(p, u) {
      // The side -1 wrist curls; the other hand rests across its fingers.
      const working = p[-1],
        resisting = p[1],
        forearmAngle = 1.1;
      working.elbow.set(-0.43, 2.38, 0.04);
      working.wrist
        .copy(working.elbow)
        .add(V(0, -Math.cos(forearmAngle) * 0.51, Math.sin(forearmAngle) * 0.51));
      working.hand.copy(working.wrist).add(V(0, 0.02 + u * 0.1, Math.sin(forearmAngle) * 0.16));
      resisting.elbow.set(0.36, 2.38, 0.25);
      resisting.wrist.copy(working.wrist).add(V(0.06, 0.06, 0.01));
      resisting.hand.copy(working.hand).add(V(0.04, 0.03, 0));
    },
  }),
  legcurl: defineMotion({ stance: 'seated', sketch: seatedCurl }),
  leghold: defineMotion({ stance: 'seated', hold: true, sketch: seatedCurl }),
  pushup: defineMotion({
    stance: 'floor',
    feet: () => [2.1, 0, 0],
    sketch(p, u) {
      frontSupport(p, { onToes: false, alpha: 0.56 - 0.24 * u });
      pushupArms(p, u);
    },
  }),
  fullpushup: defineMotion({
    stance: 'floor',
    feet: () => [1.2, 0, 0],
    sketch(p, u) {
      frontSupport(p, { onToes: true, alpha: 0.318 - 0.104 * u });
      pushupArms(p, u);
    },
  }),
  plank: defineMotion({
    stance: 'floor',
    hold: true,
    feet: () => [1.2, 0, 0],
    sketch(p) {
      // On the forearms.
      frontSupport(p, { onToes: true, alpha: Math.asin(0.39 / 2.78) });
      for (const s of SIDES) {
        const a = p[s];
        a.wrist.set(s * 0.39, 0.12, 1.5);
        a.elbow.set(s * 0.39, 0.12, 1.0);
        a.hand.set(s * 0.39, 0.12, 1.69);
      }
    },
  }),
  sideplank: defineMotion({
    stance: 'floor',
    hold: true,
    onSide: true,
    sketch(p) {
      // Isometric hold: grounded forearm and knees, with a straight shoulder–hip–knee line rising
      // at alpha from the side -1 knee. `leftward` points from side -1 to side 1 (up).
      const alpha = Math.atan(0.23 / 1.98) + Math.asin(0.57 / Math.hypot(1.98, 0.23)),
        up = V(0, Math.sin(alpha), Math.cos(alpha)),
        leftward = V(0, Math.cos(alpha), -Math.sin(alpha)),
        kneeLine = V(0, 0.12, -0.9);
      p.hip
        .copy(kneeLine)
        .addScaledVector(up, lengths.thigh)
        .addScaledVector(leftward, HIP_HALF_WIDTH);
      p.shoulder.copy(p.hip).addScaledVector(up, lengths.spine);
      for (const s of SIDES) {
        const a = p[s];
        a.shoulder.copy(p.shoulder).addScaledVector(leftward, s * SHOULDER_HALF_WIDTH);
        a.knee.copy(kneeLine).addScaledVector(leftward, (s + 1) * HIP_HALF_WIDTH);
        a.ankle.copy(a.knee).add(V(-0.8, 0, 0));
        if (s === -1) {
          a.elbow.copy(a.shoulder).add(V(0, -lengths.upperArm, 0));
          a.wrist.copy(a.elbow).add(V(lengths.forearm, 0, 0));
          a.hand.copy(a.wrist).add(V(HAND_LENGTH, 0, 0));
        } else {
          a.elbow.copy(a.shoulder).add(V(0.1, -0.22, -0.47));
          a.wrist
            .copy(p.hip)
            .addScaledVector(leftward, 0.22)
            .add(V(0.12, 0, 0));
          a.hand.copy(a.wrist).add(V(0, -0.08, -0.17));
        }
      }
    },
  }),
  birddog: defineMotion({
    stance: 'floor',
    alternates: true,
    feet: () => [Math.PI, 0, 0],
    sketch(p, u, side) {
      // On hands and knees: the `side` arm and the opposite leg reach out.
      p.hip.set(0, 0.98, -0.45);
      p.shoulder.set(0, 1.17, 0.654);
      for (const s of SIDES) {
        const a = p[s],
          arm = s === side ? u : 0,
          leg = s === -side ? u : 0;
        a.wrist.set(s * 0.39, 0.1 + 1.07 * arm, 0.654 + 1.065 * arm);
        a.elbow.set(s * 0.39, 0.62 + 0.55 * arm, 0.654 + 0.56 * arm);
        a.hand.copy(a.wrist).add(V(0, 0, 0.19));
        a.knee.set(s * 0.16, 0.12 + 0.72 * leg, -0.45 - 0.84 * leg);
        a.ankle.set(s * 0.16, 0.12 + 0.58 * leg, -1.25 - 0.84 * leg);
      }
    },
  }),
  pulldown: defineMotion({
    stance: 'floor',
    feet: () => [Math.PI, 0, 0],
    sketch(p, u) {
      // Lying face down, the arms draw back from overhead.
      p.hip.set(0, 0.27, -0.35);
      p.shoulder.set(0, 0.32, 0.8);
      for (const s of SIDES) {
        const a = p[s];
        a.elbow.set(s * (0.51 + 0.18 * u), 0.35, 1.35 - 0.7 * u);
        a.wrist.set(s * (0.38 + 0.32 * u), 0.38, 1.88 - 0.72 * u);
        a.hand.copy(a.wrist).add(V(0, 0, 0.18));
        a.knee.set(s * 0.2, 0.19, -1.16);
        a.ankle.set(s * 0.21, 0.14, -1.91);
      }
    },
  }),
  bridge: defineMotion({
    stance: 'floor',
    supine: true,
    feet: () => [0, Math.PI, 0],
    sketch(p, u) {
      // The shoulders stay down while the hips rise on a spine of fixed length.
      p.shoulder.set(0, 0.25, 0.77);
      p.hip.set(0, 0.25 + 0.38 * u, 0.77 - Math.sqrt(lengths.spine ** 2 - (0.38 * u) ** 2));
      for (const s of SIDES) {
        const a = p[s];
        a.elbow.set(s * 0.48, 0.16, 0.2);
        a.wrist.set(s * 0.5, 0.13, -0.3);
        a.hand.set(s * 0.5, 0.12, -0.48);
        a.ankle.set(s * 0.22, 0.12, -1.1);
        a.knee.set(s * 0.22, 0.92, -1.1);
      }
    },
  }),
  deadbug: defineMotion({
    stance: 'floor',
    supine: true,
    alternates: true,
    feet: () => [-Math.PI / 2, 0, 0],
    sketch(p, u, side) {
      // The `side` arm and the opposite leg lower and extend together.
      p.hip.set(0, 0.26, -0.38);
      p.shoulder.set(0, 0.25, 0.77);
      for (const s of SIDES) {
        const a = p[s],
          arm = s === side ? u : 0,
          leg = s === -side ? u : 0;
        a.elbow.set(s * 0.42, 0.83 - 0.36 * arm, 0.77 + 0.45 * arm);
        a.wrist.set(s * 0.42, 1.34 - 0.85 * arm, 0.77 + 0.95 * arm);
        a.hand.copy(a.wrist).add(V(0, 0.16 * (1 - arm), 0.17 * arm));
        a.knee.set(s * 0.2, 1.07 - 0.5 * leg, -0.4 - 0.65 * leg);
        a.ankle.set(s * 0.2, 1.08 - 0.85 * leg, -1.16 - 0.63 * leg);
      }
    },
  }),
  crunch: defineMotion({
    stance: 'floor',
    supine: true,
    feet: () => [0, Math.PI, 0],
    sketch(p, u) {
      // Knees bent, feet flat; the upper trunk curls up.
      p.hip.set(0, 0.24, -0.38);
      p.shoulder.set(0, 0.24, 0.74);
      p.spineBend = 0.32 * u;
      for (const s of SIDES) {
        const a = p[s];
        a.ankle.set(s * 0.21, 0.12, -1.13);
        a.knee.set(s * 0.21, 0.92, -1.05);
        a.elbow.set(s * 0.48, 0.37, 0.18);
        a.wrist.set(s * 0.2, 0.48, 0.44);
        a.hand.copy(a.wrist).add(V(-s * 0.12, 0, 0.1));
      }
    },
  }),
  legraise: defineMotion({
    stance: 'floor',
    supine: true,
    feet: () => [-Math.PI / 2, 0, 0],
    sketch(p, u) {
      // Both legs lift straight, theta above the floor.
      p.hip.set(0, 0.24, -0.38);
      p.shoulder.set(0, 0.24, 0.74);
      const theta = 0.3 + 1.24 * u;
      for (const s of SIDES) {
        const a = p[s];
        a.ankle.set(s * 0.16, 0.24 + 1.655 * Math.sin(theta), -0.38 - 1.655 * Math.cos(theta));
        a.knee.set(s * 0.16, 0.24 + 0.86 * Math.sin(theta) + 0.02, -0.38 - 0.86 * Math.cos(theta));
        a.elbow.set(s * 0.43, 0.15, 0.22);
        a.wrist.set(s * 0.45, 0.13, -0.27);
        a.hand.copy(a.wrist).add(V(0, 0, -0.19));
      }
    },
  }),
  twist: defineMotion({
    stance: 'floor',
    alternates: true,
    sketch(p, u, side) {
      // Seated and leaning back; the upper trunk turns one way, then the other.
      p.hip.set(0, 0.23, -0.35);
      p.shoulder.copy(p.hip).add(V(0, 1.04, -0.416));
      p.chestTwist = -side * 0.45 * u;
      for (const s of SIDES) {
        const a = p[s];
        a.ankle.set(s * 0.22, 0.12, 0.93);
        a.knee.set(s * 0.22, 0.78, 0.28);
        a.elbow.copy(p.shoulder).add(V(s * 0.39, -0.38, 0.31));
        a.wrist.copy(p.shoulder).add(V(s * 0.1, -0.28, 0.7));
        a.hand.copy(a.wrist).add(V(-s * 0.08, 0, 0.1));
      }
    },
  }),
});

// The entry of a motion type; undefined for 'stand' and unknown types (inherited keys included).
// hasOwnProperty rather than Object.hasOwn keeps the module within the ES2020 the rest of the
// 3D path needs.
const entry = (type) =>
  Object.prototype.hasOwnProperty.call(MOTIONS, type) ? MOTIONS[type] : undefined;

// ---------------------------------------------------------------- solver

// Analytic two-bone IK: the middle joint and the end of a limb of segments a and b reaching from
// `start` toward `target`, with both lengths exact. The hint chooses a physiological bend
// direction; unreachable targets are clamped.
function solveLimb(start, target, hint, a, b) {
  const axis = target.clone().sub(start),
    d = T.MathUtils.clamp(axis.length(), Math.abs(a - b) + 0.00001, a + b - 0.00001);
  axis.normalize();
  const end = start.clone().addScaledVector(axis, d),
    along = (a * a - b * b + d * d) / (2 * d);
  let bend = hint.clone().sub(start);
  bend.addScaledVector(axis, -bend.dot(axis));
  if (bend.lengthSq() < 1e-8) {
    bend = V(0, 0, 1).addScaledVector(axis, -axis.z);
    if (bend.lengthSq() < 1e-8) bend = V(1, 0, 0).addScaledVector(axis, -axis.x);
  }
  bend.normalize();
  const out = Math.sqrt(Math.max(0, a * a - along * along));
  return { joint: start.clone().addScaledVector(axis, along).addScaledVector(bend, out), end };
}

// Turns a sketch into a valid body (see Pose): mirrors supine sketches, sets the spine to its
// length and the head on it, places each side's hip and shoulder, solves the arms and legs, then
// bends and twists the upper trunk (head, shoulders and arms) about CHEST.pivot.
function solve(p, { supine = false, onSide = false } = {}) {
  if (supine) for (const s of SIDES) for (const v of Object.values(p[s])) v.x *= -1;
  const up = p.shoulder.clone().sub(p.hip).normalize();
  p.shoulder.copy(p.hip).addScaledVector(up, lengths.spine);
  p.head.copy(p.shoulder).addScaledVector(up, NECK);
  // From side -1 to side 1, square to the spine.
  const leftward = onSide ? V(0, 1, 0) : V(supine ? -1 : 1, 0, 0);
  leftward.addScaledVector(up, -leftward.dot(up)).normalize();
  for (const s of SIDES) {
    const a = p[s];
    a.hip.copy(p.hip).addScaledVector(leftward, s * HIP_HALF_WIDTH);
    a.shoulder.copy(p.shoulder).addScaledVector(leftward, s * SHOULDER_HALF_WIDTH);
    const handDir = a.hand.clone().sub(a.wrist).normalize(),
      arm = solveLimb(a.shoulder, a.wrist, a.elbow, lengths.upperArm, lengths.forearm);
    a.elbow.copy(arm.joint);
    a.wrist.copy(arm.end);
    a.hand.copy(a.wrist).addScaledVector(handDir, HAND_LENGTH);
    const leg = solveLimb(a.hip, a.ankle, a.knee, lengths.thigh, lengths.shin);
    a.knee.copy(leg.joint);
    a.ankle.copy(leg.end);
  }
  if (p.spineBend || p.chestTwist) {
    // p.shoulder stays on the unbent axis, so the spine keeps its length and its direction (`up`);
    // neck is where the bend and twist take it.
    const pivot = p.hip.clone().addScaledVector(up, CHEST.pivot),
      q = new T.Quaternion().setFromAxisAngle(leftward, p.spineBend || 0),
      twist = new T.Quaternion().setFromAxisAngle(up, p.chestTwist || 0);
    q.premultiply(twist);
    const rotate = (v) => v.sub(pivot).applyQuaternion(q).add(pivot);
    p.neck = rotate(p.shoulder.clone());
    rotate(p.head);
    for (const s of SIDES) {
      for (const key of ['shoulder', 'elbow', 'wrist', 'hand']) rotate(p[s][key]);
    }
  }
}

// The mirror image of a solved pose: the sides swap and x flips, so the other arm does the work.
function mirror(p) {
  [p[-1], p[1]] = [p[1], p[-1]];
  for (const s of SIDES) for (const v of Object.values(p[s])) v.x *= -1;
}

// ---------------------------------------------------------------- pose

// pose() without the hand-over blend.
function solvedPose(type, time) {
  const motion = entry(type),
    { amount: u } = cycle(time, type),
    side = Math.floor(time) % 2 ? 1 : -1;
  const p = stand();
  // The idle figure stands a little lower than the bind stance; unknown types keep the latter.
  if (type === 'stand') p.hip.y = STANDING_HIP_Y;
  motion?.sketch(p, u, side);
  p.footAngles = {};
  for (const s of SIDES) {
    const angles = motion?.feet(s, u, side);
    if (angles) p.footAngles[s] = angles;
  }
  solve(p, motion);
  if (motion?.mirrorsOddReps && side === 1) mirror(p);
  return p;
}

/**
 * The pose of a motion at `time`, in repetitions (each whole repetition loops; time 0 is the
 * start of the first one). A new object every call.
 * @param {string} [type] A MOTIONS key, or 'stand' for the idle figure. Unknown types give the
 *   bind stance.
 * @param {number} [time]
 * @returns {Pose}
 */
export function pose(type = 'stand', time = 0) {
  const p = solvedPose(type, time),
    { fraction } = cycle(time, type);
  // A mirrored motion swaps arms between repetitions: over the last 12% of one, blend the arms
  // toward the next repetition's start so the swap is continuous.
  if (entry(type)?.mirrorsOddReps && fraction > 0.88) {
    const next = solvedPose(type, Math.floor(time) + 1),
      mix = smooth((fraction - 0.88) / 0.12);
    for (const s of SIDES) {
      const a = p[s],
        b = next[s],
        target = a.wrist.clone().lerp(b.wrist, mix),
        hint = a.elbow.clone().lerp(b.elbow, mix),
        direction = a.hand.clone().sub(a.wrist).lerp(b.hand.clone().sub(b.wrist), mix).normalize(),
        arm = solveLimb(a.shoulder, target, hint, lengths.upperArm, lengths.forearm);
      a.elbow.copy(arm.joint);
      a.wrist.copy(arm.end);
      a.hand.copy(a.wrist).addScaledVector(direction, HAND_LENGTH);
    }
  }
  return p;
}

/** The angle at b between the directions to a and c, in whole degrees. */
export function jointAngle(a, b, c) {
  const ab = a.clone().sub(b).normalize(),
    cb = c.clone().sub(b).normalize();
  return Math.round(T.MathUtils.radToDeg(Math.acos(T.MathUtils.clamp(ab.dot(cb), -1, 1))));
}
