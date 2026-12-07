// Reconstruct the central plantar aponeurosis on the sole of each foot.
// The five rays, proximal width and thickness gradient follow Chen et al.,
// doi:10.1371/journal.pone.0084347. All lengths below are atlas units (0.5 m).
import * as T from '../dist/vendor/three.module.min.js';

const lerp = T.MathUtils.lerp;
const smooth = t => t * t * (3 - 2 * t);
const digits = ['big', 'second', 'third', 'fourth', 'little'];
const bundleLengths = [.29, .30, .28, .25, .27];
const bundleWidths = [.26, .25, .23, .19, .17];
const bundleThickness = [.00252, .00208, .00182, .00168, .00144];

function lowestPoint({P}) {
  let best = 0;
  for (let i = 3; i < P.length; i += 3) if (P[i + 1] < P[best + 1]) best = i;
  return new T.Vector3().fromArray(P, best);
}

// Sample the centre of the first cross-section of each proximal phalanx.
// The interval averages the proximal articular surface rather than a single
// posterior vertex, where one collateral margin may extend farther back.
function phalanxBase({P}, axis) {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < P.length; i += 3) {
    const t = P[i] * axis.x + P[i + 2] * axis.y;
    min = Math.min(min, t); max = Math.max(max, t);
  }
  const box = new T.Box3();
  const point = new T.Vector3();
  for (let i = 0; i < P.length; i += 3) {
    if (P[i] * axis.x + P[i + 2] * axis.y <= lerp(min, max, .16)) {
      box.expandByPoint(point.fromArray(P, i));
    }
  }
  return box.getCenter(new T.Vector3());
}

// The actual lower triangle, without the tension envelope used between bones.
// Contact points use the reduced render mesh so the two surfaces meet in the GLB.
function plantarSurface({P,I}, x, z) {
  let y = Infinity;
  for (let i=0; i<I.length; i+=3) {
    const a=3*I[i], b=3*I[i+1], c=3*I[i+2];
    const ux=P[b]-P[a], uz=P[b+2]-P[a+2], vx=P[c]-P[a], vz=P[c+2]-P[a+2];
    const det=ux*vz-uz*vx;
    if (Math.abs(det)<1e-12) continue;
    const u=((x-P[a])*vz-(z-P[a+2])*vx)/det, v=(ux*(z-P[a+2])-uz*(x-P[a]))/det;
    if (u>=0 && v>=0 && u+v<=1) y=Math.min(y,P[a+1]+u*(P[b+1]-P[a+1])+v*(P[c+1]-P[a+1]));
  }
  return y;
}

// Rasterize the undersides of the actual rendered tissues in X/Z. The shallow
// slope-limited envelope bridges recesses between flexor slips, like a taut
// sheet resting on their plantar surfaces. It is independent of mesh density.
function plantarEnvelope(structures) {
  const step = .0015;
  const extent = new T.Box3();
  for (const s of structures) extent.union(s.bounds);
  const x0 = extent.min.x - .005, z0 = extent.min.z - .005;
  const nx = Math.ceil((extent.max.x + .005 - x0) / step) + 1;
  const nz = Math.ceil((extent.max.z + .005 - z0) / step) + 1;
  const grid = new Float32Array(nx * nz).fill(Infinity);
  for (const {data:{P, I}} of structures) {
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      if (Math.min(P[a+1], P[b+1], P[c+1]) > .13) continue;
      const ax = (P[a] - x0) / step, az = (P[a+2] - z0) / step;
      const bx = (P[b] - P[a]) / step, bz = (P[b+2] - P[a+2]) / step;
      const cx = (P[c] - P[a]) / step, cz = (P[c+2] - P[a+2]) / step;
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-8) continue;
      const xmin = Math.ceil(ax + Math.min(0, bx, cx)), xmax = Math.floor(ax + Math.max(0, bx, cx));
      const zmin = Math.ceil(az + Math.min(0, bz, cz)), zmax = Math.floor(az + Math.max(0, bz, cz));
      for (let z = zmin; z <= zmax; z++) for (let x = xmin; x <= xmax; x++) {
        const u = ((x-ax)*cz - (z-az)*cx) / det, v = (bx*(z-az) - bz*(x-ax)) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const y = P[a+1] + u * (P[b+1] - P[a+1]) + v * (P[c+1] - P[a+1]);
        const cell = z * nx + x;
        grid[cell] = Math.min(grid[cell], y);
      }
    }
  }
  // Retain the immediate muscle contour along the sides of the cord. A
  // shallow global slope bound makes the boundary hover over the curved sole.
  const slope = 1.35 * step, diagonal = Math.SQRT2 * slope;
  for (const sign of [1, -1]) {
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const cell = (sign === 1 ? j : nz - 1 - j) * nx + (sign === 1 ? i : nx - 1 - i);
      const prev = cell - sign * nx;
      grid[cell] = Math.min(grid[cell], grid[cell - sign] + slope, grid[prev] + slope,
        grid[prev - 1] + diagonal, grid[prev + 1] + diagonal);
    }
  }
  function at(x, z) {
    const gx = (x - x0) / step, gz = (z - z0) / step;
    const i = Math.floor(gx), j = Math.floor(gz), k = j * nx + i;
    return lerp(lerp(grid[k], grid[k+1], gx-i), lerp(grid[k+nx], grid[k+nx+1], gx-i), gz-j);
  }
  return (x, z) => {
    // Average across a small footprint, retaining clearance over narrow prominences.
    const mid = at(x,z), r = .003;
    return Math.min(mid, (4*mid+at(x-r,z)+at(x+r,z)+at(x,z-r)+at(x,z+r))/8);
  };
}

