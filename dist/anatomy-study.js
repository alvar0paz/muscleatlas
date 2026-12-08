import {fascicleMaterial} from './fascicle-material.js?v=arms-1';
import {handCoordinates, prepareHandFibers, finishHandFibers, handColor, handRoughness, pulleyVertex, pulleySurface, pulleyRelief} from './hand-tissue.js';
import {prepareFoot,finishFoot,footColor,footRoughness,fasciaVarying,fasciaSurface,fasciaNormal} from './foot-tissue.js';
import {facialCoordinates, facialSurface} from './face-fiber-shader.js';
import {intersesamoidMaterial} from './intersesamoid-material.js';
import {prepareJointSurface} from './hallux-surface.js';
import {createEyeMaterial} from './eye-study.js';
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {MeshoptDecoder} from './vendor/meshopt_decoder.module.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Z=V(0,0,1);
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
// Écorché / BodyParts3D / Z-Anatomy, CC BY-SA 4.0. See assets/ATTRIBUTION.md.
// assets/body-study.glb is baked from assets/ecorche.glb by tools/build-body-study.mjs: simplified meshes,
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
// The bake preserves source occlusion in R and connective tissue tint in G.
// Muscle UVs are local coordinates derived from each named mesh's shapes and axes.
export const palette={
 muscle:[0x98403a,0xe3d8c8],bone:[0xdacbb1,0xdacbb1],
 selected:[0xe88b43,0xf5e3c9],support:[0x91a579,0xe4e5cf]
};
const surfaceTissues={
 skeleton:{color:palette.bone[0],roughness:.68},
 'hallux-metatarsals':{color:palette.bone[0],roughness:.68},
 'hallux-phalanges':{color:palette.bone[0],roughness:.68},
 'hallux-sesamoids':{color:palette.bone[0],roughness:.68},
 cartilage:{color:0xc9d2cd,roughness:.42},
 tooth:{color:0xe7dcc4,roughness:.29},
 sclera:{color:0xe1dcd1,roughness:.29},
 cornea:{color:0xffffff,roughness:.19},
 'lid-margin':{color:0xb07068,roughness:.37},
 'flexor-pulleys':{color:0xc3a48d,roughness:.46},
 'ankle-retinaculum':{color:0xcdb6a2,roughness:.46},
 'intersesamoid-ligament':{color:0xd4bfa4,roughness:.42},
 'plantar-aponeurosis':{color:0xd0bbaa,roughness:.43}
};
const unselectableMuscles=new Set(['other-muscle','face-muscle','hand-muscle','foot-muscle']);

// Decode the bake's softened ambient-occlusion channel and apply it at r169's
// indirect lighting stage, so cavities still respond to direct studio light.
const tissueOcclusion = `
float atlasAO = pow(saturate(2.0 * vColor.r - 1.0), 1.0 / .85);
reflectedLight.indirectDiffuse *= atlasAO;
#ifdef USE_CLEARCOAT
 clearcoatSpecularIndirect *= atlasAO;
#endif
#ifdef USE_ENVMAP
 float atlasDotNV = saturate(dot(geometryNormal, geometryViewDir));
 reflectedLight.indirectSpecular *= computeSpecularOcclusion(atlasDotNV, atlasAO, material.roughness);
#endif
`;

function surfaceMaterial(id,source){
 if(id==='cornea'||id==='sclera')return createEyeMaterial(id,source,tissueOcclusion);
 const {color,roughness}=surfaceTissues[id];
 if(id==='intersesamoid-ligament')return intersesamoidMaterial(color,roughness,tissueOcclusion);
 const fascia=id==='plantar-aponeurosis';
 const jointBone=id.startsWith('hallux-');
 const parameters={color,roughness,vertexColors:true,side:T.DoubleSide};
 const material=fascia ? new T.MeshPhysicalMaterial({...parameters,anisotropy:.44,ior:1.4}) : new T.MeshStandardMaterial(parameters);
 const pulley=id==='flexor-pulleys' || id==='ankle-retinaculum';
 material.customProgramCacheKey=()=> fascia ? 'atlas-plantar-fascia-v1' : pulley ? 'atlas-annular-pulley-v2' : jointBone ? 'atlas-hallux-articulation' : 'atlas-hard-tissue';
 material.onBeforeCompile=shader=>{
  if(pulley){
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+pulleyVertex)
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvPulleyUv=uv;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+pulleyVertex)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor-=.055*pulleyBundle;')
    .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+pulleyRelief);
  }
  if(fascia){
   shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+fasciaVarying)
    .replace('#include <begin_vertex>','#include <begin_vertex>\nvFasciaUv=uv;');
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+fasciaVarying)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor-=.045*fascialField;')
    .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+fasciaNormal);
  }
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <color_fragment>',fascia?fasciaSurface:pulley?pulleySurface:'')
   .replace('#include <aomap_fragment>',tissueOcclusion);
  if(jointBone){
   // The source mesh assigns different materials to the articular patch and cortex.
   // Its blue attribute preserves that boundary independently of baked occlusion (R).
   const facetTint=new T.Vector3().setFromColor(new T.Color(0xd4d8cc));
   facetTint.divide(new T.Vector3().setFromColor(new T.Color(color)));
   prepareJointSurface(shader,source.matrixWorld,facetTint);
  }
 };
 return material;
}

