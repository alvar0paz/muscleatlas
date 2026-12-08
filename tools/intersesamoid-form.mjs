// The dissections in Fiacco et al. (10.7759/cureus.1819) and the matched
// MRI/histology in Wang et al. (10.1186/s13018-021-02795-7) locate the ligament
// on the opposing sides of the two sesamoids, above the FHL and below M1.
// Reconstruct a broad band in that corridor. The specimen supplies the bone
// and tendon surfaces. Its ligament footprint is an estimate.
import * as T from '../dist/vendor/three.module.min.js';

const mm = 500; // The whole-body bake doubles the source dimensions in metres.
const dorsal = new T.Vector3(0,1,0);
const lerp = T.MathUtils.lerp;

function surfaceCenter({P,I}) {
  const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3(), normal=new T.Vector3();
  const result=new T.Vector3();
  let area=0;
  for(let i=0;i<I.length;i+=3){
    a.fromArray(P,3*I[i]);b.fromArray(P,3*I[i+1]);c.fromArray(P,3*I[i+2]);
    const weight=normal.copy(b).sub(a).cross(c.clone().sub(a)).length();
    result.addScaledVector(a.add(b).add(c),weight/3);area+=weight;
  }
  return result.divideScalar(area);
}

// Return the actual segments of a coronal section, including the original
// cortex/cartilage labels. Coordinates are millimetres in the local joint frame.
function cutAt(mesh,z) {
  const {points,I,colours}=mesh, segments=[];
  for(let i=0;i<I.length;i+=3){
    const cuts=[];
    for(let j=0;j<3;j++){
      const a=points[I[i+j]],b=points[I[i+(j+1)%3]];
      if((a.z<=z)===(b.z<=z))continue;
      const t=(z-a.z)/(b.z-a.z);
      cuts.push({x:lerp(a.x,b.x,t),y:lerp(a.y,b.y,t)});
    }
    if(cuts.length===2)segments.push({a:cuts[0],b:cuts[1],articular:colours?.[3*I[i]+2]>.5});
  }
  return segments;
}

function innerWall(section,y,side){
  let nearest=null;
  for(const {a,b,articular} of section){
    if((a.y<=y)===(b.y<=y))continue;
    const x=lerp(a.x,b.x,(y-a.y)/(b.y-a.y));
    if(!nearest || side*x>side*nearest.x)nearest={x,articular};
  }
  return nearest;
}

// Keep one uninterrupted cortical interval on the inner face. The tips of
// the two bones have distinct outlines, so calculate the interval separately.
function cortexRange(section,side){
  const ys=section.flatMap(({a,b})=>[a.y,b.y]).sort((a,b)=>a-b);
  let current=null,best=null;
  for(let i=1;i<ys.length;i++){
    if(ys[i]-ys[i-1]<1e-7)continue;
    if(innerWall(section,(ys[i]+ys[i-1])/2,side)?.articular===false){
      if(!current)current=[ys[i-1],ys[i]];
      else current[1]=ys[i];
      if(!best || current[1]-current[0]>best[1]-best[0])best=current;
    }else current=null;
  }
  if(!best)throw Error('No facing sesamoid cortex in ligament section');
  return best;
}

function headFloor(section,from,to){
  let lowest=Infinity;
  for(const {a,b} of section){
    if(a.x>=from && a.x<=to)lowest=Math.min(lowest,a.y);
    if(b.x>=from && b.x<=to)lowest=Math.min(lowest,b.y);
    for(const x of [from,to]){
      if((a.x<=x)!==(b.x<=x))lowest=Math.min(lowest,lerp(a.y,b.y,(x-a.x)/(b.x-a.x)));
    }
  }
  return lowest;
}

