import * as T from '../dist/vendor/three.module.min.js';

// Intersect indexed source triangles with a plane at a chosen position along the axis.
export function section(data, axis, station) {
  const {P, I} = data;
  const distances = new Float64Array(P.length / 3);
  const v = new T.Vector3();
  for (let i = 0; i < distances.length; i++) distances[i] = v.fromArray(P, 3 * i).dot(axis) - station;
  const points = [];
  for (let i = 0; i < I.length; i += 3) {
    for (let edge = 0; edge < 3; edge++) {
      const a = I[i + edge], b = I[i + (edge + 1) % 3];
      if ((distances[a] < 0) === (distances[b] < 0)) continue;
      const t = distances[a] / (distances[a] - distances[b]);
      points.push(new T.Vector3().fromArray(P, 3 * a).lerp(v.fromArray(P, 3 * b), t));
    }
  }
  return points;
}

export function hull2d(points) {
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const turn = (a,b,c) => (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
  function half(ordered) {
    const h = [];
    for (const p of ordered) {
      while (h.length > 1 && turn(h[h.length - 2],h[h.length - 1],p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  }
  return half(sorted).concat(half(sorted.reverse()));
}

export function radiusAt(hull, angle) {
  const dx = Math.sin(angle), dy = Math.cos(angle);
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ex = b.x - a.x, ey = b.y - a.y, det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-12) continue;
    const t = (a.x * ey - a.y * ex) / det;
    const u = (a.x * dy - a.y * dx) / det;
    if (t >= 0 && u >= -1e-7 && u <= 1.0000001) return t;
  }
  throw Error('Could not locate the surface in the section');
}
