// Bakes dist/assets/body.glb from the unchanged Écorché model in dist/assets/ecorche.glb.
// Run `npm run build:body` after changing the rig rules in dist/anatomy.js.
//
// The source has ~1M triangles and needs per-vertex skinning work at load time. This bake moves
// that work offline: simplified meshes, skin weights, exercise groups, low-poly picking proxies,
// and meshopt compression. The flayed face (with eyes and teeth) and the bony hands and feet are
// replaced by smooth clay shells, like an artist's mannequin.
import fs from 'node:fs';
import {pectoralFibers} from './pectoral-fibers.mjs';
import {deltoidFibers} from './deltoid-fibers.mjs';
import {upperArmFibers} from './upper-arm-fibers.mjs';
import {forearmFibers} from './forearm-fibers.mjs';
import {thighFibers} from './thigh-fibers.mjs';
import {calfFibers} from './calf-fibers.mjs';
import {refineFiberChart, fiberStudyForGroup} from './refine-fiber-charts.mjs';
import * as T from '../dist/vendor/three.module.min.js';
import {GLTFLoader} from '../dist/vendor/GLTFLoader.js';
import {mergeVertices} from '../dist/vendor/BufferGeometryUtils.js';
import {MarchingCubes} from 'three/examples/jsm/objects/MarchingCubes.js';
import {MeshoptSimplifier,MeshoptEncoder} from 'meshoptimizer';
import {Document,NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {meshopt} from '@gltf-transform/functions';
import {muscleGroup,bodyPart,rigBones,skinWeights} from '../dist/anatomy.js';

const SRC=new URL('../dist/assets/ecorche.glb',import.meta.url),OUT=new URL('../dist/assets/body.glb',import.meta.url);
const SCALE=2;            // runtime units: soles on y=0, about 3.4 tall
const ERROR=.0025;        // simplification error in runtime units (about 1.25 mm on the body)
const PICK_ERROR=.012;    // picking proxies only need to be close
const RELAX=+(process.env.RELAX??8); // smoothing passes for the head: low keeps a sculpted face, high gives an egg
const WRIST=1.79,ANKLE=.2; // rest-pose heights below which forearm and shin structures sit inside the hand and foot shells
const verbose=process.argv.includes('--verbose');
// Structures above the rig's neck line that belong to the neck, not the face or skull.
const NECK=/vertebra|atlas|axis|intervertebral|trapezius|capitis|cervicis|hyoid/i;

const bytes=fs.readFileSync(SRC);
const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
gltf.scene.updateMatrixWorld(true);
await MeshoptSimplifier.ready;await MeshoptEncoder.ready;
const boneIndex=Object.fromEntries(rigBones().map((b,i)=>[b.name,i]));

function read(o){
 const g=o.geometry,pos=g.getAttribute('position'),nor=g.getAttribute('normal'),col=g.getAttribute('color'),n=pos.count;
 const m=new T.Matrix4().makeScale(SCALE,SCALE,SCALE).multiply(o.matrixWorld),nm=new T.Matrix3().getNormalMatrix(m),v=new T.Vector3();
 const P=new Float32Array(n*3),N=new Float32Array(n*3),C=new Float32Array(n*3);
 for(let i=0;i<n;i++){v.fromBufferAttribute(pos,i).applyMatrix4(m).toArray(P,i*3);v.fromBufferAttribute(nor,i).applyMatrix3(nm).normalize().toArray(N,i*3);C[i*3]=col.getX(i);C[i*3+1]=col.getY(i);C[i*3+2]=col.getZ(i);}
 return {P,N,C,I:Uint32Array.from(g.index.array)};
}
function center(P){return new T.Box3().setFromArray(P).getCenter(new T.Vector3());}
function simplify(I,P,error,ratio=0,flags=[]){
 const target=Math.max(36,Math.floor(I.length*ratio/3)*3);
 return MeshoptSimplifier.simplify(I,P,3,Math.min(target,I.length),error,['ErrorAbsolute',...flags])[0];
}
// Keep only the vertices an index buffer uses.
function compact(I,arrays){
 const remap=new Int32Array(arrays[0].count).fill(-1),index=new Uint32Array(I.length);let k=0;
 for(let j=0;j<I.length;j++){const v=I[j];if(remap[v]<0)remap[v]=k++;index[j]=remap[v];}
 const out=arrays.map(({data,size})=>{const a=new data.constructor(k*size);for(let v=0;v<remap.length;v++)if(remap[v]>=0)for(let c=0;c<size;c++)a[remap[v]*size+c]=data[v*size+c];return {data:a,size,count:k};});
 return {index,out};
}

// Pass 1: classify every structure and measure each tissue's brightest tint so baked shading is relative.
const structures=[],tissueRef={},dropped=[];
gltf.scene.traverse(o=>{
 if(!o.isMesh)return;
 const u=o.userData,name=u.name||o.name,tissue=u.tissue||(u.layer==='skeleton'?'bone':'muscle'),data=read(o),c=center(data.P),part=bodyPart(name,c);
 const side=u.side==='right'?-1:1;
 if(tissue==='eye'||tissue==='tooth'||part==='head'&&!NECK.test(name)){dropped.push({name,shell:'head',data});return;}
 const lum=[];for(let i=0;i<data.C.length;i+=3)lum.push(Math.max(data.C[i],data.C[i+1],data.C[i+2]));
 (tissueRef[tissue]??=[]).push(...lum);
 structures.push({name,tissue,muscle:u.layer!=='skeleton',side,center:c,part,data});
});
for(const t in tissueRef){const s=tissueRef[t].sort((a,b)=>a-b);tissueRef[t]=s[Math.floor(s.length*.98)];}

const buckets=new Map();
function bucket(key){if(!buckets.has(key))buckets.set(key,{names:[],P:[],N:[],C:[],UV:[],crossUV:[],J:[],W:[],I:[],count:0});return buckets.get(key);}
function append(b,{P,N,C,UV,crossUV,I},part,side){
 const base=b.count,n=P.length/3;
 for(let i=0;i<n;i++){
  b.P.push(P[i*3],P[i*3+1],P[i*3+2]);b.N.push(N[i*3],N[i*3+1],N[i*3+2]);b.C.push(C[i*3],C[i*3+1],C[i*3+2]);
  if(UV)b.UV.push(UV[i*2],UV[i*2+1]);
  if(crossUV)b.crossUV.push(crossUV[i*2],crossUV[i*2+1]);
  const ws=skinWeights(part,side,P[i*3+1]);while(ws.length<4)ws.push(['pelvis',0]);
  for(const [k,w] of ws.slice(0,4)){b.J.push(boneIndex[k]);b.W.push(w);}
 }
 for(const v of I)b.I.push(base+v);b.count+=n;
}

// A smooth head replaces the skull, eyes, teeth and facial muscles. It is the outer envelope of
// those structures, measured along rays from the centre of the head and then relaxed.
function headShell(points){
 const c=new T.Box3().setFromArray(points).getCenter(new T.Vector3());c.y+=.02;c.z-=.015;
 let sphere=new T.IcosahedronGeometry(1,22);sphere.deleteAttribute('normal');sphere.deleteAttribute('uv');sphere=mergeVertices(sphere);
 const D=sphere.getAttribute('position').array,nd=D.length/3,np=points.length/3,PD=new Float32Array(np*3),PR=new Float32Array(np),R=new Float32Array(nd);
 for(let i=0;i<np;i++){const x=points[i*3]-c.x,y=points[i*3+1]-c.y,z=points[i*3+2]-c.z,r=Math.hypot(x,y,z);PD[i*3]=x/r;PD[i*3+1]=y/r;PD[i*3+2]=z/r;PR[i]=r;}
 const cone=Math.cos(T.MathUtils.degToRad(5));
 for(let j=0;j<nd;j++){
  const dx=D[j*3],dy=D[j*3+1],dz=D[j*3+2];let best=0;
  for(let i=0;i<np;i++){const d=dx*PD[i*3]+dy*PD[i*3+1]+dz*PD[i*3+2];if(d>cone){const r=PR[i]*d;if(r>best)best=r;}}
  R[j]=best;
 }
 // The source is mirrored at the midline; keep the head symmetric too.
 const key=(x,y,z)=>[x,y,z].map(v=>Math.round(v*1e4)).join(),at=new Map();for(let j=0;j<nd;j++)at.set(key(D[j*3],D[j*3+1],D[j*3+2]),j);
 for(let j=0;j<nd;j++){const m=at.get(key(-D[j*3],D[j*3+1],D[j*3+2]));if(m!==undefined)R[j]=R[m]=Math.max(R[j],R[m]);}
 const I=sphere.getIndex().array,adj=Array.from({length:nd},()=>new Set());
 for(let j=0;j<I.length;j+=3)for(let k=0;k<3;k++){adj[I[j+k]].add(I[j+(k+1)%3]);adj[I[j+k]].add(I[j+(k+2)%3]);}
 const relax=(times,weight)=>{for(let t=0;t<times;t++){const next=R.slice();for(let j=0;j<nd;j++){let sum=0,n=0;for(const k of adj[j])if(R[k]>0){sum+=R[k];n++;}if(n)next[j]=R[j]>0?R[j]+(sum/n-R[j])*weight:sum/n;}R.set(next);}};
 // Preserve the brow, nose, cheek and jaw envelope. The cranium can be
 // smoothed more strongly, without erasing the smaller facial contours.
 relax(RELAX,.5);
 const faceR=R.slice();relax(10,.5);
 for(let j=0;j<nd;j++){
  const front=T.MathUtils.smoothstep(D[j*3+2],.1,.65);
  const face=front*(1-T.MathUtils.smoothstep(D[j*3+1],.45,.8));
  R[j]=T.MathUtils.lerp(R[j],faceR[j],face);
 }
 const P=new Float32Array(nd*3);for(let j=0;j<nd;j++){P[j*3]=c.x+D[j*3]*R[j];P[j*3+1]=c.y+D[j*3+1]*R[j];P[j*3+2]=c.z+D[j*3+2]*R[j];}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(P,3));geo.setIndex(new T.BufferAttribute(Uint32Array.from(I),1));geo.computeVertexNormals();
 const N=geo.getAttribute('normal').array,C=new Float32Array(nd*3);
 for(let j=0;j<nd;j++){C[j*3]=.82+.18*T.MathUtils.smoothstep(D[j*3+1],-.7,.3);C[j*3+1]=1;}
 return {P,N,C,I:Uint32Array.from(I)};
}

