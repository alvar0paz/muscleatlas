// A separate shoulder sheet for each of the three named Écorché portions.
// Sakoma et al., Fig. 3: https://doi.org/10.1111/j.1469-7580.2010.01325.x
// Origin/end tendon dissections: https://doi.org/10.1111/j.1469-7580.2008.01000.x
import {Box3, MathUtils, Vector3} from '../dist/vendor/three.module.min.js';
import {section} from './anatomy-sections.mjs';

const portions = {
  clavicular: {code: 94, transverse: [-.8, -.25, .8], proximalSpread: .018},
  acromial:   {code: 95, transverse: [0, 0, 1],       proximalSpread: .014},
  spinal:     {code: 96, transverse: [-.36, -.6, -.5], proximalSpread: .025}
};

function centroid(points) {
  const sum = new Vector3();
  for (const p of points) sum.add(p);
  return sum.multiplyScalar(1 / points.length);
}

// Five measured cross-sections give smooth envelope and midline estimates.
// Bernstein averaging keeps the fit inside the measured envelope.
function profile(stations, t, key) {
  const u = 1 - t;
  return stations[0][key] * u ** 4 + 4 * stations[1][key] * u ** 3 * t +
    6 * stations[2][key] * u * u * t * t + 4 * stations[3][key] * u * t ** 3 +
    stations[4][key] * t ** 4;
}

export function deltoidFibers(s) {
  const match = /^(clavicular|acromial|spinal) part of (?:left|right) deltoid$/i.exec(s.name);
  if (!match) return null;
  const portion = portions[match[1].toLowerCase()];
  const {P, C} = s.data;
  const bounds = s.bounds ?? new Box3().setFromArray(P);
  const bellyY = (bounds.max.y + bounds.min.y) / 2;
  const origins = [], insertions = [];
  for (let k = 0; k < P.length; k += 3) {
    // In this source the G:R ratio on the painted attachment footprints is
    // above .35. The exposed red belly is typically between .10 and .13.
    if (C[k + 1] <= .35 * C[k]) continue;
    const point = new Vector3().fromArray(P, k);
    (point.y > bellyY ? origins : insertions).push(point);
  }
  if (!origins.length || !insertions.length) throw Error('Missing deltoid attachment in ' + s.name);
  const tip = centroid(insertions);
  const along = centroid(origins).sub(tip).normalize();
  // Tangents across the anterior, lateral and posterior shoulder surfaces.
  // Mirror in atlas X and project off the individual origin-to-insertion line.
  const across = new Vector3(...portion.transverse);
  across.x *= s.side;
  across.addScaledVector(along, -across.dot(along)).normalize();
  const point = new Vector3();
  let low = Infinity, high = -Infinity;
  for (let k = 0; k < P.length; k += 3) {
    const a = point.fromArray(P, k).dot(along);
    low = Math.min(low, a);
    high = Math.max(high, a);
  }
  const length = high - low;
  const stations = [.035, .265, .50, .735, .965].map(fraction => {
    const slice = section(s.data, along, low + fraction * length);
    const cross = slice.map(p => p.sub(tip).dot(across));
    const min = Math.min(...cross), max = Math.max(...cross);
    return {center: (min + max) / 2, width: max - min};
  });
  const bellyWidth = stations[2].width;

  function coordinates(positions) {
    const uv = new Float32Array(positions.length / 3 * 2);
    for (let k = 0, j = 0; k < positions.length; k += 3, j += 2) {
      point.fromArray(positions, k);
      const a = point.dot(along) - low;
      const t = MathUtils.clamp((a / length - .035) / .93, 0, 1);
      const width = profile(stations, t, 'width');
      const center = profile(stations, t, 'center');
      point.sub(tip);
      // Partial convergence preserves finite fascicle width near the tendon.
      // The asymmetric envelope follows the rounded superior shoulder.
      const scale = .46 + .54 * bellyWidth / Math.max(width, .32 * bellyWidth);
      uv[j] = .15 + (point.dot(across) - center) * scale;
      uv[j + 1] = .5 * (.74 * a + .26 * point.length());
    }
    return uv;
  }

  function footprint(points, x, y, z, reach, spread) {
    let min = Infinity;
    for (const p of points) {
      const dx = x - p.x, dy = y - p.y, dz = z - p.z;
      const longitudinal = dx * along.x + dy * along.y + dz * along.z;
      const transverse2 = Math.max(0, dx * dx + dy * dy + dz * dz - longitudinal ** 2);
      const d = longitudinal ** 2 / reach ** 2 + transverse2 / spread ** 2;
      min = Math.min(min, d);
    }
    return 1 - MathUtils.smoothstep(Math.sqrt(min), .08, 1);
  }

  function mask(x, y, z) {
    // Narrow pale transitions extend from the measured footprints. Internal
    // end-tendon blades influence direction and do not add an external seam.
    return Math.max(
      .43 * footprint(origins, x, y, z, portion.proximalSpread * 1.45, portion.proximalSpread),
      .65 * footprint(insertions, x, y, z, .043, .014)
    );
  }
  return {code: portion.code, coordinates, mask};
}