const fanGroups=['chest','shoulders','lats'];
function muscleMaterial(id,restMatrix){
 const uniforms={
  uBase:{value:new T.Color(palette.muscle[0])},uPale:{value:new T.Color(palette.muscle[1])},
  uFanGroup:{value:fanGroups.indexOf(id)},uRestMatrix:{value:restMatrix.clone()}
 };
 const material=new T.MeshPhysicalMaterial({
  vertexColors:true,roughness:.52,ior:1.4,anisotropy:.48,side:T.DoubleSide
 });
 material.userData.uniforms=uniforms;
 const isFace=id==='face-muscle';
 const hasHandTissue=['hand-muscle','forearms','other-muscle'].includes(id);
 const hasFootTissue=['foot-muscle','calves','shins','other-muscle'].includes(id);
 material.customProgramCacheKey=()=> isFace ? 'atlas-facial-fibers-v1' : 'atlas-structure-v4-hand'+Number(hasHandTissue)+'-foot'+Number(hasFootTissue);
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
uniform mat4 uRestMatrix;
varying vec3 vTissuePosition;
varying vec2 vFiberCoordinates;`).replace('#include <begin_vertex>',`#include <begin_vertex>
vTissuePosition=(uRestMatrix*vec4(position,1.0)).xyz;
vFiberCoordinates=vec2(uv.x,uv.y*2.0);`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
uniform vec3 uBase, uPale;
uniform float uFanGroup;
varying vec3 vTissuePosition;
varying vec2 vFiberCoordinates;

float transverseCoordinate(){
 vec3 p=vTissuePosition;
 float x=abs(p.x);
 // Broad fibers converge toward the humeral attachment on these three groups.
 if(uFanGroup==0.0) return atan(p.y-2.76,x-.49)*.093+p.z*.04;
 if(uFanGroup==1.0) return atan(x-.51,p.y-2.43)*.094+p.z*.083;
 if(uFanGroup==2.0) return atan(p.y-2.67,x-.44)*.093+p.z*.04;
 return vFiberCoordinates.x;
}
${isFace ? facialCoordinates : ''}
${hasHandTissue ? handCoordinates : ''}
float resolvedWave(float phase){
 return sin(phase)*(1.0-smoothstep(.75,2.7,fwidth(phase)));
}
`).replace('#include <color_fragment>',isFace ? facialSurface : `
float tendon=smoothstep(.10,.86,vColor.g);
float across=transverseCoordinate(), along=vFiberCoordinates.y;
${hasHandTissue ? prepareHandFibers : ''}
${hasFootTissue ? prepareFoot : ''}
// Slight deviation follows the length of a bundle, while narrower strands run
// inside it. Each frequency fades separately before it reaches the pixel limit.
float phase=across*600.0+.38*sin(along*22.0+across*45.0);
float bundle=resolvedWave(phase);
float fine=resolvedWave(phase*3.65+.55*sin(along*30.0+across*84.0));
float relief=mix(bundle+.23*fine,.30*bundle+.24*fine,tendon);
${hasHandTissue ? finishHandFibers : ''}
${hasFootTissue ? finishFoot : ''}
// Fine fibers change the reflection and relief more than the pigment.
diffuseColor.rgb*=mix(uBase,uPale,tendon)*(1.0+.036*relief);
${hasHandTissue ? handColor : ''}
${hasFootTissue ? footColor : ''}
`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=mix(.52,.34,tendon)-.018*bundle;
${hasHandTissue ? handRoughness : ''}
${hasFootTissue ? footRoughness : ''}
`).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
vec3 rx=cross(dy,normal), ry=cross(normal,dx);
float det=dot(dx,rx);
vec3 gradient=(rx*dFdx(relief)+ry*dFdy(relief))/max(abs(det),1e-8)*sign(det);
normal=normalize(normal-.00016*gradient);
// Level curves of the transverse coordinate follow the bundle, including
// circular and fan-shaped muscles. Feed this direction to Three's optical model.
vec3 transverse=rx*dFdx(across)+ry*dFdy(across);
${hasFootTissue ? 'if(footTube) transverse=rx*footSlope.x+ry*footSlope.y;' : ''}
vec3 fiber=cross(normal,transverse);
if(dot(fiber,fiber)<1e-25){
 vec3 axis=abs(normal.y)<.90?vec3(0.,1.,0.):vec3(1.,0.,0.);
 fiber=cross(normal,axis);
}
tbn=mat3(normalize(fiber),normalize(cross(normal,fiber)),normal);
`).replace('#include <aomap_fragment>',tissueOcclusion);
 };
 return material;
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
 return surfaceTissues[id] ? surfaceMaterial(id,source) : muscleMaterial(id, source.matrixWorld);
}
export async function createBody(scene,source=null){
 const asset=source||await bodyLoader().loadAsync(new URL('./assets/body-study.glb?study=arms-1',import.meta.url).href);
 asset.scene.updateMatrixWorld(true);
 const root=new T.Group();scene.add(root);const bones=[],specs=rigBones(),index={},meshes=[],occluders=[],proxies=[],pickers=[];
 for(const sp of specs){index[sp.name]=bones.length;const o=new T.Bone();o.name=sp.name;o.matrixAutoUpdate=false;o.matrix.copy(frame(sp.a,sp.b));root.add(o);bones.push(o);}
 root.updateMatrixWorld(true);const skeleton=new T.Skeleton(bones);skeleton.calculateInverses();const posed=new Float32Array(bones.length*16);
 const sources=[];asset.scene.traverse(o=>{if(o.isMesh)sources.push(o);});
 for(const o of sources){
  const {group:id,pick}=o.userData;
  const muscle=surfaceTissues[id]||unselectableMuscles.has(id)?null:id;
  const material=pick?new T.MeshBasicMaterial():createDisplayMaterial(o);
  const m=new T.SkinnedMesh(o.geometry,material);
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
