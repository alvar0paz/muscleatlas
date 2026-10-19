import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Z=V(0,0,1);
const clamp=T.MathUtils.clamp,smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
// Écorché / BodyParts3D / Z-Anatomy, CC BY-SA 4.0. See assets/ATTRIBUTION.md.
// The original mesh is retained. This runtime adaptation adds skinning weights,
// normalized scale and exercise-group metadata. It is also CC BY-SA 4.0.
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
 if(/carpi|digitorum|pollicis|pronator|supinator|brachioradialis|palmaris/.test(n)&&center.y>1.35)return 'forearms';
 return null;
}
function frame(a,b,front=Z){
 const y=b.clone().sub(a).normalize();let x=y.clone().cross(front).normalize();
 if(x.lengthSq()<.01)x=V(1,0,0).addScaledVector(y,-y.x).normalize();
 return new T.Matrix4().makeBasis(x,y,x.clone().cross(y).normalize()).setPosition(a);
}
export async function createBody(scene,source=null){
 const asset=source||await new GLTFLoader().loadAsync(new URL('./assets/ecorche.glb',import.meta.url).href);
 asset.scene.updateMatrixWorld(true);
 const root=new T.Group();scene.add(root);const bones=[],specs=[],index={},meshes=[],occluders=[],buckets=new Map();
 function bone(name,a,b){index[name]=bones.length;const o=new T.Bone();o.name=name;o.matrixAutoUpdate=false;o.matrix.copy(frame(a,b));root.add(o);bones.push(o);specs.push({name,a,b,length:a.distanceTo(b)});}
 bone('pelvis',V(0,1.78,0),V(0,2.80,0));
 bone('spine',V(0,1.78,0),V(0,2.80,0));
 bone('chest',V(0,1.78,0),V(0,2.80,0));
 bone('head',V(0,2.80,0),V(0,3.17,0));
 const rest={};
 for(const s of [-1,1]){
  const a=rest[s]={hip:V(s*.205,1.78,0),knee:V(s*.16,.91,0),ankle:V(s*.14,.14,0),shoulder:V(s*.32,2.80,0),elbow:V(s*.44,2.23,0),wrist:V(s*.50,1.78,.05)};
  bone('arm'+s,a.elbow,a.shoulder);bone('fore'+s,a.wrist,a.elbow);bone('hand'+s,a.wrist,V(s*.53,1.59,.062));
  bone('thigh'+s,a.knee,a.hip);bone('shin'+s,a.ankle,a.knee);bone('foot'+s,a.ankle,a.ankle.clone().add(V(0,1,0)));
 }
 root.updateMatrixWorld(true);const skeleton=new T.Skeleton(bones);skeleton.calculateInverses();
 asset.scene.traverse(o=>{
  if(!o.isMesh)return;
  const geo=o.geometry.clone();for(const key of ['position','normal']){const a=geo.getAttribute(key),values=[];for(let i=0;i<a.count;i++)values.push(a.getX(i),a.getY(i),a.getZ(i));geo.setAttribute(key,new T.Float32BufferAttribute(values,3));}geo.applyMatrix4(o.matrixWorld);geo.scale(2,2,2);geo.computeBoundingBox();const center=geo.boundingBox.getCenter(V()),name=o.userData.name||o.name,n=name.toLowerCase(),muscle=o.userData.layer!=='skeleton',id=muscle?muscleGroup(name,center):null,s=o.userData.side==='right'?-1:1;
  let part='torso';
  if(/humerus|brachii|brachialis|coracobrachialis|deltoid/.test(n))part='arm';
  else if(/radius|ulna|carpi|pronator|supinator|brachioradialis|palmaris/.test(n)&&center.y>1.4)part='fore';
  else if(center.y<.16)part='foot';
  else if(center.y<.92&&!/femur/.test(n))part='shin';
  else if(/femur|vastus|rectus femoris|biceps femoris|semitendinosus|semimembranosus|sartorius|gracilis|adductor|pectineus|iliotibial/.test(n)&&center.y<2.1&&Math.abs(center.x)<.38)part='thigh';
  else if(center.y<1.82&&Math.abs(center.x)>.44)part='hand';
  else if(center.y<2.24&&center.y>1.4&&Math.abs(center.x)>.35)part='fore';
  else if(center.y>2.98)part='head';
  // Open the anterior aponeurotic covering to expose the rectus abdominis.
  // This anatomical cutaway keeps the actual underlying muscle selectable.
  if(/external oblique|internal oblique|transversus abdominis/.test(n)){
   const pa=geo.getAttribute('position'),ix=geo.getIndex(),keep=[];
   for(let j=0;j<ix.count;j+=3){const tri=[ix.getX(j),ix.getX(j+1),ix.getX(j+2)],x=tri.reduce((v,i)=>v+Math.abs(pa.getX(i)),0)/3,z=tri.reduce((v,i)=>v+pa.getZ(i),0)/3;if(!(x<.15&&z>.12))keep.push(...tri);}
   geo.setIndex(keep);
  }
  if(/gluteus maximus|gluteus medius/.test(n))part='thigh';
  const pos=geo.getAttribute('position'),normal=geo.getAttribute('normal'),col=geo.getAttribute('color'),positions=[],normals=[],colors=[],indices=[],weights=[];
  for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);positions.push(x,y,z);normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));colors.push(col.getX(i),col.getY(i),col.getZ(i));
   let ws=[];const put=(k,w)=>{if(w>0)ws.push([index[k],w]);};
   if(part==='torso'){
    const upper=smooth(2.10,2.67,y),lower=1-smooth(1.76,2.23,y);put('pelvis',lower);put('chest',upper);put('spine',Math.max(0,1-lower-upper));
   }else if(part==='head'){put('head',1);}
   else if(part==='arm'){
    const shoulder=smooth(2.66,2.88,y)*.65,elbow=(1-smooth(2.16,2.32,y))*.5;put('chest',shoulder);put('fore'+s,elbow);put('arm'+s,1-shoulder-elbow);
   }else if(part==='fore'){
    const elbow=smooth(2.17,2.32,y)*.65,wrist=(1-smooth(1.72,1.87,y))*.5;put('arm'+s,elbow);put('hand'+s,wrist);put('fore'+s,1-elbow-wrist);
   }else if(part==='hand'){put('hand'+s,1);}
   else if(part==='thigh'){
    const hip=smooth(1.68,1.97,y),knee=(1-smooth(.85,1.02,y))*.5;put('pelvis',hip);put('shin'+s,knee);put('thigh'+s,1-hip-knee);
   }else if(part==='shin'){
    const knee=smooth(.85,1.01,y)*.5,ankle=(1-smooth(.13,.28,y));put('thigh'+s,knee);put('foot'+s,ankle);put('shin'+s,1-knee-ankle);
   }else put('foot'+s,1);
   const total=ws.reduce((a,b)=>a+b[1],0);while(ws.length<4)ws.push([0,0]);indices.push(...ws.map(w=>w[0]));weights.push(...ws.map(w=>w[1]/total));
  }
  // Use float attributes after flattening the quantized source transforms.
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(indices,4));geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
  for(const key of Object.keys(geo.attributes))if(!['position','normal','color','skinIndex','skinWeight'].includes(key))geo.deleteAttribute(key);
  const key=id||(muscle?'other-muscle':'skeleton');if(!buckets.has(key))buckets.set(key,{geos:[],names:[]});buckets.get(key).geos.push(geo);buckets.get(key).names.push(name);
 });
 for(const [id,{geos,names}] of buckets){
  const mat=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.72,side:T.DoubleSide});
  const m=new T.SkinnedMesh(mergeGeometries(geos),mat);m.name=id;m.userData={muscle:['skeleton','other-muscle'].includes(id)?null:id,structures:names};m.bind(skeleton,new T.Matrix4());m.frustumCulled=false;m.castShadow=true;m.receiveShadow=true;root.add(m);occluders.push(m);if(m.userData.muscle)meshes.push(m);for(const g of geos)g.dispose();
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
  // A single broad bound per merged group avoids expensive per-frame CPU skinning.
  for(const m of occluders){m.boundingSphere=new T.Sphere(V(0,1.4,0),5);m.boundingBox=null;}
 }
 function highlight(id,support=[]){for(const m of meshes){const selected=m.userData.muscle===id,secondary=support.includes(m.userData.muscle);m.material.vertexColors=!selected&&!secondary;m.material.color.set(selected?0xf58d47:secondary?0x96ab79:0xffffff);m.material.emissive.set(selected?0x602610:0);m.material.emissiveIntensity=.12;m.material.needsUpdate=true;}}
 return {root,meshes,occluders,update,highlight,skeleton,structureCount:[...buckets.values()].reduce((n,b)=>n+b.names.length,0)};
}
