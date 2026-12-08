// Bakes dist/assets/body-study.glb from the unchanged Écorché model in dist/assets/ecorche.glb.
// Run `npm run build:study` after changing the rig rules in dist/anatomy-study.js.
//
// Retain the source anatomy, with extra precision in the head, hands and feet.
// Bake skin weights, structure-relative tissue coordinates and lower-cost picking proxies offline.
import fs from 'node:fs';
import {pectoralFibers} from './pectoral-fibers.mjs';
import {deltoidFibers} from './deltoid-fibers.mjs';
import {upperArmFibers} from './upper-arm-fibers.mjs';
import {forearmFibers} from './forearm-fibers.mjs';
import {thighFibers} from './thigh-fibers.mjs';
import {calfFibers} from './calf-fibers.mjs';
import {refineFiberChart, fiberStudyForGroup} from './refine-fiber-charts.mjs';
import {buildIntersesamoidLigaments} from './intersesamoid-form.mjs';
import {registerHallux} from './hallux-form.mjs';
import {buildAnkleRetinacula} from './ankle-form.mjs';
import {buildPlantarAponeuroses,fitDistalSoleus} from './foot-form.mjs';
import {buildHandPulleys} from './hand-form.mjs';
import {distalTendonMask} from './hand-material.mjs';
import {footTissue, tendonCoordinates} from './foot-material.mjs';
import * as T from '../dist/vendor/three.module.min.js';
import {GLTFLoader} from '../dist/vendor/GLTFLoader.js';
import {MeshoptSimplifier,MeshoptEncoder} from 'meshoptimizer';
import {Document,NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {meshopt} from '@gltf-transform/functions';
import {muscleGroup,bodyPart,rigBones,skinWeights} from '../dist/anatomy-study.js';

const SRC=new URL('../dist/assets/ecorche.glb',import.meta.url),OUT=new URL('../dist/assets/body-study.glb',import.meta.url);
const SCALE=2;            // runtime units: soles on y=0, about 3.4 tall
const BODY_ERROR=.001;  // absolute combined signal and position error, in atlas units
const DETAIL_ERROR=.00033; // tighter silhouette and tissue boundary tolerance on small features
const PICK_ERROR=.012;
// Normal XYZ, source ambient occlusion, and the tendon (or corneal) mask.
const SURFACE_WEIGHTS=[.14,.14,.14,.40,.90];
const verbose=process.argv.includes('--verbose');
const neck=/trapezius|capitis|cervicis|hyoid/i;

const bytes=fs.readFileSync(SRC);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
gltf.scene.updateMatrixWorld(true);
await MeshoptSimplifier.ready;await MeshoptEncoder.ready;
// Required by the pinned meshoptimizer 0.22 JS binding.
MeshoptSimplifier.useExperimentalFeatures=true;
const boneIndex=Object.fromEntries(rigBones().map((b,i)=>[b.name,i]));

function read(o){
 const g=o.geometry,pos=g.getAttribute('position'),nor=g.getAttribute('normal'),col=g.getAttribute('color'),n=pos.count;
 const m=new T.Matrix4().makeScale(SCALE,SCALE,SCALE).multiply(o.matrixWorld),nm=new T.Matrix3().getNormalMatrix(m),v=new T.Vector3();
 const P=new Float32Array(n*3),N=new Float32Array(n*3),C=new Float32Array(n*3);
 for(let i=0;i<n;i++){v.fromBufferAttribute(pos,i).applyMatrix4(m).toArray(P,i*3);v.fromBufferAttribute(nor,i).applyMatrix3(nm).normalize().toArray(N,i*3);C[i*3]=col.getX(i);C[i*3+1]=col.getY(i);C[i*3+2]=col.getZ(i);}
 return {P,N,C,I:Uint32Array.from(g.index.array)};
}
function simplify(I,P,error,ratio=0,flags=[]){
 const target=Math.max(36,Math.floor(I.length*ratio/3)*3);
 return MeshoptSimplifier.simplify(I,P,3,Math.min(target,I.length),error,['ErrorAbsolute',...flags])[0];
}
// Preserve shading and tissue transitions when collapsing edges on smooth geometry.
function simplifySurface(indices,positions,normals,shading,error,flags){
 const stride=SURFACE_WEIGHTS.length;
 const attributes=new Float32Array(positions.length/3*stride);
 for(let vertex=0;vertex<positions.length/3;vertex++){
  const src=vertex*3,dst=vertex*stride;
  attributes[dst]=normals[src];
  attributes[dst+1]=normals[src+1];
  attributes[dst+2]=normals[src+2];
  attributes[dst+3]=shading[src];
  attributes[dst+4]=shading[src+1];
 }
 return MeshoptSimplifier.simplifyWithAttributes(
  indices,positions,3,attributes,stride,SURFACE_WEIGHTS,null,
  Math.min(36,indices.length),error,['ErrorAbsolute',...flags]
 )[0];
}
// Keep only the vertices an index buffer uses.
function compact(I,arrays){
 const remap=new Int32Array(arrays[0].count).fill(-1),index=new Uint32Array(I.length);let k=0;
 for(let j=0;j<I.length;j++){const v=I[j];if(remap[v]<0)remap[v]=k++;index[j]=remap[v];}
 const out=arrays.map(({data,size})=>{const a=new data.constructor(k*size);for(let v=0;v<remap.length;v++)if(remap[v]>=0)for(let c=0;c<size;c++)a[remap[v]*size+c]=data[v*size+c];return {data:a,size,count:k};});
 return {index,out};
}

// Pass 1: classify every structure and measure each tissue's brightest tint so baked shading is relative.
const structures=[],tissueRef={},ringBounds=new Map();
function ringKey(name,side){
 if(/orbicularis oris/i.test(name))return 'lip';
 if(/orbicularis oculi/i.test(name))return 'eyelid'+side;
 return null;
}
gltf.scene.traverse(o=>{
 if(!o.isMesh)return;
 const u=o.userData,name=u.name||o.name,tissue=u.tissue||(u.layer==='skeleton'?'bone':'muscle');
 const data=read(o),bounds=new T.Box3().setFromArray(data.P),c=bounds.getCenter(new T.Vector3());
 let part=bodyPart(name,c);
 // Several long extensors reach the hand from origins high on the forearm.
 if(part==='hand' && bounds.max.y>1.93)part='fore';
 const side=u.side==='right'?-1:1,ring=ringKey(name,side);
 if(ring)ringBounds.set(ring,(ringBounds.get(ring)??new T.Box3()).union(bounds));
 const luminance=tissueRef[tissue]??=[];
 for(let i=0;i<data.C.length;i+=3)luminance.push(Math.max(data.C[i],data.C[i+1],data.C[i+2]));
 structures.push({name,tissue,side,center:c,bounds,part,data,ring});
});
for(const t in tissueRef){const s=tissueRef[t].sort((a,b)=>a-b);tissueRef[t]=s[Math.floor(s.length*.98)];}

// Intersect the source muscle with a vertical sagittal slice. The gap between
// the upper and lower bands locates the actual inner margins in the source.
function eyelidOpening(data, x) {
 const spans = [];
 const {P,I} = data;
 for (let t=0;t<I.length;t+=3) {
  const hits=[];
  for(let k=0;k<3;k++){
   const a=3*I[t+k],b=3*I[t+(k+1)%3];
   if ((P[a]<=x && x<P[b]) || (P[b]<=x && x<P[a])) {
    const w=(x-P[a])/(P[b]-P[a]);
    hits.push(new T.Vector3(x,T.MathUtils.lerp(P[a+1],P[b+1],w),T.MathUtils.lerp(P[a+2],P[b+2],w)));
   }
  }
  if(hits.length===2)spans.push(hits.sort((a,b)=>a.y-b.y));
 }
 spans.sort((a,b)=>a[0].y-b[0].y);
 const bands=[];
 for(const [a,b] of spans){
  const last=bands.at(-1);
  if(!last || a.y>last[1].y+1e-6)bands.push([a,b]);
  else if(b.y>last[1].y)last[1]=b;
 }
 if(bands.length!==2)return null;
 return {lower:bands[0][1],upper:bands[1][0]};
}

// Frontmost triangle at a projected point, preserving the source corneal bulge.
function globeSurface(eye,x,y){
 let front=-Infinity;
 for(const {data:{P,I}} of eye)for(let t=0;t<I.length;t+=3){
  const a=3*I[t],b=3*I[t+1],c=3*I[t+2];
  const abx=P[b]-P[a],aby=P[b+1]-P[a+1],acx=P[c]-P[a],acy=P[c+1]-P[a+1];
  const det=abx*acy-aby*acx;
  if(Math.abs(det)<1e-12)continue;
  const dx=x-P[a],dy=y-P[a+1],u=(dx*acy-dy*acx)/det,v=(abx*dy-aby*dx)/det;
  if(u>=0 && v>=0 && u+v<=1)front=Math.max(front,P[a+2]+u*(P[b+2]-P[a+2])+v*(P[c+2]-P[a+2]));
 }
 return front;
}

function fitEyeToLids(eye,cornea,lid){
 const x=cornea.center.x,radiusY=(cornea.bounds.max.y-cornea.bounds.min.y)/2;
 const rim=eyelidOpening(lid.data,x);
 if(!rim)throw Error('Missing palpebral opening for '+lid.name);
 // Inferior limbus sits close to the lower lid in primary gaze. Cornea and
 // sclera translate together; the optical axis and globe dimensions are fixed.
 const dy=rim.lower.y+radiusY-cornea.center.y;
 const clearances=[rim.lower,rim.upper].map(p=>p.z-globeSurface(eye,x,p.y-dy));
 if(clearances.some(d=>!Number.isFinite(d)))throw Error('Could not measure globe beneath '+lid.name);
 // Retain space behind the anterior muscle edge for a rounded margin.
 const dz=Math.min(...clearances)-.0035;
 for(const s of eye){
  const p=s.data.P;
  for(let i=0;i<p.length;i+=3){p[i+1]+=dy;p[i+2]+=dz;}
  const delta=new T.Vector3(0,dy,dz);
  s.bounds.translate(delta);s.center.add(delta);
 }
 return {dy,dz,clearances};
}

// A narrow continuous mucosal return follows each measured muscle edge and
// turns posteriorly toward the globe. It tapers into the canthi.
function buildLidMargins(eye,lid){
 const samples=[];
 for(let k=0;k<=192;k++){
  const x=T.MathUtils.lerp(lid.bounds.min.x,lid.bounds.max.x,(k+.5)/193);
  const opening=eyelidOpening(lid.data,x);
  if(opening)samples.push(opening);
 }
 const P=[],I=[],C=[];
 for(const upper of [false,true]){
  const start=P.length/3,sign=upper?1:-1;
  for(const {lower:lo,upper:hi} of samples){
   const p=upper?hi:lo,w=Math.min(1,(hi.y-lo.y)/.010);
   const y=p.y-sign*.0016*w;
   const surface=globeSurface(eye,p.x,y);
   const end=Number.isFinite(surface)?Math.min(p.z-.0006,Math.max(surface-.0003,p.z-.0055)):p.z-.0035;
   for(const [outward,z,ao] of [[.0020,p.z-.0003,1],[.0006,p.z+.00045,.99],[-.0012,p.z-.0001,.98],[-.0019,p.z-.0013,.95],[-.0016,end,.90]]){
    P.push(p.x,p.y+sign*outward*w,z);C.push(ao,0,0);
   }
  }
  for(let k=1;k<samples.length;k++)for(let j=0;j<4;j++){
   const a=start+(k-1)*5+j,b=a+5;
   if(upper)I.push(a,a+1,b,b,a+1,b+1);
   else I.push(a,b,a+1,b,b+1,a+1);
  }
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(P,3));geo.setIndex(I);geo.computeVertexNormals();
 return {P:geo.attributes.position.array,N:geo.attributes.normal.array,C:Float32Array.from(C),UV:new Float32Array(P.length/3*2),I:Uint32Array.from(I)};
}

// The bilateral oral source meshes have opposing sagittal end caps. Remove
// those caps and continue their two natural cross-sections to the midline.
// Both edges are locked during simplification and share position, color and
// normal at x=0, while the separate upper and lower openings remain intact.
function joinOralMargins(halves) {
 const midline=new Map(),cut=.0041; // 2.05 mm on each side of the centre
 for(const s of halves){
  const src=s.data,P=[],N=[],C=[],I=[],inside=new Map(),cuts=new Map(),seam=new Map();
  function add(pos,normal,color){
   const id=P.length/3;P.push(...pos);N.push(...normal);C.push(...color);return id;
  }
  function sourceVertex(i){
   if(!inside.has(i))inside.set(i,add(src.P.slice(3*i,3*i+3),src.N.slice(3*i,3*i+3),src.C.slice(3*i,3*i+3)));
   return inside.get(i);
  }
  function cutVertex(a,b){
   const key=a<b?a+','+b:b+','+a;
   if(cuts.has(key))return cuts.get(key);
   const w=(s.side*cut-src.P[3*a])/(src.P[3*b]-src.P[3*a]);
   const interpolate=attr=>[0,1,2].map(k=>T.MathUtils.lerp(attr[3*a+k],attr[3*b+k],w));
   const p=interpolate(src.P),n=new T.Vector3(...interpolate(src.N)).normalize();
   p[0]=s.side*cut;
   const id=add(p,n.toArray(),interpolate(src.C));cuts.set(key,id);return id;
  }
  function centreVertex(id){
   if(seam.has(id))return seam.get(id);
   const j=id*3,n=new T.Vector3(0,N[j+1],N[j+2]).normalize();
   const c=add([0,P[j+1],P[j+2]],n.toArray(),C.slice(j,j+3));
   const key=Math.round(P[j+1]*1e7)+','+Math.round(P[j+2]*1e7);
   const other=midline.get(key);
   if(other){
    for(let k=0;k<3;k++){
     const avg=(other.colors[other.id*3+k]+C[3*c+k])/2;
     other.colors[other.id*3+k]=C[3*c+k]=avg;
    }
   }else midline.set(key,{colors:C,id:c});
   seam.set(id,c);return c;
  }
  for(let i=0;i<src.I.length;i+=3){
   const poly=[];
   for(let j=0;j<3;j++){
    const a=src.I[i+j],b=src.I[i+(j+1)%3];
    const aInside=s.side*src.P[3*a]>cut,bInside=s.side*src.P[3*b]>cut;
    if(aInside)poly.push(sourceVertex(a));
    if(aInside!==bInside)poly.push(cutVertex(a,b));
   }
   for(let j=1;j+1<poly.length;j++)I.push(poly[0],poly[j],poly[j+1]);
   for(let j=0;j<poly.length;j++){
    const a=poly[j],b=poly[(j+1)%poly.length];
    if(P[a*3]===s.side*cut && P[b*3]===s.side*cut){
     const ca=centreVertex(a),cb=centreVertex(b);
     I.push(b,a,ca,b,ca,cb);
    }
   }
  }
  // Colors are shared with the opposite midline until both halves are joined.
  s.data={P:Float32Array.from(P),N:Float32Array.from(N),C,I:Uint32Array.from(I)};
 }
 for(const s of halves)s.data.C=Float32Array.from(s.data.C);
}

// The marginal orbicularis contributes to the median tubercle of the upper
// lip. A small anterior/inferior displacement shapes its free edge; its
// peripheral insertion and the dental arches retain their original positions.
function shapeUpperOralMargin(s) {
 const {P,N}=s.data;
 const upperEdge=3.076,protrusion=.0015,drop=.0026;
 function influence(x,y,z){
  const a=x/.014,b=(y-upperEdge)/.008;
  return Math.exp(-a*a-b*b)*T.MathUtils.smoothstep(z,.202,.213);
 }
 const normal=new T.Vector3(),J=new T.Matrix3(),delta=.00002;
 for(let i=0;i<P.length;i+=3){
  const x=P[i],y=P[i+1],z=P[i+2],w=influence(x,y,z);
  if(w<1e-5)continue;
  const wx=(influence(x+delta,y,z)-influence(x-delta,y,z))/(2*delta);
  const wy=(influence(x,y+delta,z)-influence(x,y-delta,z))/(2*delta);
  const wz=(influence(x,y,z+delta)-influence(x,y,z-delta))/(2*delta);
  J.set(1,0,0,-drop*wx,1-drop*wy,-drop*wz,protrusion*wx,protrusion*wy,1+protrusion*wz).invert().transpose();
  normal.fromArray(N,i).applyMatrix3(J).normalize().toArray(N,i);
  P[i+1]-=drop*w;P[i+2]+=protrusion*w;
 }
}

const sourceTris=structures.reduce((n,s)=>n+s.data.I.length/3,0);
registerHallux(structures);
const lidMargins=[];
for(const side of [-1,1]){
 const soleus=structures.find(s=>s.side===side && /soleus/i.test(s.name));
 const achilles=structures.find(s=>s.side===side && /calcaneal tendon/i.test(s.name));
 fitDistalSoleus(soleus,achilles);
 const eye=structures.filter(s=>s.side===side && s.tissue==='eye');
 const lid=structures.find(s=>s.side===side && /palpebral part of orbicularis oculi/i.test(s.name));
 const fit=fitEyeToLids(eye,eye.find(s=>/cornea/i.test(s.name)),lid);
 lidMargins.push({side,data:buildLidMargins(eye,lid)});
 if(verbose)console.log(lid.name,'eye shift and original rim clearances in atlas units',fit);
}
const oralHalves=structures.filter(s=>/orbicularis oris/i.test(s.name));
joinOralMargins(oralHalves);
for(const s of oralHalves)shapeUpperOralMargin(s);

function facialFiberClass(name){
 if(/frontalis/i.test(name))return 1;
 if(/orbital part of orbicularis oculi/i.test(name))return 2;
 if(/palpebral part of orbicularis oculi/i.test(name))return 3;
 if(/orbicularis oris/i.test(name))return 4;
 if(/temporalis/i.test(name))return 5;
 if(/masseter/i.test(name))return /deep/i.test(name)?7:6;
 return 0;
}

// Named hand structures identify the tissue response in the study shader.
function handTissueClass(s) {
 const n=s.name.toLowerCase();
 if(s.tissue!=='muscle' || (s.part!=='hand' && s.part!=='fore' && s.part!=='arm'))return 0;
 if(/flexor retinaculum.*wrist/.test(n))return 2;
 if(/lumbrical/.test(n))return 3;
 if(/dorsal interosse/.test(n))return 4;
 if(/palmar interosse/.test(n))return 5;
 if(/adductor pollicis/.test(n))return 7;
 if(/flexor pollicis brevis|abductor pollicis brevis|opponens |digiti minimi.*hand/.test(n))return 6;
 if(/palmaris longus/.test(n))return 8;
 if(/flexor digitorum|extensor digitorum|extensor indicis|extensor digiti minimi|carpi|pollicis longus|extensor pollicis brevis/.test(n))return 1;
 return 0;
}

// Derive two orthogonal tissue axes from each structure's own covariance; this keeps
// a forearm tendon or hand muscle's detail oriented as it crosses the wrist.
function localAxes(P){
 const mean=new T.Vector3(),d=new T.Vector3(),matrix=new T.Matrix3().set(0,0,0,0,0,0,0,0,0);
 for(let i=0;i<P.length;i+=3)mean.add(d.fromArray(P,i));
 mean.multiplyScalar(3/P.length);
 const e=matrix.elements;
 for(let i=0;i<P.length;i+=3){
  const {x,y,z}=d.fromArray(P,i).sub(mean);
  e[0]+=x*x;e[1]+=x*y;e[2]+=x*z;e[4]+=y*y;e[5]+=y*z;e[8]+=z*z;
 }
 e[3]=e[1];e[6]=e[2];e[7]=e[5];
 function dominant(){
  const diag=[e[0],e[4],e[8]],axis=new T.Vector3();
  axis.setComponent(diag.indexOf(Math.max(...diag)),1);
  for(let pass=0;pass<18;pass++)axis.applyMatrix3(matrix).normalize();
  return axis;
 }
 const long=dominant(),lambda=d.copy(long).applyMatrix3(matrix).dot(long);
 for(let i=0;i<3;i++)for(let j=0;j<3;j++)e[i*3+j]-=lambda*long.getComponent(i)*long.getComponent(j);
 return {long,across:dominant(),mean};
}
function tissueCoordinates(s,P){
 const uv=new Float32Array(P.length/3*2);
 if(s.tissue!=='muscle')return uv;
 const {long,across,mean}=localAxes(s.data.P),delta=new T.Vector3();
 const bounds=ringBounds.get(s.ring),c=bounds?.getCenter(new T.Vector3()),span=bounds?.getSize(new T.Vector3());
 let minU=Infinity,minV=Infinity;
 for(let i=0,j=0;i<P.length;i+=3,j+=2){
  delta.fromArray(P,i).sub(mean);
  const u=c?Math.hypot(P[i]-c.x,(P[i+1]-c.y)*span.x/span.y):delta.dot(across);
  const v=delta.dot(long);
  uv[j]=u;uv[j+1]=v;minU=Math.min(minU,uv[j]);minV=Math.min(minV,uv[j+1]);
 }
 // Keep both axes in normalized UV range for meshopt. The shader doubles V.
 for(let j=0;j<uv.length;j+=2){uv[j]-=minU;uv[j+1]=(uv[j+1]-minV)*.5;}
 return uv;
}

const buckets=new Map();
function bucket(key){if(!buckets.has(key))buckets.set(key,{names:[],P:[],N:[],C:[],UV:[],crossUV:[],J:[],W:[],I:[],count:0});return buckets.get(key);}
function append(b,{P,N,C,UV,crossUV,I},part,side){
 const base=b.count,n=P.length/3;
 for(let i=0;i<n;i++){
  b.P.push(P[i*3],P[i*3+1],P[i*3+2]);b.N.push(N[i*3],N[i*3+1],N[i*3+2]);b.C.push(C[i*3],C[i*3+1],C[i*3+2]);b.UV.push(UV[i*2],UV[i*2+1]);
  if(crossUV)b.crossUV.push(crossUV[i*2],crossUV[i*2+1]);
  const y=P[i*3+1];
  const ws=skinWeights(part,side,y);
  // Distal tendon vertices share finger motion with the exposed hand bones.
  if(part==='fore' && y<1.78){
   const t=T.MathUtils.smoothstep(y,1.70,1.78),hand='hand'+side;
   for(const w of ws)w[1]=w[0]===hand?1-t*(1-w[1]):w[1]*t;
  }
  while(ws.length<4)ws.push(['pelvis',0]);
  for(const [k,w] of ws.slice(0,4)){b.J.push(boneIndex[k]);b.W.push(w);}
 }
 for(const v of I)b.I.push(base+v);b.count+=n;
}

function renderGroup(s){
 if(s.halluxGroup)return s.halluxGroup;
 if(s.tissue==='eye')return /cornea/i.test(s.name)?'cornea':'sclera';
 if(s.tissue==='bone')return 'skeleton';
 if(s.tissue!=='muscle')return s.tissue;
 if(s.part==='head'&&!neck.test(s.name))return 'face-muscle';
 if(s.part==='hand')return 'hand-muscle';
 if(s.part==='foot')return 'foot-muscle';
 return muscleGroup(s.name,s.center)||'other-muscle';
}

// Pass 2: cut, simplify and shade each structure, then file it under its exercise group.
let keptTris=0;
const pulleyLandmarks=[];
const plantarLandmarks=[];
for(const s of structures){
 let {P,N,C,I}=s.data,flags=[];
 // Open the anterior aponeurotic covering to expose the rectus abdominis.
 if(/external oblique|internal oblique|transversus abdominis/i.test(s.name)){
  const keep=[];for(let j=0;j<I.length;j+=3){const t=[I[j],I[j+1],I[j+2]],x=t.reduce((a,i)=>a+Math.abs(P[i*3]),0)/3,z=t.reduce((a,i)=>a+P[i*3+2],0)/3;if(!(x<.15&&z>.12))keep.push(...t);}
  // Lock the cut edge so simplification cannot turn it into a saw-tooth.
  I=Uint32Array.from(keep);flags=['LockBorder'];
 }
 const fine=['head','hand','foot'].includes(s.part) || /calcaneal tendon|soleus/i.test(s.name);

 // R: ambient occlusion relative to the tissue's brightest tint, softened for a clay finish.
 // G: belly-to-tendon blend for muscle, normalized radius across the cornea for the eye.
 const shade=new Float32Array(C.length),ref=tissueRef[s.tissue],group=renderGroup(s);
 const size=s.bounds.getSize(new T.Vector3());
 const fiberClass=group==='face-muscle'?facialFiberClass(s.name):handTissueClass(s);
 const handMask=group==='face-muscle'?null:distalTendonMask(s.name,fiberClass);
 const foot=footTissue(s);
 const limb=upperArmFibers(s) || (group==='forearms' && forearmFibers(s)) || thighFibers(s) || calfFibers(s);
 const surface=limb || pectoralFibers(s) || deltoidFibers(s);
 for(let i=0;i<C.length;i+=3){
  const r=C[i],g=C[i+1],ao=Math.min(1,Math.max(C[i],C[i+1],C[i+2])/ref);
  shade[i]=.5+.5*Math.pow(ao,.85);shade[i+1]=s.tissue==='muscle'?T.MathUtils.clamp((g/Math.max(r,1e-4)-.14)/.62,0,1):1;
  if(handMask)shade[i+1]=Math.max(shade[i+1],handMask(P[i],P[i+1],P[i+2]));
  if(foot?.mask)shade[i+1]=Math.max(shade[i+1],foot.mask(P[i],P[i+1],P[i+2]));
  shade[i+2]=s.data.cartilage?.[i/3] ?? (foot ? foot.code/255 : fiberClass/8);
  if(surface){shade[i+1]=Math.max(shade[i+1],surface.mask(P[i],P[i+1],P[i+2]));shade[i+2]=surface.code/255;}
  if(group==='cornea')shade[i+1]=Math.min(1,Math.hypot(2*(P[i]-s.center.x)/size.x,2*(P[i+1]-s.center.y)/size.y));
 }
 if(s.ring==='lip')flags=['LockBorder'];
 // The low-poly reference bones have exact per-face cartilage boundaries.
 const simple=s.halluxGroup?I:simplifySurface(I,P,N,shade,fine || surface ? DETAIL_ERROR : BODY_ERROR,flags);
 const {index,out:[p,n,c]}=compact(simple,[{data:P,size:3,count:P.length/3},{data:N,size:3},{data:shade,size:3}]);
 if(s.bounds.min.y < .14)plantarLandmarks.push({...s,data:{P:p.data,I:index,colours:s.halluxGroup?c.data:undefined}});
 if((s.part==='hand' && s.tissue==='bone') || /flexor digitorum (superficialis|profundus)/i.test(s.name)){
  pulleyLandmarks.push({...s,data:{P:p.data,I:index}});
 }
 const b=bucket(group),data={P:p.data,N:n.data,C:c.data,I:index};
 const render=surface ? refineFiberChart(data,surface,2) : data;
 if(limb)render.crossUV=limb.crossCoordinates(render.P);
 if(!surface)render.UV=foot?.mask ? tendonCoordinates(s.data,p.data) : tissueCoordinates(s,p.data);
 keptTris+=render.I.length/3;
 b.names.push(s.name);append(b,render,s.part,s.side);
}

// Derived margin geometry is tracked separately from the named source structures.
for(const {side,data} of lidMargins){
 append(bucket('lid-margin'),data,'head',side);
 keptTris+=data.I.length/3;
}

for(const {side,data} of buildHandPulleys(pulleyLandmarks,localAxes)){
 append(bucket('flexor-pulleys'),data,'hand',side);
 keptTris+=data.I.length/3;
}
for(const {side,data} of buildPlantarAponeuroses(plantarLandmarks)){
 append(bucket('plantar-aponeurosis'),data,'foot',side);
 keptTris+=data.I.length/3;
}

for(const {side,data} of buildAnkleRetinacula(structures)){
 append(bucket('ankle-retinaculum'),data,'shin',side);
 keptTris+=data.I.length/3;
}

for(const {side,name,data} of buildIntersesamoidLigaments(plantarLandmarks)){
 const band=bucket('intersesamoid-ligament');
 band.names.push(name);append(band,data,'foot',side);
 keptTris+=data.I.length/3;
}

// Pass 3: write one skinned primitive per group plus a coarse picking proxy.
const doc=new Document(),buffer=doc.createBuffer(),scene=doc.createScene('Body');
const accessor=(array,type)=>doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
function addNode(extras,P,I,more=[]){
 const prim=doc.createPrimitive().setAttribute('POSITION',accessor(P,'VEC3')).setIndices(accessor(I,'SCALAR'));
 for(const [sem,array,type] of more)prim.setAttribute(sem,accessor(array,type));
 const name=(extras.pick?'pick ':'')+extras.group;
 scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)).setExtras(extras));
}
let pickTris=0;
for(const [group,b] of buckets){
 const P=Float32Array.from(b.P),I=Uint32Array.from(b.I),J=Uint8Array.from(b.J),W=Float32Array.from(b.W);
 const fiberStudy=fiberStudyForGroup(group);
 const extraUV=b.crossUV.length ? [['TEXCOORD_1',Float32Array.from(b.crossUV),'VEC2']] : [];
 if((fiberStudy==='arms' || fiberStudy==='thighs-calves') && b.crossUV.length!==2*b.count)throw Error('Incomplete secondary fiber coordinates in '+group);
 addNode({group,structures:b.names,...(fiberStudy?{fiberStudy}:{})},P,I,[...extraUV,['NORMAL',Float32Array.from(b.N),'VEC3'],['COLOR_0',Float32Array.from(b.C),'VEC3'],['TEXCOORD_0',Float32Array.from(b.UV),'VEC2'],['JOINTS_0',J,'VEC4'],['WEIGHTS_0',W,'VEC4']]);
 const {index,out:[p,j,w]}=compact(simplify(I,P,PICK_ERROR,.04),[{data:P,size:3,count:P.length/3},{data:J,size:4},{data:W,size:4}]);
 addNode({group,pick:true},p.data,index,[['JOINTS_0',j.data,'VEC4'],['WEIGHTS_0',w.data,'VEC4']]);pickTris+=index.length/3;
 if(verbose)console.log(group.padEnd(14),String(b.I.length/3).padStart(7),'triangles',b.names.length,'structures');
}
doc.getRoot().getAsset().copyright='BodyParts3D (c) The Database Center for Life Science, CC BY 4.0; BodyParts3D — The Database Center for Life Science, CC BY-SA 2.1 Japan (Z-Anatomy source); Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0; Écorché and Muscle Atlas adaptation: CC BY-SA 4.0';
doc.getRoot().getAsset().generator='Muscle Atlas tools/build-body-study.mjs';
await doc.transform(meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:16}));
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const glb=await io.writeBinary(doc);fs.writeFileSync(OUT,glb);
console.log(`body-study.glb: ${glb.byteLength} bytes, ${keptTris.toLocaleString()} of ${sourceTris.toLocaleString()} triangles, ${pickTris.toLocaleString()} picking triangles, ${buckets.size} groups, ${structures.length} source structures`);