function buildLigament(side,medial,lateral,metatarsal,tendon){
  const medCenter=surfaceCenter(medial),latCenter=surfaceCenter(lateral);
  const origin=medCenter.clone().lerp(latCenter,.5);
  const across=latCenter.clone().sub(medCenter);across.y=0;across.normalize();
  const distal=new T.Vector3().crossVectors(across,dorsal).multiplyScalar(side);
  function project(data){
    const points=[];
    for(let i=0;i<data.P.length;i+=3){
      const d=new T.Vector3().fromArray(data.P,i).sub(origin).multiplyScalar(mm);
      points.push(new T.Vector3(d.dot(across),d.y,d.dot(distal)));
    }
    return {points,I:data.I,colours:data.colours};
  }
  const sources=[medial,lateral,metatarsal,tendon].map(project);
  const halfSpan=latCenter.clone().sub(origin).dot(across)*mm;
  function atSection(z){
    const [med,lat,head,flexor]=sources.map(mesh=>cutAt(mesh,z));
    const tendonRoof=Math.max(...flexor.flatMap(({a,b})=>[a.y,b.y]));
    const headBase=headFloor(head,-halfSpan,halfSpan);
    if(!Number.isFinite(tendonRoof+headBase))throw Error('Missing hallux tendon or metatarsal in ligament section');
    const faces=[med,lat].map((outline,i)=>{
      const [lo,hi]=cortexRange(outline,i===0?1:-1);
      // Clearance gives the free surfaces of the band space around the donor
      // tendon's gliding surface and the metatarsal's plantar crista.
      const bottom=Math.max(lo+.20,tendonRoof+.14);
      const top=Math.min(hi-.16,headBase-.16,bottom+2.65);
      if(top<=bottom+.50)throw Error('Ligament section exceeds the intersesamoid corridor');
      return {outline,bottom,top};
    });
    return faces;
  }

  const P=[],I=[],C=[],UV=[];
  const around=32,acrossSteps=16,capSteps=5;
  const signedPower=(n,p)=>Math.sign(n)*Math.pow(Math.abs(n),p);
  function vertex(u,theta,radius=1){
    // Broad plantar surface, narrower dorsal surface and rounded margins.
    // Feather each end into a wider footprint on its own sesamoid.
    const h=radius*signedPower(Math.sin(theta),.66);
    const longitudinal=radius*signedPower(Math.cos(theta),.62);
    const waist=Math.sin(Math.PI*u);
    // The short medial flexor reaches the proximal rim of this footprint.
    // Taper that corner distally so each structure retains its own insertion.
    const medialTaper=.88*(1-u)**2*Math.min(0,longitudinal)**2;
    const z=(3.66-.43*h)*(1-.09*waist)*longitudinal + .16*(u-.5)+.15*waist+medialTaper;
    const [med,lat]=atSection(z);
    const t=.5+.5*h;
    const medY=lerp(med.bottom,med.top,t),latY=lerp(lat.bottom,lat.top,t);
    const a=innerWall(med.outline,medY,1),b=innerWall(lat.outline,latY,-1);
    if(!a || !b || a.articular || b.articular || a.x>=b.x)throw Error('Intersesamoid attachment missed facing cortex');
    // The outer 0.08 mm of each insertion is seated into the local cortex.
    // Caps follow that curved footprint, including the interior of each cap.
    const x=lerp(a.x-.08,b.x+.08,u);
    const y=lerp(medY,latY,u)-.095*h*waist;
    const point=origin.clone().addScaledVector(across,x/mm).addScaledVector(dorsal,y/mm).addScaledVector(distal,z/mm);
    const index=P.length/3;
    P.push(point.x,point.y,point.z);UV.push(u,(z+4.4)/8.8);
    C.push(.95+.04*waist,1,0);
    return index;
  }
  const tri=(a,b,c)=>side===1?I.push(a,b,c):I.push(a,c,b);
  const ring=(u,radius)=>Array.from({length:around},(_,i)=>vertex(u,2*Math.PI*i/around,radius));
  function connect(a,b){
    for(let j=0;j<around;j++){
      const k=(j+1)%around;
      tri(a[j],b[j],b[k]);tri(a[j],b[k],a[k]);
    }
  }
  const rings=Array.from({length:acrossSteps+1},(_,i)=>ring(i/acrossSteps,1));
  for(let i=0;i<acrossSteps;i++)connect(rings[i],rings[i+1]);
  for(const end of [0,1]){
    let previous=rings[end*acrossSteps];
    for(let j=capSteps-1;j>0;j--){
      const next=ring(end,j/capSteps);
      if(end===0)connect(next,previous);else connect(previous,next);
      previous=next;
    }
    const center=vertex(end,0,0);
    for(let i=0;i<around;i++){
      const j=(i+1)%around;
      if(end===0)tri(center,previous[i],previous[j]);else tri(center,previous[j],previous[i]);
    }
  }
  const geometry=new T.BufferGeometry();
  const positions=Float32Array.from(P),indices=Uint32Array.from(I);
  geometry.setAttribute('position',new T.BufferAttribute(positions,3));
  geometry.setIndex(new T.BufferAttribute(indices,1));geometry.computeVertexNormals();
  return {P:positions,I:indices,N:geometry.attributes.normal.array,C:Float32Array.from(C),UV:Float32Array.from(UV)};
}

export function buildIntersesamoidLigaments(structures){
  const byName=new Map(structures.map(s=>[s.name.toLowerCase(),s.data]));
  return [-1,1].map(side=>{
    const label=side===1?'left':'right';
    const data=buildLigament(side,byName.get('medial sesamoid of '+label+' great toe'),
      byName.get('lateral sesamoid of '+label+' great toe'),byName.get(label+' first metatarsal bone'),
      byName.get(label+' flexor hallucis longus'));
    return {side,name:label+' intersesamoid ligament',data};
  });
}