// Hands and feet become the smooth surface lying a few millimetres outside their bones, intrinsic
// muscles and tendons: a distance field around those points, polygonized and relaxed.
function fieldShell(points,R,h){
 const box=new T.Box3().setFromArray(points).expandByScalar(R+3*h),c=box.getCenter(new T.Vector3()),dim=box.getSize(new T.Vector3());
 const size=Math.ceil(Math.max(dim.x,dim.y,dim.z)/h)+4,half=size/2,size2=size*size,dist=new Float32Array(size*size2).fill(Infinity),reach=Math.ceil((R+2*h)/h);
 const grid=(v,o)=>(v-o)/h+half;
 for(let i=0;i<points.length;i+=3){
  const gx=grid(points[i],c.x),gy=grid(points[i+1],c.y),gz=grid(points[i+2],c.z);
  for(let z=Math.max(0,Math.floor(gz-reach));z<=Math.min(size-1,Math.ceil(gz+reach));z++)for(let y=Math.max(0,Math.floor(gy-reach));y<=Math.min(size-1,Math.ceil(gy+reach));y++)for(let x=Math.max(0,Math.floor(gx-reach));x<=Math.min(size-1,Math.ceil(gx+reach));x++){
   const d=Math.hypot(x-gx,y-gy,z-gz)*h,q=z*size2+y*size+x;if(d<dist[q])dist[q]=d;
  }
 }
 const mc=new MarchingCubes(size,{flatShading:false},false,false,800000);mc.isolation=0;
 const f=mc.field;for(let q=0;q<dist.length;q++)f[q]=R-Math.min(dist[q],R*3);
 // Blur the field so the surface reads as one soft form rather than a cluster of beads.
 const tmp=new Float32Array(f.length);
 for(let pass=0;pass<3;pass++)for(const step of [1,size,size2]){tmp.set(f);for(let q=step;q<f.length-step;q++)f[q]=(tmp[q-step]+2*tmp[q]+tmp[q+step])/4;}
 mc.update();
 const P=mc.positionArray.slice(0,mc.count*3);
 for(let i=0;i<P.length;i+=3){P[i]=c.x+P[i]*half*h;P[i+1]=c.y+P[i+1]*half*h;P[i+2]=c.z+P[i+2]*half*h;}
 let geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(P,3));geo=mergeVertices(geo,h*.05);
 const pos=geo.getAttribute('position').array,I=geo.getIndex().array,n=pos.length/3,adj=Array.from({length:n},()=>[]);
 for(let j=0;j<I.length;j+=3)for(let k=0;k<3;k++)adj[I[j+k]].push(I[j+(k+1)%3],I[j+(k+2)%3]);
 // Taubin smoothing removes voxel steps without shrinking the shape.
 for(let t=0;t<40;t++)for(const w of [.5,-.53]){const next=pos.slice();for(let v=0;v<n;v++){const a=adj[v];if(!a.length)continue;for(let k=0;k<3;k++){let sum=0;for(const u of a)sum+=pos[u*3+k];next[v*3+k]=pos[v*3+k]+w*(sum/a.length-pos[v*3+k]);}}pos.set(next);}
 // Face outward.
 let volume=0;const a=new T.Vector3(),b=new T.Vector3(),d=new T.Vector3();
 for(let j=0;j<I.length;j+=3){a.fromArray(pos,I[j]*3);b.fromArray(pos,I[j+1]*3);d.fromArray(pos,I[j+2]*3);volume+=a.dot(b.cross(d));}
 if(volume<0)for(let j=0;j<I.length;j+=3){const t=I[j+1];I[j+1]=I[j+2];I[j+2]=t;}
 geo.computeVertexNormals();
 const N=geo.getAttribute('normal').array,C=new Float32Array(n*3);for(let v=0;v<n;v++){C[v*3]=.96;C[v*3+1]=1;}
 const inside=(x,y,z,margin)=>{const gx=Math.round(grid(x,c.x)),gy=Math.round(grid(y,c.y)),gz=Math.round(grid(z,c.z));if(gx<0||gy<0||gz<0||gx>=size||gy>=size||gz>=size)return false;return dist[gz*size2+gy*size+gx]<R-margin;};
 return {P:pos,N,C,I:Uint32Array.from(I),inside};
}
const shellPoints={};
for(const d of dropped)(shellPoints[d.shell]??=[]).push(...d.data.P);
// Hand and foot bones go in whole, forearm and shin bones below the wrist or ankle. Muscles and
// tendons go in a little lower, so the cuff is shaped by bone and tendons dive in smoothly.
const limbOf={hand:'hand',fore:'hand',arm:'hand',foot:'foot',shin:'foot'},cut={hand:WRIST,foot:ANKLE},dive={hand:.025,foot:.05};
for(const s of structures){
 const limb=limbOf[s.part];if(!limb||s.part==='arm')continue;
 const bone=s.tissue!=='muscle',whole=bone&&s.part===limb,below=cut[limb]-(bone?0:dive[limb]),P=s.data.P,points=shellPoints[limb+s.side]??=[];
 for(let i=0;i<P.length;i+=3)if(whole||P[i+1]<below)points.push(P[i],P[i+1],P[i+2]);
}
const shells={head:headShell(Float32Array.from(shellPoints.head))};
for(const s of [-1,1]){shells['hand'+s]=fieldShell(Float32Array.from(shellPoints['hand'+s]),.011,.0035);shells["foot"+s]=fieldShell(Float32Array.from(shellPoints["foot"+s]),.012,.0035);}
// Hide what each limb shell now covers, so tendon ends cannot poke through when wrists and ankles bend.
function clip(s,I){
 const shell=limbOf[s.part]&&shells[limbOf[s.part]+s.side];if(!shell)return I;
 const P=s.data.P,keep=[];
 for(let j=0;j<I.length;j+=3)if(![I[j],I[j+1],I[j+2]].every(v=>shell.inside(P[v*3],P[v*3+1],P[v*3+2],.002)))keep.push(I[j],I[j+1],I[j+2]);
 return Uint32Array.from(keep);
}

