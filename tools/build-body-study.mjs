// Bakes dist/assets/body-study.glb from the unchanged Écorché model in dist/assets/ecorche.glb.
// Run `npm run build:study` after changing the rig rules in dist/anatomy-study.js.
//
// Retain the source anatomy, with extra precision in the head, hands and feet.
// Bake skin weights, structure-relative tissue coordinates and lower-cost picking proxies offline.
import fs from 'node:fs';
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
function bucket(key){if(!buckets.has(key))buckets.set(key,{names:[],P:[],N:[],C:[],UV:[],J:[],W:[],I:[],count:0});return buckets.get(key);}
function append(b,{P,N,C,UV,I},part,side){
 const base=b.count,n=P.length/3;
 for(let i=0;i<n;i++){
  b.P.push(P[i*3],P[i*3+1],P[i*3+2]);b.N.push(N[i*3],N[i*3+1],N[i*3+2]);b.C.push(C[i*3],C[i*3+1],0);b.UV.push(UV[i*2],UV[i*2+1]);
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
 if(s.tissue==='eye')return /cornea/i.test(s.name)?'cornea':'sclera';
 if(s.tissue==='bone')return 'skeleton';
 if(s.tissue!=='muscle')return s.tissue;
 if(s.part==='head'&&!neck.test(s.name))return 'face-muscle';
 if(s.part==='hand')return 'hand-muscle';
 if(s.part==='foot')return 'foot-muscle';
 return muscleGroup(s.name,s.center)||'other-muscle';
}

// Pass 2: cut, simplify and shade each structure, then file it under its exercise group.
let sourceTris=0,keptTris=0;
for(const s of structures){
 let {P,N,C,I}=s.data,flags=[];sourceTris+=I.length/3;
 // Open the anterior aponeurotic covering to expose the rectus abdominis.
 if(/external oblique|internal oblique|transversus abdominis/i.test(s.name)){
  const keep=[];for(let j=0;j<I.length;j+=3){const t=[I[j],I[j+1],I[j+2]],x=t.reduce((a,i)=>a+Math.abs(P[i*3]),0)/3,z=t.reduce((a,i)=>a+P[i*3+2],0)/3;if(!(x<.15&&z>.12))keep.push(...t);}
  // Lock the cut edge so simplification cannot turn it into a saw-tooth.
  I=Uint32Array.from(keep);flags=['LockBorder'];
 }
 const fine=['head','hand','foot'].includes(s.part);

 // R: ambient occlusion relative to the tissue's brightest tint, softened for a clay finish.
 // G: belly-to-tendon blend for muscle, normalized radius across the cornea for the eye.
 const shade=new Float32Array(C.length),ref=tissueRef[s.tissue],group=renderGroup(s);
 const size=s.bounds.getSize(new T.Vector3());
 for(let i=0;i<C.length;i+=3){
  const r=C[i],g=C[i+1],ao=Math.min(1,Math.max(C[i],C[i+1],C[i+2])/ref);
  shade[i]=.5+.5*Math.pow(ao,.85);shade[i+1]=s.tissue==='muscle'?T.MathUtils.clamp((g/Math.max(r,1e-4)-.14)/.62,0,1):1;
  if(group==='cornea')shade[i+1]=Math.min(1,Math.hypot(2*(P[i]-s.center.x)/size.x,2*(P[i+1]-s.center.y)/size.y));
 }
 const simple=simplifySurface(I,P,N,shade,fine?DETAIL_ERROR:BODY_ERROR,flags);
 const {index,out:[p,n,c]}=compact(simple,[{data:P,size:3,count:P.length/3},{data:N,size:3},{data:shade,size:3}]);
 keptTris+=index.length/3;
 const b=bucket(group);
 b.names.push(s.name);append(b,{P:p.data,N:n.data,C:c.data,UV:tissueCoordinates(s,p.data),I:index},s.part,s.side);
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
 addNode({group,structures:b.names},P,I,[['NORMAL',Float32Array.from(b.N),'VEC3'],['COLOR_0',Float32Array.from(b.C),'VEC3'],['TEXCOORD_0',Float32Array.from(b.UV),'VEC2'],['JOINTS_0',J,'VEC4'],['WEIGHTS_0',W,'VEC4']]);
 const {index,out:[p,j,w]}=compact(simplify(I,P,PICK_ERROR,.04),[{data:P,size:3,count:P.length/3},{data:J,size:4},{data:W,size:4}]);
 addNode({group,pick:true},p.data,index,[['JOINTS_0',j.data,'VEC4'],['WEIGHTS_0',w.data,'VEC4']]);pickTris+=index.length/3;
 if(verbose)console.log(group.padEnd(14),String(b.I.length/3).padStart(7),'triangles',b.names.length,'structures');
}
doc.getRoot().getAsset().copyright='BodyParts3D (c) The Database Center for Life Science, CC BY 4.0; Z-Anatomy by Gauthier Kervyn, CC BY-SA 4.0; Écorché and Muscle Atlas adaptation: CC BY-SA 4.0';
doc.getRoot().getAsset().generator='Muscle Atlas tools/build-body-study.mjs';
await doc.transform(meshopt({encoder:MeshoptEncoder,level:'high',quantizePosition:16}));
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const glb=await io.writeBinary(doc);fs.writeFileSync(OUT,glb);
console.log(`body-study.glb: ${glb.byteLength} bytes, ${keptTris.toLocaleString()} of ${sourceTris.toLocaleString()} triangles, ${pickTris.toLocaleString()} picking triangles, ${buckets.size} groups, ${structures.length} source structures`);
