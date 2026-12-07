// The 3D stage: renderer, lights, the anatomical body, camera, picking, the demo player
// and the joint guides. It knows nothing about the page around it; pages talk to it
// through the object createViewer returns and the onPick / onView / onFrame callbacks.
import * as THREE from './vendor/three.module.min.js';
import {createBody,pose,cycle,jointAngle} from './model.js?v=chest-shoulders-1';

// Motions held still rather than repeated, seated on the chair, shown close up, or done standing.
export const HOLDS=['plank','sideplank','leghold'];
const SEATED=['legcurl','leghold'],DETAIL=['calf','toeraise','wrist'],
 UPRIGHT=['legcurl','leghold','wrist','squat','calf','lateral','reverse','toeraise','pistol','split','lunge'];
// Where Setup, Move, Hold and Return start within one repetition.
const PHASE_STARTS={hold:[.02,.22,.5,.92],rep:[.02,.28,.50,.80]};
const CAMERA_ANGLES={side:Math.PI/2,front:0,angle:.78};

export function createViewer(el,{onPick,onView,onFrame}={}){
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(32,1,.1,100),
  renderer=new THREE.WebGLRenderer({antialias:true,alpha:true}),
  raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
 el.append(renderer.domElement);

 scene.add(new THREE.HemisphereLight(0xfffcf1,0x858071,1.35));
 const key=new THREE.DirectionalLight(0xfff5e7,2.35);key.position.set(-3,6,5);key.castShadow=true;key.shadow.mapSize.set(2048,2048);
 key.shadow.camera.left=-4;key.shadow.camera.right=4;key.shadow.camera.top=5;key.shadow.camera.bottom=-4;key.shadow.normalBias=.025;key.shadow.bias=-.0005;key.shadow.radius=4;scene.add(key);
 const fill=new THREE.DirectionalLight(0xffffff,.95);fill.position.set(4,3,-2);scene.add(fill);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.ShadowMaterial({opacity:.075}));floor.rotation.x=-Math.PI/2;floor.position.y=.015;floor.receiveShadow=true;scene.add(floor);

 // A lightweight chair makes the seated support and floor contacts explicit.
 const chair=new THREE.Group(),chairMaterial=new THREE.MeshStandardMaterial({color:0x7a8067,roughness:.85});
 const chairPart=(w,h,d,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),chairMaterial);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;chair.add(m);};
 chairPart(.94,.10,.76,0,.82,-.16);
 for(const x of [-.4,.4])for(const z of [-.46,.14])chairPart(.065,.77,.065,x,.385,z);
 for(const x of [-.4,.4])chairPart(.065,.90,.065,x,1.24,-.46);
 chairPart(.82,.28,.065,0,1.55,-.46);chair.visible=false;scene.add(chair);

 const ring=new THREE.Mesh(new THREE.RingGeometry(.75,.757,96),new THREE.MeshBasicMaterial({color:0xa9b099,transparent:true,opacity:.35,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.017;scene.add(ring);
 const outer=new THREE.Mesh(new THREE.RingGeometry(1.1,1.104,96),new THREE.MeshBasicMaterial({color:0xb3baa4,transparent:true,opacity:.22,side:THREE.DoubleSide}));outer.rotation.x=-Math.PI/2;outer.position.y=.018;scene.add(outer);

 // Joint guides: a dashed line through three joints, the spine line and three dots.
 const guideGroup=new THREE.Group(),guideDots=[];scene.add(guideGroup);guideGroup.visible=false;
 const guideLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]),new THREE.LineDashedMaterial({color:0x385d3b,dashSize:.05,gapSize:.035,depthTest:false,transparent:true,opacity:.75}));guideLine.renderOrder=8;guideGroup.add(guideLine);
 const spineLine=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]),new THREE.LineDashedMaterial({color:0xc47b3f,dashSize:.06,gapSize:.04,depthTest:false,transparent:true,opacity:.65}));spineLine.renderOrder=8;guideGroup.add(spineLine);
 for(let i=0;i<3;i++){const dot=new THREE.Mesh(new THREE.SphereGeometry(.021,12,10),new THREE.MeshBasicMaterial({color:0x365d36,depthTest:false}));dot.renderOrder=9;guideGroup.add(dot);guideDots.push(dot);}

 // Leader-line anchors: for each tracked muscle, the centre of its left and right halves in the
 // standing pose, computed once. Each frame they are projected to the stage; the side further
 // right on screen is used, and a raycast every few frames hides muscles facing away.
 let tracked=[],anchors=new Map(),seen=new Map(),tick=0;
 const projected=new THREE.Vector3(),toAnchor=new THREE.Vector3();
 function anchorsFor(id){
  if(anchors.has(id))return anchors.get(id);
  const sides=[[new THREE.Vector3(),0],[new THREE.Vector3(),0]],v=new THREE.Vector3();
  for(const m of body.meshes.filter(x=>x.userData.muscle===id)){
   const pos=m.geometry.getAttribute('position'),step=Math.max(1,Math.floor(pos.count/600));
   m.updateMatrixWorld(true);
   for(let i=0;i<pos.count;i+=step){v.fromBufferAttribute(pos,i);m.applyBoneTransform(i,v).applyMatrix4(m.matrixWorld);const s=sides[v.x<0?0:1];s[0].add(v);s[1]++;}
  }
  const out=sides.filter(([,n])=>n).map(([sum,n])=>sum.divideScalar(n));
  anchors.set(id,out);return out;
 }
 function labelPositions(){
  if(demo()||!tracked.length)return null;
  const w=el.clientWidth,h=el.clientHeight,check=tick++%6===0;
  return tracked.map(id=>{
   let best=null;
   for(const a of anchorsFor(id)){projected.copy(a).project(camera);const x=(projected.x+1)/2*w,y=(1-projected.y)/2*h;if(!best||x>best.x)best={id,x,y,point:a};}
   if(!best)return {id,visible:false};
   if(check){toAnchor.copy(best.point).sub(camera.position).normalize();raycaster.set(camera.position,toAnchor);seen.set(id,body.pick(raycaster)===id);}
   return {id,x:best.x,y:best.y,visible:!!seen.get(id)};
  });
 }

 let body=null,highlight=null,motion=null,joint='elbow',angle=.08,desiredAngle=.08,elevation=0,zoom=1,shift=0,targetShift=0,raf=0,last=performance.now();
 const target=new THREE.Vector3(),cam=new THREE.Vector3();
 const v={playing:true,speed:1,progress:0,guides:true};
 const demo=()=>motion!==null;
 const clampElevation=e=>Math.max(-.45,Math.min(.7,e));
 const turned=()=>onView?.(v);

 function jointPoints(p){
  const a=p[p[1].shoulder.x>=p[-1].shoulder.x?1:-1];
  if(joint==='elbow')return [a.shoulder,a.elbow,a.wrist];
  if(joint==='wrist')return [a.elbow,a.wrist,a.hand];
  if(joint==='hip')return [a.hip.clone().add(p.shoulder.clone().sub(p.hip)),a.hip,a.knee];
  if(joint==='ankle')return [a.knee,a.ankle,a.ankle.clone().add(new THREE.Vector3(0,-.24*Math.sin(p.footTilt||0),.24*Math.cos(p.footTilt||0)))];
  return [a.hip,a.knee,a.ankle];
 }
 function updateGuides(p){
  guideGroup.visible=demo()&&v.guides;if(!guideGroup.visible)return null;
  const pts=jointPoints(p);
  guideLine.geometry.setFromPoints(pts);guideLine.computeLineDistances();spineLine.geometry.setFromPoints([p.head,p.chestCenter||p.shoulder,p.hip]);spineLine.computeLineDistances();guideDots.forEach((d,i)=>d.position.copy(pts[i]));
  return `${joint[0].toUpperCase()+joint.slice(1)} ${jointAngle(...pts)}° · illustrated pose`;
 }

 // With a panel open beside the stage, the view slides sideways so the panel does not cover the body.
 const applyShift=()=>{const w=el.clientWidth,h=el.clientHeight;if(shift)camera.setViewOffset(w,h,shift,0,w,h);else camera.clearViewOffset();};
 const resize=()=>{const w=el.clientWidth,h=el.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();applyShift();};
 const observer=new ResizeObserver(resize);

 // Hover picking runs at most once per frame, against the body's low-poly picking proxies.
 let down=null,dragging=false,lastX=0,lastY=0,hover=null;
 const aim=(x,y)=>{const r=el.getBoundingClientRect();pointer.set((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1);raycaster.setFromCamera(pointer,camera);return body.pick(raycaster);};
 function pickHover(){if(!hover||demo()||down)return;const id=aim(hover.x,hover.y);hover=null;el.style.cursor=id?'pointer':'grab';}
 function bindPointer(){
  el.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY};lastX=e.clientX;lastY=e.clientY;dragging=false;el.setPointerCapture(e.pointerId);});
  el.addEventListener('pointermove',e=>{if(down){if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>5)dragging=true;if(dragging){desiredAngle-=(e.clientX-lastX)*.009;elevation=clampElevation(elevation+(e.clientY-lastY)*.003);turned();}lastX=e.clientX;lastY=e.clientY;}else if(!demo())hover={x:e.clientX,y:e.clientY};});
  el.addEventListener('pointerup',e=>{if(down&&!dragging&&!demo()){const id=aim(e.clientX,e.clientY);if(id)onPick?.(id);}down=null;dragging=false;el.style.cursor='grab';});
  el.addEventListener('pointercancel',()=>{down=null;dragging=false;});
  el.addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();zoom=Math.max(.7,Math.min(1.4,zoom+e.deltaY*.002));}},{passive:false});
 }

 function frame(now){
  raf=requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.05);last=now;draw(dt);
 }
 function draw(dt){
  if(demo()&&v.playing)v.progress+=dt*v.speed/(HOLDS.includes(motion)?8:6.8);
  angle+=(desiredAngle-angle)*Math.min(1,dt*8);
  const floorDemo=demo()&&!UPRIGHT.includes(motion);
  const p=pose(demo()?motion:'stand',v.progress);body.update(p);chair.visible=demo()&&SEATED.includes(motion);ring.visible=outer.visible=!demo();const jointText=updateGuides(p);
  const detail=demo()&&DETAIL.includes(motion),seated=demo()&&SEATED.includes(motion);
  const centerY=seated?1.18:detail?(['calf','toeraise'].includes(motion)?.65:2.25):floorDemo?.65:1.82;target.set(0,centerY,0);
  const narrow=Math.max(1,.70/camera.aspect);
  const dist=(seated?6.4:detail?(['calf','toeraise'].includes(motion)?3.6:4.5):floorDemo?Math.max(4.2,(['birddog','pulldown'].includes(motion)?8.6:6.8)/camera.aspect):7.7)*(floorDemo?1:narrow)*zoom;
  cam.set(Math.sin(angle)*dist,centerY+((demo()?.12:.19)+elevation)*dist,Math.cos(angle)*dist);camera.position.copy(cam);camera.lookAt(target);
  onFrame?.({dt,progress:v.progress,state:demo()?cycle(v.progress,motion):null,jointText,seated,detail,labels:labelPositions()});
  if(targetShift!==shift){shift+=(targetShift-shift)*Math.min(1,dt*9);if(Math.abs(targetShift-shift)<.3)shift=targetShift;applyShift();}
  pickHover();renderer.render(scene,camera);
 }

 // defineProperties, not Object.assign: assign would copy the getters below as fixed values.
 Object.defineProperties(v,Object.getOwnPropertyDescriptors({
  // Resolves once the body model has loaded and the loop is running.
  ready:(async()=>{
   body=await createBody(scene);body.update(pose());if(highlight)body.highlight(...highlight);
   observer.observe(el);resize();bindPointer();camera.position.set(0,3.3,8);
   // Start at the view chosen before loading (a back-facing plate starts from the back), matching its poster.
   angle=desiredAngle;raf=requestAnimationFrame(frame);return v;
  })(),
  get loaded(){return body!==null;},
  get facingBack(){return Math.cos(desiredAngle)<0;},
  get demo(){return demo();},
  highlight(id,supporting=[]){highlight=[id,supporting];body?.highlight(id,supporting);},
  // Muscles whose screen positions onFrame reports as `labels` while the body stands (not in a demo).
  track(ids){tracked=[...ids];seen=new Map();tick=0;},
  // Turn to a rotation in radians (0 front, PI back), or by a step; tilt adds to the elevation.
  turnTo(a){desiredAngle=a;turned();},
  turnBy(d){desiredAngle+=d;turned();},
  tilt(d){elevation=clampElevation(elevation+d);turned();},
  face(back){desiredAngle=back?Math.PI:.08;elevation=0;zoom=1;turned();},
  reset(){desiredAngle=0;elevation=0;zoom=1;turned();},
  setCamera(view){desiredAngle=CAMERA_ANGLES[view];elevation=0;turned();},
  setShift(px){targetShift=px;},
  // Render the current view at once, with the camera already at its target, and return the image.
  snapshot(type='image/webp',quality=.86){angle=desiredAngle;draw(0);return renderer.domElement.toDataURL(type,quality);},
  // Start the demonstration of a motion, or pass null to return to the standing body.
  setMotion(next,{joint:j='elbow',camera:view,back=false}={}){
   motion=next;joint=j;v.progress=0;elevation=0;zoom=1;
   if(next===null){v.playing=true;guideGroup.visible=false;desiredAngle=back?Math.PI:.08;turned();}
   else if(view)v.setCamera(view);
  },
  // Jump to Setup (0), Move (1), Hold (2) or Return (3) of the current repetition.
  seekPhase(i){v.progress=Math.floor(v.progress)+(HOLDS.includes(motion)?PHASE_STARTS.hold:PHASE_STARTS.rep)[i];},
  seek(fraction){v.progress=Math.floor(v.progress)+Math.min(.99999,fraction);},
  destroy(){cancelAnimationFrame(raf);observer.disconnect();renderer.dispose();renderer.domElement.remove();}
 }));
 return v;
}