// Pass 2: cut, simplify and shade each structure, then file it under its exercise group.
let sourceTris=0,keptTris=0;
for(const s of structures){
 let {P,N,C,I}=s.data,flags=[];sourceTris+=I.length/3;
 I=clip(s,I);if(!I.length){dropped.push({name:s.name,shell:'clipped'});continue;}
 // Open the anterior aponeurotic covering to expose the rectus abdominis.
 if(/external oblique|internal oblique|transversus abdominis/i.test(s.name)){
  const keep=[];for(let j=0;j<I.length;j+=3){const t=[I[j],I[j+1],I[j+2]],x=t.reduce((a,i)=>a+Math.abs(P[i*3]),0)/3,z=t.reduce((a,i)=>a+P[i*3+2],0)/3;if(!(x<.15&&z>.12))keep.push(...t);}
  // Lock the cut edge so simplification cannot turn it into a saw-tooth.
  I=Uint32Array.from(keep);flags=['LockBorder'];
 }
 // Reserve the recovered head budget for broad, visible muscle contours.
 // Internal structures keep the original error bound and group membership.
 const contour=/deltoid|pectoralis major|biceps brachii|rectus femoris|vastus lateralis|gastrocnemius|gluteus maximus/i.test(s.name);
 const simple=simplify(I,P,contour?ERROR*.72:ERROR,0,flags);
 // R: ambient occlusion relative to the tissue's brightest tint, softened for a clay finish.
 // G: 0 for muscle belly, 1 for tendon, fascia, bone and cartilage.
 const id=s.muscle ? muscleGroup(s.name,s.center) : null;
 const limb=upperArmFibers(s) || (id==='forearms' && forearmFibers(s)) || thighFibers(s) || calfFibers(s);
 const surface=limb || pectoralFibers(s) || deltoidFibers(s);
 const shade=new Float32Array(C.length),ref=tissueRef[s.tissue];
 for(let i=0;i<C.length;i+=3){
  const r=C[i],g=C[i+1],ao=Math.min(1,Math.max(C[i],C[i+1],C[i+2])/ref);
  shade[i]=.5+.5*Math.pow(ao,.85);shade[i+1]=s.tissue==='muscle'?T.MathUtils.clamp((g/Math.max(r,1e-4)-.14)/.62,0,1):1;
  if(surface){shade[i+1]=Math.max(shade[i+1],surface.mask(P[i],P[i+1],P[i+2]));shade[i+2]=surface.code/255;}
 }
 const {index,out:[p,n,c]}=compact(simple,[{data:P,size:3,count:P.length/3},{data:N,size:3},{data:shade,size:3}]);
 const b=bucket(id||(s.muscle?'other-muscle':'skeleton'));
 // The deep pectoralis minor shares the chest draw call and uses its rest-position field.
 const data={P:p.data,N:n.data,C:c.data,I:index};
 if(id==='chest' && !surface)data.UV=new Float32Array(2*p.count);
 const render=surface ? refineFiberChart(data,surface,1,limb ? .0027 : undefined) : data;
 if(limb)render.crossUV=limb.crossCoordinates(render.P);
 keptTris+=render.I.length/3;
 b.names.push(s.name);append(b,render,s.part,s.side);
}

