// Fit A2 and A4 arches to the digital flexors and phalanges of this specimen.
// The wall and entheses follow Coronel et al. (doi:10.1093/rheumatology/kead614).
// The free margins follow De Las Heras et al. (doi:10.1111/joa.14031).
// Geometry is an authored reconstruction. One atlas unit represents 0.5 m.
import * as T from '../dist/vendor/three.module.min.js';

// Intersect indexed source triangles with a plane perpendicular to the finger.
function section(data, axis, station) {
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

function hull2d(points) {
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

function radiusAt(hull, angle) {
  const dx = Math.sin(angle), dy = Math.cos(angle);
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const ex = b.x - a.x, ey = b.y - a.y, det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-12) continue;
    const t = (a.x * ey - a.y * ex) / det;
    const u = (a.x * dy - a.y * dx) / det;
    if (t >= 0 && u >= -1e-7 && u <= 1.0000001) return t;
  }
  throw Error('Could not fit digital sheath to cross-section');
}

function pulley(bone, flexors, a2, axis) {
  const points = bone.data.P;
  const v = new T.Vector3();
  axis = axis.clone();
  if (axis.y > 0) axis.negate();
  const across = axis.clone().cross(new T.Vector3(0, 0, 1)).normalize();
  const volar = across.clone().cross(axis).normalize();
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    const t = v.fromArray(points, i).dot(axis);
    lo = Math.min(lo,t); hi = Math.max(hi,t);
  }
  const length = hi - lo;
  const middle = lo + length * (a2 ? .38 : .52);
  const width = length * (a2 ? .37 : .255);
  // Sample the finished render mesh so simplification of a thin tendon does
  // not push its visible surface through a wall fitted to the original mesh.
  function contourAt(station) {
    const boneSlice = section(bone.data, axis, station);
    const center = new T.Box3().setFromPoints(boneSlice).getCenter(new T.Vector3());
    center.addScaledVector(axis, station - center.dot(axis));
    const project = point => {
      const d = point.clone().sub(center);
      return new T.Vector2(d.dot(across), d.dot(volar));
    };
    const cortex = boneSlice.map(project);
    const boneHull = hull2d(cortex);
    const halfWidth = Math.max(...cortex.map(p => Math.abs(p.x)));
    const nearby = flexors.flatMap(s => section(s.data, axis, station).map(project))
      .filter(p => Math.abs(p.x) < halfWidth + .004 && p.y > 0 && p.y < .032);
    if (!nearby.length) throw Error('Missing flexor cross-section at '+bone.name);
    return {center, boneHull, tunnel:hull2d(cortex.concat(nearby))};
  }
  const stations = 12, angles = 32, stride = angles + 1;
  const sections = Array.from({length:25}, (_,i) => contourAt(middle + width * (i / 24 * 1.3 - .65)));
  const P = [], I = [], C = [], UV = [], lips = [[],[]];
  const addVertex = (position, u, t, shade) => {
    const index = P.length / 3;
    P.push(...position.toArray());
    C.push(shade,1,0);
    // Leave room for the proximal lip while keeping the UVs quantizable.
    UV.push(u+.001,t);
    return index;
  };
  for (let row = 0; row <= stations; row++) {
    const u = row / stations;
    for (let j = 0; j <= angles; j++) {
      const t = j / angles, angle = (2*t - 1) * 1.72;
      // A2 has a vaulted proximal opening and a near-orthogonal distal edge.
      // A4 has a smaller proximal arch and can end in an oblique margin.
      const lateral = Math.sin(angle);
      const proximalMargin = (a2 ? .22 : .12) * lateral*lateral;
      const distalMargin = a2 ? 0 : lateral * bone.side * .10;
      const along = u + T.MathUtils.lerp(proximalMargin,distalMargin,u);
      const sample = (along+.15) / 1.3 * 24;
      const loSection = Math.floor(sample), mix = sample-loSection;
      const left = sections[loSection], right = sections[loSection+1];
      const center = left.center.clone().lerp(right.center,mix);
      // The outer wall follows the convex envelope of the tendon slips. Its
      // sides descend to the lateral and medial ridges of the phalanx.
      const attachment = T.MathUtils.smoothstep(Math.abs(angle),1.25,1.72);
      const interpolateRadius = key => T.MathUtils.lerp(radiusAt(left[key],angle),radiusAt(right[key],angle),mix);
      const base = T.MathUtils.lerp(interpolateRadius('tunnel')+.00036,interpolateRadius('boneHull')-.00024,attachment);
      const distalLip = a2 ? 1 + .23 * T.MathUtils.smoothstep(u,.76,1) : 1;
      const thickness = (a2 ? .00115 : .00091) * (1 - .7 * attachment) * distalLip;
      const dir = across.clone().multiplyScalar(Math.sin(angle)).addScaledVector(volar,Math.cos(angle));
      const shade = .97-.08*attachment;
      for (const radius of [base + thickness,base]) {
        addVertex(center.clone().addScaledVector(dir,radius),width*along,t,shade);
      }
      if (row === 0 || row === stations) {
        const edge = row === 0 ? 0 : 1;
        const shift = (edge === 0 ? -.5 : .5)*thickness;
        const position = center.clone().addScaledVector(dir,base + .5*thickness).addScaledVector(axis,shift);
        lips[edge].push({position,u:width*along+shift,t,shade});
      }
    }
  }
  const rim = lips.map(lip => lip.map(v => addVertex(v.position,v.u,v.t,v.shade)));
  const quad = (a,b,c,d) => I.push(a,b,c,a,c,d);
  for (let row = 0; row < stations; row++) {
    for (let col = 0; col < angles; col++) {
      const a = (row*stride+col)*2, b = a+2, c = b+stride*2, d = a+stride*2;
      quad(a,b,c,d); quad(d+1,c+1,b+1,a+1);
      if (row===0) {
        const e=rim[0][col], f=rim[0][col+1];
        quad(b,a,e,f); quad(f,e,a+1,b+1);
        if (col===0) I.push(a,a+1,e);
        if (col===angles-1) I.push(b,f,b+1);
      }
      if (row===stations-1) {
        const e=rim[1][col], f=rim[1][col+1];
        quad(d,c,f,e); quad(e,f,c+1,d+1);
        if (col===0) I.push(d,e,d+1);
        if (col===angles-1) I.push(c,c+1,f);
      }
      if (col===0) quad(a,d,d+1,a+1);
      if (col===angles-1) quad(c,b,b+1,c+1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(P,3)); geo.setIndex(I); geo.computeVertexNormals();
  return {P:geo.attributes.position.array,N:geo.attributes.normal.array,C:Float32Array.from(C),UV:Float32Array.from(UV),I:Uint32Array.from(I)};
}

export function buildHandPulleys(structures, localAxes) {
  const bands = [];
  const digits = ['index','middle','ring','little'];
  for (const side of [-1,1]) {
    const sideName = side === 1 ? 'left' : 'right';
    const flexors = structures.filter(s => s.side===side && /flexor digitorum (profundus|superficialis)/i.test(s.name));
    for (const digit of digits) for (const level of ['Proximal','Middle']) {
      const name = level+' phalanx of '+sideName+' '+digit+' finger';
      const bone = structures.find(s=>s.name===name);
      if (!bone) throw Error('Missing hand landmark: '+name);
      const a2 = level==='Proximal';
      bands.push({side, name:sideName+' '+digit+' '+(a2?'A2':'A4'), data:pulley(bone,flexors,a2,localAxes(bone.data.P).long)});
    }
  }
  return bands;
}