function buildCentralSheet(structures, side) {
  const sideName = side > 0 ? 'left' : 'right';
  const structure = name => {
    const found = structures.find(s => s.name.toLowerCase() === name);
    if (!found) throw Error('Missing plantar landmark: ' + name);
    return found;
  };
  const heel = structure(sideName + ' calcaneus');
  const origin = lowestPoint(heel.data);
  const bones = digits.map(d => structure('proximal phalanx of ' + sideName + ' ' + d + ' toe'));
  const second = bones[1].bounds.getCenter(new T.Vector3());
  const axis = new T.Vector2(second.x - origin.x, second.z - origin.z).normalize();
  const lateral = new T.Vector2(axis.y * side, -axis.x * side);
  const world = (s, w) => new T.Vector2(origin.x + axis.x*s + lateral.x*w, origin.z + axis.y*s + lateral.y*w);
  const local = p => {
    const d = new T.Vector2(p.x - origin.x, p.z - origin.z);
    return {s:d.dot(axis), w:d.dot(lateral)};
  };
  const toes = bones.map(b => local(phalanxBase(b.data, axis)));
  const length = toes[1].s;
  const scale = length / .2929;
  const heelWidth = .0309 * scale, fanWidth = .0537 * scale;
  // The central cord covers flexor digitorum brevis, just lateral to the ray
  // from the medial tubercle to the second toe. Its distal fascicles converge
  // into the central sheet before diverging toward individual plantar plates.
  const fdb = structure(sideName + ' flexor digitorum brevis');
  const slice = [];
  for (let i = 0; i < fdb.data.P.length; i += 3) {
    const p = new T.Vector3().fromArray(fdb.data.P, i), q = local(p);
    if (Math.abs(q.s - length * .59) < .014) slice.push(q.w);
  }
  if (!slice.length) throw Error('Missing flexor digitorum brevis cross-section');
  const fanCenter = .5 * (Math.min(...slice) + Math.max(...slice));
  const fullWeight = bundleWidths.reduce((a,b)=>a+b,0);
  let boundary = 0;
  const lanes = toes.map(({s,w}, digit) => {
    const proportion = bundleWidths[digit] / fullWeight;
    const center = boundary + proportion/2;
    boundary += proportion;
    const forkW = fanCenter + (center - .5) * fanWidth;
    const idealLength = length * bundleLengths[digit];
    const along = Math.sqrt(Math.max((idealLength*.60)**2, idealLength**2 - (w-forkW)**2));
    return {s, w, center, proportion, forkS:s-along, forkW};
  });
  // Adjacent lanes share station positions, including uneven forefoot length.
  function forkAt(u) {
    if (u <= lanes[0].center) return lanes[0].forkS;
    for (let i=1; i<lanes.length; i++) {
      if (u <= lanes[i].center) return lerp(lanes[i-1].forkS, lanes[i].forkS,
        smooth((u-lanes[i-1].center)/(lanes[i].center-lanes[i-1].center)));
    }
    return lanes.at(-1).forkS;
  }

  const envelope = plantarEnvelope(structures);
  const heelSoftTissue = plantarEnvelope(structures.filter(s =>
    s.tissue==='muscle' && s.bounds.min.z<origin.z+.045 && s.bounds.min.y<.067));
  const trunkRows = 44, rayRows = 25, columns = 8;
  const hallucis = structure(sideName + ' flexor hallucis longus');
  const longFlexor = structure(sideName + ' flexor digitorum longus');
  // Follow the flexor into the toe. The middle of the slip blends into the
  // flexor sheath, while its two deep margins reach the phalangeal base. The
  // source provides bones and flexors as the landmarks for these attachments.
  const insertions = lanes.map((lane,digit) => {
    const bone=bones[digit].data, tendon=digit===0?hallucis.data:longFlexor.data;
    const station=lane.s+.005;
    const boneRange=[], tendonRange=[];
    for (let w=lane.w-.032; w<lane.w+.032; w+=.0005) {
      const p=world(station,w);
      if (!Number.isFinite(plantarSurface(bone,p.x,p.y))) continue;
      boneRange.push(w);
      if (Number.isFinite(plantarSurface(tendon,p.x,p.y))) tendonRange.push(w);
    }
    if (boneRange.length<6 || tendonRange.length<3) throw Error('Missing plantar insertion on '+bones[digit].name);
    const medial=Math.max(boneRange[0]+.0018,tendonRange[0]-.0025);
    const lateral=Math.min(boneRange.at(-1)-.0018,tendonRange.at(-1)+.0025);
    return Array.from({length:columns+1},(_,col)=>{
      const q=col/columns, w=lerp(medial,lateral,q), p=world(station,w);
      const cortex=plantarSurface(bone,p.x,p.y);
      const sheath=plantarSurface(tendon,p.x,p.y);
      // Collected slips at the toe turn up on each side of the digital flexor.
      // The highest point of each return sits just inside the attachment.
      const margin = col===0 || col===columns;
      const contactY = margin ? cortex : Math.min(sheath,cortex);
      return {s:station,w,contactY};
    });
  });
  const P = [], C = [], UV = [], outerFaces = [];
  const common = new Map();
  for (let digit = 0; digit < lanes.length; digit++) {
    const lane = lanes[digit], ids = [];
    for (let row = 0; row <= trunkRows + rayRows; row++) {
      const trunk = row <= trunkRows, t = trunk ? row / trunkRows : (row-trunkRows)/rayRows;
      for (let col = 0; col <= columns; col++) {
        const q = col / columns - .5, u = lane.center + q * lane.proportion;
        const crossIndex = digit*columns + col;
        const key = row*(lanes.length*columns+1) + crossIndex;
        if (trunk && common.has(key)) { ids.push(common.get(key)); continue; }
        const forkS = forkAt(u), forkW = fanCenter + (u-.5)*fanWidth;
        let s, w, thickness;
        if (trunk) {
          // A curved calcaneal attachment and gradual distal widening. The
          // thick proximal cord rounds into a thinner sheet across the sole.
          // Place the enthesis on the exposed plantar tubercle immediately
          // posterior to the adjacent origin of flexor digitorum brevis.
          const rootS = -.012 + .006*(2*u-1)**2;
          s = lerp(rootS, forkS, t);
          w = fanCenter*smooth(t) + (u-.5)*lerp(heelWidth,fanWidth,t**1.32);
          thickness = lerp(.00558, lerp(.00255,.0014,u),t**.78)*scale;
        } else {
          const spread = t * (.57 + t * (1.5 - 1.07*t));
          const tip = insertions[digit][col];
          s = lerp(forkS, tip.s, t);
          w = lerp(forkW, tip.w, spread);
          // The slip turns toward the flexor sheath at its toe base.
          thickness = lerp(lerp(.00255,.0014,u),bundleThickness[digit]*.7,smooth(t))*scale;
        }
        const p = world(s,w), seat = envelope(p.x,p.y);
        const edge = trunk ? 2*Math.abs(u-.5) : lerp(2*Math.abs(u-.5),2*Math.abs(q),smooth(Math.min(1,4*t)));
        let outer = seat - .00020 - thickness*(1 - .82*edge**3);
        let inner = seat + .00028;
        if (trunk && t<.18) {
          const cortex=plantarSurface(heel.data,p.x,p.y);
          const attach=1-smooth(t/.18);
          if (Number.isFinite(cortex)) {
            outer=lerp(outer,cortex+.00058,attach);
            inner=lerp(inner,cortex+.00125,attach);
            // On leaving the tubercle the cord lies plantar to the muscle.
            // Keep its visible surface continuous across their shared origin.
            const overlap = Math.max(0,outer-heelSoftTissue(p.x,p.y)+.00095);
            outer-=overlap;
            inner-=overlap;
          }
        } else if (!trunk && t>.72) {
          const attach=smooth((t-.72)/.28), y=insertions[digit][col].contactY;
          outer=lerp(outer,y+.00045,attach);
          inner=lerp(inner,y+.00096,attach);
        }
        const index = P.length/3;
        P.push(p.x,outer,p.y,p.x,inner,p.y);
        C.push(.96-.045*edge,1,0,.88,1,0);
        UV.push(u,s+.018,u,s+.018);
        ids.push(index);
        if (trunk) common.set(key,index);
      }
    }
    for (let row = 0; row < trunkRows+rayRows; row++) for (let col=0; col<columns; col++) {
      const k = row*(columns+1) + col;
      const a=ids[k], b=ids[k+1], c=ids[k+columns+2], d=ids[k+columns+1];
      if (side > 0) outerFaces.push(a,b,c,a,c,d);
      else outerFaces.push(a,c,b,a,d,c);
    }
  }
  // Stitch the undersurface to the deep surface around every edge of the
  // five-pronged perimeter. Shared vertices at the forks form one closed mesh.
  const I = [], perimeter = new Map();
  for (let k=0; k<outerFaces.length; k+=3) {
    const a=outerFaces[k], b=outerFaces[k+1], c=outerFaces[k+2];
    I.push(a,b,c,c+1,b+1,a+1);
    for(const [from,to] of [[a,b],[b,c],[c,a]]) {
      const key = Math.min(from,to)+','+Math.max(from,to);
      if (perimeter.has(key)) perimeter.delete(key);
      else perimeter.set(key,[from,to]);
    }
  }
  for (const [a,b] of perimeter.values()) I.push(b,a,a+1,b,a+1,b+1);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(P,3));
  geometry.setIndex(I);
  geometry.computeVertexNormals();
  return {P:geometry.attributes.position.array, N:geometry.attributes.normal.array,
    I:Uint32Array.from(I), C:Float32Array.from(C), UV:Float32Array.from(UV)};
}

