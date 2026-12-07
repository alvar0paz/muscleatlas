// Reconstruct the superficial band of the superior extensor retinaculum.
// Its attachments and relationship to the anterior compartment follow the
// cadaveric MRI/dissection studies in PMID 16861505 and 17377003.
import * as T from '../dist/vendor/three.module.min.js';
import {section, hull2d, radiusAt} from './anatomy-sections.mjs';

const up = new T.Vector3(0, 1, 0);
const anteriorCompartment = /tibialis anterior|extensor digitorum longus|extensor hallucis longus|fibularis tertius/i;

// End the band on the anteromedial tibial border and lateral fibular crest.
// The envelope between them bridges the extensor tendons in each axial slice.
function crossSection(tibia, fibula, tendons, side, y) {
  const slice = structure => section(structure.data, up, y)
    .map(p => new T.Vector2(side * p.x, p.z));
  const tib = slice(tibia), fib = slice(fibula);
  if (!tib.length || !fib.length) throw Error('Missing bone at ankle band');
  const middleOf = points => new T.Box2().setFromPoints(points).getCenter(new T.Vector2());
  const center = middleOf(tib).lerp(middleOf(fib), .48);
  const outer = hull2d(tib.concat(fib, ...tendons.map(slice)).map(p => p.clone().sub(center)));
  function attachment(points, dx, dz) {
    const support = p => dx * p.x + dz * p.y;
    const p = points.reduce((a, b) => support(a) > support(b) ? a : b).clone().sub(center);
    return Math.atan2(p.x, p.y);
  }
  return {center, outer, medial:attachment(tib, -.80, .60), lateral:attachment(fib, .96, .28)};
}

function fitBand(side, tibia, fibula, tendons) {
  const medialY = tibia.bounds.min.y + .026;
  const lateralY = fibula.bounds.min.y + .085;
  const minY = Math.min(medialY, lateralY) - .004;
  const maxY = Math.max(medialY, lateralY) + .069;
  const sections = Array.from({length:25}, (_, i) =>
    crossSection(tibia, fibula, tendons, side, T.MathUtils.lerp(minY, maxY, i / 24)));

  // Each row follows a different anatomical section, so the side view keeps
  // the taper of the tibia and the front view retains the tendon relief.
  const rows = 16, cols = 44, positions = [], indices = [], colors = [], uvs = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const u = c / cols, v = r / rows, arch = Math.sin(Math.PI * u);
    const width = T.MathUtils.lerp(.049, .057, u) - .010 * arch;
    const distal = T.MathUtils.lerp(medialY, lateralY, u) + .0018 * Math.sin(2 * Math.PI * u);
    const y = distal + v * width + .0025 * arch * (1 - v);
    const station = (y - minY) / (maxY - minY) * (sections.length - 1);
    const j = Math.floor(station), blend = station - j;
    const sectionPoint = s => {
      const theta = T.MathUtils.lerp(s.medial, s.lateral, u);
      const outward = new T.Vector2(Math.sin(theta), Math.cos(theta));
      const radius = radiusAt(s.outer, theta);
      return {p:s.center.clone().addScaledVector(outward, radius), outward};
    };
    const a = sectionPoint(sections[j]), b = sectionPoint(sections[j + 1]);
    const boneEdge = T.MathUtils.smoothstep(Math.min(u, 1 - u), 0, .075);
    const lip = T.MathUtils.smoothstep(Math.min(v, 1 - v), 0, .14);
    const p = a.p.lerp(b.p, blend);
    const normal = a.outward.lerp(b.outward, blend).normalize();
    const thickness = (.00125 + .00030 * arch) * (.63 + .37 * lip);
    const clearance = .00033 * boneEdge - .00062 * (1 - boneEdge);
    for (const offset of [clearance + thickness, clearance]) {
      positions.push(side * (p.x + normal.x * offset), y, p.y + normal.y * offset);
      colors.push(.93 + .05 * boneEdge, 1, 0);
      uvs.push(width * v, u);
    }
  }
  function quad(a, b, c, d) {
    if (side > 0) indices.push(a,b,c,a,c,d);
    else indices.push(a,c,b,a,d,c);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = 2 * (r * (cols + 1) + c), b = a + 2;
    const d = a + 2 * (cols + 1), e = d + 2;
    quad(a,b,e,d); quad(d+1,e+1,b+1,a+1);
    if (r === 0) quad(b,a,a+1,b+1);
    if (r === rows-1) quad(d,e,e+1,d+1);
    if (c === 0) quad(a,d,d+1,a+1);
    if (c === cols-1) quad(e,b,b+1,e+1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return {P:geo.attributes.position.array, N:geo.attributes.normal.array,
    C:Float32Array.from(colors), UV:Float32Array.from(uvs), I:Uint32Array.from(indices)};
}

export function buildAnkleRetinacula(structures) {
  return [-1,1].map(side => {
    const leg = structures.filter(s => s.side === side);
    const tibia = leg.find(s => /^(left|right) tibia$/i.test(s.name));
    const fibula = leg.find(s => /^(left|right) fibula$/i.test(s.name));
    const tendons = leg.filter(s => anteriorCompartment.test(s.name));
    if (!tibia || !fibula || tendons.length < 4) throw Error('Missing anterior ankle landmarks');
    return {side, data:fitBand(side,tibia,fibula,tendons)};
  });
}