for(const [key,shell] of Object.entries(shells)){
 // Spend triangles on the silhouette, not the uniform sampling grid.
 const simple=simplify(shell.I,shell.P,ERROR*(key==='head'?.35:.4));
 const {index,out:[p,n,c]}=compact(simple,[{data:shell.P,size:3,count:shell.P.length/3},{data:shell.N,size:3},{data:shell.C,size:3}]);
 append(bucket('skeleton'),{P:p.data,N:n.data,C:c.data,I:index},key.replace(/-?1$/,''),key.endsWith('-1')?-1:1);keptTris+=index.length/3;
 if(verbose)console.log(key.padEnd(14),String(index.length/3).padStart(7),'shell triangles');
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
 if(fiberStudy && b.UV.length!==2*b.count)throw Error('Incomplete fiber coordinates in '+group);
 addNode({group,structures:b.names,...(fiberStudy?{fiberStudy}:{})},P,I,[...extraUV,...(fiberStudy?[['TEXCOORD_0',Float32Array.from(b.UV),'VEC2']]:[]),['NORMAL',Float32Array.from(b.N),'VEC3'],['COLOR_0',Float32Array.from(b.C),'VEC3'],['JOINTS_0',J,'VEC4'],['WEIGHTS_0',W,'VEC4']]);
 const {index,out:[p,j,w]}=compact(simplify(I,P,PICK_ERROR,.2),[{data:P,size:3,count:P.length/3},{data:J,size:4},{data:W,size:4}]);
 addNode({group,pick:true},p.data,index,[['JOINTS_0',j.data,'VEC4'],['WEIGHTS_0',w.data,'VEC4']]);pickTris+=index.length/3;
 if(verbose)console.log(group.padEnd(14),String(b.I.length/3).padStart(7),'triangles',b.names.length,'structures');
}
doc.getRoot().getAsset().copyright='BodyParts3D (c) The Database Center for Life Science, CC BY 4.0; Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0; Écorché and Muscle Atlas adaptation: CC BY-SA 4.0';
doc.getRoot().getAsset().generator='Muscle Atlas tools/build-body.mjs';
await doc.transform(meshopt({encoder:MeshoptEncoder,level:'high'}));
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const glb=await io.writeBinary(doc);fs.writeFileSync(OUT,glb);
if(verbose)console.log('dropped:',dropped.map(d=>d.name).join(', '));
console.log(`body.glb: ${(glb.byteLength/1048576).toFixed(2)} MB, ${keptTris.toLocaleString()} of ${sourceTris.toLocaleString()} triangles kept, ${pickTris.toLocaleString()} picking triangles, ${buckets.size} groups, ${dropped.length} structures replaced by head, hand and foot shells`);