export function buildPlantarAponeuroses(landmarks) {
  return [-1,1].map(side => ({
    side, data:buildCentralSheet(landmarks.filter(s => s.side===side), side)
  }));
}

// Where the distal soleus meets the deep face of the Achilles, a few source
// vertices are almost coincident with the visible posterior tendon surface.
// Maintain a sub-millimetre clearance there through simplification.
export function fitDistalSoleus(soleus, achilles) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(achilles.data.P,3));
  geometry.setIndex(new T.BufferAttribute(achilles.data.I,1));
  const surface = new T.Mesh(geometry,new T.MeshBasicMaterial({side:T.DoubleSide}));
  const ray = new T.Raycaster();
  ray.ray.direction.set(0,0,1);
  const {P}=soleus.data, fadeStart=soleus.bounds.min.y+.064;
  for (let i=0; i<P.length; i+=3) {
    const x=P[i],y=P[i+1],z=P[i+2];
    if (y>fadeStart+.024 || z>achilles.bounds.max.z) continue;
    ray.ray.origin.set(x,y,achilles.bounds.min.z-.01);
    const hit=ray.intersectObject(surface,false)[0];
    if (!hit || hit.face.normal.z>-.25) continue;
    const gap=z-hit.point.z;
    if(gap<-.0012 || gap>.0013)continue;
    const distal=1-T.MathUtils.smoothstep(y,fadeStart,fadeStart+.024);
    const contact=T.MathUtils.smoothstep(gap,-.0012,-.00045);
    P[i+2]+=(.0013-gap)*distal*contact;
  }
  geometry.dispose();surface.material.dispose();
}
