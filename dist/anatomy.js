import {fascicleMaterial} from './fascicle-material.js?v=arms-1';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {MeshoptDecoder} from './vendor/meshopt_decoder.module.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Z=V(0,0,1);
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
// Écorché / BodyParts3D / Z-Anatomy, CC BY-SA 4.0. See assets/ATTRIBUTION.md.
// assets/body.glb is baked from assets/ecorche.glb by tools/build-body.mjs: simplified meshes,
// skinning weights and exercise groups, with runtime tissue shading. It is also CC BY-SA 4.0.
export function muscleGroup(name,center){
 const n=name.toLowerCase();
 if(/pectoralis/.test(n))return 'chest';
 if(/deltoid/.test(n))return 'shoulders';
 if(/biceps brachii|brachialis|coracobrachialis/.test(n))return 'biceps';
 if(/triceps|anconeus/.test(n))return 'triceps';
 if(/trapezius|rhomboid|levator scapula/.test(n))return 'upperback';
 if(/latissimus/.test(n))return 'lats';
 if(/rectus abdominis/.test(n))return 'abs';
 if(/oblique|transversus abdominis|serratus anterior/.test(n))return 'obliques';
 if(/iliocostalis|longissimus|spinalis|multifidus|quadratus lumborum|thoracolumbar|rotatores/.test(n))return 'lowerback';
 if(/gluteus|piriformis|tensor fascia/.test(n))return 'glutes';
 if(/vastus|rectus femoris/.test(n))return 'quads';
 if(/biceps femoris|semitendinosus|semimembranosus/.test(n))return 'hamstrings';
 if(/adductor|gracilis|pectineus|sartorius/.test(n)&&center.y<2.1&&Math.abs(center.x)<.38)return 'adductors';
 if(/gastrocnemius|soleus|plantaris/.test(n))return 'calves';
 if(/tibialis anterior|extensor hallucis|fibularis/.test(n))return 'shins';
 if(/carpi|digitorum|pollicis|pronator|supinator|brachioradialis|palmaris|extensor indicis|extensor digiti minimi/.test(n)&&center.y>1.35)return 'forearms';
 return null;
}
// Rig segment each structure follows, from its name and bounding-box centre (baked by the build tool).
export function bodyPart(name,center){
 const n=name.toLowerCase();
 if(/gluteus maximus|gluteus medius/.test(n))return 'thigh';
 if(/humerus|brachii|brachialis|coracobrachialis|deltoid/.test(n))return 'arm';
 if(/radius|ulna|carpi|pronator|supinator|brachioradialis|palmaris|extensor indicis|extensor digiti minimi/.test(n)&&center.y>1.4)return 'fore';
 if(center.y<.16)return 'foot';
 if(center.y<.92&&!/femur/.test(n))return 'shin';
 if(/femur|vastus|rectus femoris|biceps femoris|semitendinosus|semimembranosus|sartorius|gracilis|adductor|pectineus|iliotibial/.test(n)&&center.y<2.1&&Math.abs(center.x)<.38)return 'thigh';
 if(center.y<1.82&&Math.abs(center.x)>.44)return 'hand';
 if(center.y<2.24&&center.y>1.4&&Math.abs(center.x)>.35)return 'fore';
 if(center.y>2.98)return 'head';
 return 'torso';
}
// Bone order is shared with the baked skinIndex attribute; append new bones at the end.
export function rigBones(){
 const list=[['pelvis',V(0,1.78,0),V(0,2.80,0)],['spine',V(0,1.78,0),V(0,2.80,0)],['chest',V(0,1.78,0),V(0,2.80,0)],['head',V(0,2.80,0),V(0,3.17,0)]];
 for(const s of [-1,1]){
  const a={hip:V(s*.205,1.78,0),knee:V(s*.16,.91,0),ankle:V(s*.14,.14,0),shoulder:V(s*.32,2.80,0),elbow:V(s*.44,2.23,0),wrist:V(s*.50,1.78,.05)};
  list.push(['arm'+s,a.elbow,a.shoulder],['fore'+s,a.wrist,a.elbow],['hand'+s,a.wrist,V(s*.53,1.59,.062)],['thigh'+s,a.knee,a.hip],['shin'+s,a.ankle,a.knee],['foot'+s,a.ankle,a.ankle.clone().add(V(0,1,0))]);
 }
 return list.map(([name,a,b])=>({name,a,b,length:a.distanceTo(b)}));
}
export function skinWeights(part,s,y){
 const ws=[],put=(k,w)=>{if(w>0)ws.push([k,w]);};
 if(part==='torso'){const upper=smooth(2.10,2.67,y),lower=1-smooth(1.76,2.23,y);put('pelvis',lower);put('chest',upper);put('spine',Math.max(0,1-lower-upper));}
 else if(part==='head')put('head',1);
 else if(part==='arm'){const shoulder=smooth(2.66,2.88,y)*.65,elbow=(1-smooth(2.16,2.32,y))*.5;put('chest',shoulder);put('fore'+s,elbow);put('arm'+s,1-shoulder-elbow);}
 else if(part==='fore'){const elbow=smooth(2.17,2.32,y)*.65,wrist=(1-smooth(1.72,1.87,y))*.5;put('arm'+s,elbow);put('hand'+s,wrist);put('fore'+s,1-elbow-wrist);}
 else if(part==='hand')put('hand'+s,1);
 else if(part==='thigh'){const hip=smooth(1.68,1.97,y),knee=(1-smooth(.85,1.02,y))*.5;put('pelvis',hip);put('shin'+s,knee);put('thigh'+s,1-hip-knee);}
 else if(part==='shin'){const knee=smooth(.85,1.01,y)*.5,ankle=1-smooth(.13,.28,y);put('thigh'+s,knee);put('foot'+s,ankle);put('shin'+s,1-knee-ankle);}
 else put('foot'+s,1);
 const total=ws.reduce((a,b)=>a+b[1],0);return ws.map(([k,w])=>[k,w/total]);
}
// Vertex R stores softened occlusion; G separates muscle belly from connective tissue.
// Fibers are illustrative surface detail, not a map of individual anatomical fascicles.
export const palette={muscle:[0xa65043,0xeee2cc],bone:[0xe8dfd0,0xe8dfd0],selected:[0xe88b43,0xf5e3c9],support:[0x91a579,0xe4e5cf]};
const fiberGroups=['chest','shoulders','obliques','upperback','lats'];
function tissueMaterial([base,pale],id,restMatrix){
 const tissue=id!=='skeleton';
 const uniforms={uBase:{value:new T.Color(base)},uPale:{value:new T.Color(pale)},uTissue:{value:tissue?1:0},uFiberGroup:{value:fiberGroups.indexOf(id)},uRestMatrix:{value:restMatrix.clone()}};
 const m=new T.MeshStandardMaterial({vertexColors:true,roughness:.73,metalness:0,side:T.DoubleSide});
 m.userData.uniforms=uniforms;
 m.customProgramCacheKey=()=> 'atlas-tissue-fibers-v1';
 m.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  // Use unposed, dequantized coordinates: the pattern follows the skinned surface.
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
uniform mat4 uRestMatrix;
varying vec3 vTissuePosition;`).replace('#include <begin_vertex>',`#include <begin_vertex>
vTissuePosition=(uRestMatrix*vec4(position,1.0)).xyz;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform vec3 uBase, uPale;
uniform float uTissue, uFiberGroup;
varying vec3 vTissuePosition;
float fiberPhase(vec3 p){
 float x=abs(p.x), y=p.y, z=p.z;
 // Broad fan patterns on the chest and shoulder; diagonal flanks/back;
 // lengthwise bundles on the limbs. Mirrored in the anatomical rest pose.
 if(uFiberGroup==0.0) return atan(y-2.76,x-.49)*30.0+z*12.0;
 if(uFiberGroup==1.0) return atan(x-.51,y-2.43)*32.0+z*35.0;
 if(uFiberGroup==2.0) return (y+x*.82+z*.28)*205.0;
 if(uFiberGroup==3.0) return (y-x*.64+z*.22)*190.0;
 if(uFiberGroup==4.0) return atan(y-2.67,x-.44)*33.0+z*12.0;
 return (x+z*.65+.018*sin(y*4.5))*310.0;
}
`).replace('#include <color_fragment>',`
float tendon=smoothstep(.12,.82,vColor.g);
float belly=(1.0-smoothstep(.18,.7,vColor.g))*uTissue;
float phase=fiberPhase(vTissuePosition);
// Fade before the fibers become sub-pixel; avoid moire at whole-body scale.
float resolved=1.0-smoothstep(.8,2.8,fwidth(phase));
float strands=sin(phase+.24*sin(phase*.37+vTissuePosition.y*7.0));
float fiber=strands*resolved*belly;
float cavity=mix(vColor.r,clamp((vColor.r-.5)*2.0,0.0,1.0)*.66+.34,uTissue);
diffuseColor.rgb*=mix(uBase,uPale,tendon)*cavity*(1.0+.075*fiber);
`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
// Screen-space surface gradient adds shallow relief without vertices or textures.
vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
vec3 rx=cross(dy,normal), ry=cross(normal,dx);
float det=dot(dx,rx);
vec3 grad=(rx*dFdx(fiber)+ry*dFdy(fiber))/max(abs(det),1e-8)*sign(det);
normal=normalize(normal-.00045*grad);
`);
 };
 return m;
}
function frame(a,b,front=Z){
 const y=b.clone().sub(a).normalize();let x=y.clone().cross(front).normalize();
 if(x.lengthSq()<.01)x=V(1,0,0).addScaledVector(y,-y.x).normalize();
 return new T.Matrix4().makeBasis(x,y,x.clone().cross(y).normalize()).setPosition(a);
}
export function bodyLoader(){return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);}
export function createDisplayMaterial(source) {
 const id = source.userData.group;
 if (['chest-shoulders','thighs-calves','arms'].includes(source.userData.fiberStudy)) return fascicleMaterial(source, palette.muscle);
 return tissueMaterial(id === 'skeleton' ? palette.bone : palette.muscle, id, source.matrixWorld);
}
export async function createBody(scene,source=null){
 const asset=source||await bodyLoader().loadAsync(new URL('./assets/body.glb?study=arms-1',import.meta.url).href);
 asset.scene.updateMatrixWorld(true);
 const root=new T.Group();scene.add(root);const bones=[],specs=rigBones(),index={},meshes=[],occluders=[],proxies=[],pickers=[];
 for(const sp of specs){index[sp.name]=bones.length;const o=new T.Bone();o.name=sp.name;o.matrixAutoUpdate=false;o.matrix.copy(frame(sp.a,sp.b));root.add(o);bones.push(o);}
 root.updateMatrixWorld(true);const skeleton=new T.Skeleton(bones);skeleton.calculateInverses();const posed=new Float32Array(bones.length*16);
 const sources=[];asset.scene.traverse(o=>{if(o.isMesh)sources.push(o);});
 for(const o of sources){
  const {group:id,pick}=o.userData,muscle=['skeleton','other-muscle'].includes(id)?null:id;
  const m=new T.SkinnedMesh(o.geometry,pick?new T.MeshBasicMaterial():createDisplayMaterial(o));
  // Baked positions are quantized; the node matrix restores metres, so bind with it.
  m.name=id;m.matrixAutoUpdate=false;m.matrix.copy(o.matrixWorld);m.userData={muscle,structures:o.userData.structures||[]};
  root.add(m);m.updateMatrixWorld(true);m.bind(skeleton,m.matrixWorld.clone());m.frustumCulled=false;
  if(pick){m.visible=false;proxies.push(m);continue;}
  m.castShadow=true;m.receiveShadow=true;occluders.push(m);if(muscle)meshes.push(m);
 }
 function update(p){
  const up=p.shoulder.clone().sub(p.hip).normalize(),right=p[1].hip.clone().sub(p[-1].hip).normalize(),front=right.clone().cross(up).normalize();
  const qBend=new T.Quaternion().setFromAxisAngle(right,p.spineBend||0),qTwist=new T.Quaternion().setFromAxisAngle(up,p.chestTwist||0);
  function set(name,a,b,f=front){const i=index[name];bones[i].matrix.copy(frame(a,b,f));bones[i].matrix.scale(V(1,a.distanceTo(b)/specs[i].length,1));}
  set('pelvis',p.hip,p.shoulder);set('spine',p.hip,p.shoulder);
  const chestUp=up.clone().applyQuaternion(qBend),chestFront=front.clone().applyQuaternion(qBend).applyQuaternion(qTwist),chestBase=p.hip.clone().addScaledVector(up,.45),chestEnd=chestBase.clone().addScaledVector(chestUp,.67);
  // Rotate around the mid spine, keeping the pelvis stable for crunches and twists.
  const chestOrigin=chestBase.clone().addScaledVector(chestUp,-.45);
  set('chest',chestOrigin,chestOrigin.clone().addScaledVector(chestUp,1.12),chestFront);
  set('head',chestEnd,chestEnd.clone().addScaledVector(chestUp,.37),chestFront);
  for(const s of [-1,1]){const a=p[s];set('arm'+s,a.elbow,a.shoulder);set('fore'+s,a.wrist,a.elbow);set('hand'+s,a.wrist,a.hand,p.handFront?.[s]||front);set('thigh'+s,a.knee,a.hip);set('shin'+s,a.ankle,a.knee);
   const foot=bones[index['foot'+s]],rot=new T.Euler(...(p.footAngles?.[s]||[p.footTilt||0,0,0]));foot.matrix.makeRotationFromEuler(rot).setPosition(a.ankle);
  }
  root.updateMatrixWorld(true);skeleton.update();
  // Re-skin the picking proxies only when the pose changes; the explorer pose is static.
  const now=skeleton.boneMatrices;if(now.some((v,i)=>Math.abs(v-posed[i])>1e-6)){posed.set(now);pickers.length=0;}
 }
 // Picking uses low-poly proxies, skinned once on the CPU for the current pose and then cached.
 function pick(raycaster){
  if(!pickers.length)for(const m of proxies){
   const src=m.geometry,pos=src.getAttribute('position'),out=new Float32Array(pos.count*3),v=V();
   for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i);m.applyBoneTransform(i,v).applyMatrix4(m.matrixWorld).toArray(out,i*3);}
   const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(out,3));geo.setIndex(src.getIndex());geo.computeBoundingSphere();
   const proxy=new T.Mesh(geo);proxy.userData=m.userData;pickers.push(proxy);
  }
  const hit=raycaster.intersectObjects(pickers,false)[0];return hit?hit.object.userData.muscle:null;
 }
 function highlight(id,support=[]){for(const m of meshes){const u=m.material.userData.uniforms,c=m.userData.muscle===id?palette.selected:support.includes(m.userData.muscle)?palette.support:palette.muscle;u.uBase.value.set(c[0]);u.uPale.value.set(c[1]);}}
 return {root,meshes,occluders,update,pick,highlight,skeleton,structureCount:occluders.reduce((n,m)=>n+m.userData.structures.length,0)};
}
