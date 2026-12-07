import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.min.js';
import {createBody,pose,cycle,lengths} from '../dist/model.js';
import {bodyLoader,rigBones} from '../dist/anatomy.js';
import {muscles,exercises,coaching} from '../dist/data.js';
const bytes=fs.readFileSync(new URL('../dist/assets/body.glb',import.meta.url));
assert.ok(bytes.byteLength<1250000,'Refined body must stay within its 1.25 MB download budget');
const source=await bodyLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const scene=new THREE.Scene(),body=await createBody(scene,source),ids=new Set(muscles.map(m=>m.id));
assert.equal(body.structureCount,374,'634 source structures less the 260 covered by the head, hand and foot shells');
const triangles=body.occluders.reduce((n,m)=>n+m.geometry.index.count/3,0);assert.ok(triangles<135000,`Render budget exceeded: ${triangles} triangles`);
assert.ok(body.occluders.length<25,'Merge groups to keep draw calls low');
for(const m of body.occluders){const p=m.geometry.getAttribute('position'),w=m.geometry.getAttribute('skinWeight');assert.ok(p.count>0);for(let i=0;i<w.count;i++)assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<1e-5);}
assert.equal(ids.size,16);
for(const m of muscles){assert.ok(exercises[m.exercise]);assert.ok(body.meshes.some(mesh=>mesh.userData.muscle===m.id),`Missing mesh: ${m.id}`);}
let poses=0;
for(const ex of Object.values(exercises)){
 assert.ok(ex.works.every(id=>ids.has(id)));assert.equal(coaching[ex.motion].cues.length,4);
 for(let frame=0;frame<=200;frame++){
  const t=frame/100,p=pose(ex.motion,t);body.update(p);scene.updateMatrixWorld(true);poses++;
  scene.traverse(obj=>assert.ok(obj.matrixWorld.elements.every(Number.isFinite),`${ex.motion} invalid transform at ${t}`));
  for(const s of [-1,1]){const a=p[s];for(const [from,to,len] of [['shoulder','elbow',lengths.upperArm],['elbow','wrist',lengths.forearm],['hip','knee',lengths.thigh],['knee','ankle',lengths.shin]])assert.ok(Math.abs(a[from].distanceTo(a[to])-len)<1e-6,`${ex.motion}: ${from}-${to} stretches at ${t}`);}
  assert.ok(Math.abs(p.hip.distanceTo(p.shoulder)-lengths.spine)<1e-6);
  assert.ok(cycle(t,ex.motion).amount>=0&&cycle(t,ex.motion).amount<=1);
 }
}
for(const motion of ['squat','bridge','fullpushup','crunch','split']){
 for(const s of [-1,1]){const planted=pose(motion,0)[s].ankle;for(const t of [.15,.3,.5,.8,.99])assert.ok(planted.distanceTo(pose(motion,t)[s].ankle)<.025,`${motion}: planted foot slides`);}
}
const plank=pose('plank',.5);for(const s of [-1,1])assert.ok(Math.abs(plank[s].elbow.y-.12)<.02,'Plank elbow should stay on the floor');
const bridge=pose('bridge',.5);assert.ok(bridge.shoulder.y<.26,'Bridge shoulder lifts off floor');
body.highlight('chest',['triceps']);const tint=id=>body.meshes.find(m=>m.userData.muscle===id).material.userData.uniforms.uBase.value.getHex();assert.notEqual(tint('chest'),tint('triceps'));assert.notEqual(tint('triceps'),tint('abs'));
console.log(`PASS: ${ids.size} selectable groups, ${Object.keys(exercises).length} exercises, ${poses} valid poses, fixed bone lengths, planted contacts, four-phase coaching, and distinct highlights.`);
const side=pose('sideplank',.5);
assert.ok(Math.abs(side[-1].knee.y-.12)<.005,'Side-plank support knee must be grounded');
assert.ok(Math.abs(side[-1].elbow.y-.12)<.005,'Side-plank support elbow must be grounded');
for(const type of ['legcurl','leghold','wrist']){const before=pose(type,.99999),after=pose(type,1);for(const s of [-1,1])assert.ok(before[s].wrist.distanceTo(after[s].wrist)<.001,'Arm switch must be continuous');}

for(const key of ['crunch','legraise','twist','pistol','split','lunge'])assert.ok(exercises[key],`Missing requested exercise ${key}`);
for(const t of [.02,.28,.5,.8,.99])assert.ok(pose('pistol',t)[1].ankle.distanceTo(pose('pistol',0)[1].ankle)<.025,'Pistol support foot slides');
assert.ok(pose('crunch',.5).head.y>pose('crunch',0).head.y+.2,'Crunch must curl upper trunk');
assert.ok(pose('legraise',.5)[1].ankle.y>pose('legraise',0)[1].ankle.y+.8,'Leg raise must lift legs');
assert.equal(pose('twist',.5).chestTwist,-pose('twist',1.5).chestTwist);
body.update(pose());scene.updateMatrixWorld(true);
const bounds=new THREE.Box3().setFromObject(body.root);assert.ok(bounds.max.y>3&&bounds.max.y<4,'Anatomical mesh should have human-scale bounds');
const ray=new THREE.Raycaster(new THREE.Vector3(.15,2.60,5),new THREE.Vector3(0,0,-1));
assert.equal(body.pick(ray),'chest','Imported pectoral must be tappable');
console.log('PASS: baked anatomy under budget, normalized skin weights, requested exercise motion, and actual mesh picking.');
const absRay=new THREE.Raycaster(new THREE.Vector3(.075,2.25,5),new THREE.Vector3(0,0,-1));
assert.equal(body.pick(absRay),'abs','Abdominal cutaway must expose selectable rectus');
for(const t of [.15,.3,.5,.8,.99])assert.ok(Math.abs(pose('lunge',t)[-1].ankle.z)<1e-6,'Forward lunge rear foot must stay in place');

// Regression: the replacement curls keep each arm on its own side, maintain
// palm/thigh contact and never sweep across the body at the repetition boundary.
for(const type of ['legcurl','leghold']){
 const base=pose(type,0);
 for(let i=0;i<=200;i++){
  const p=pose(type,i/100);
  assert.ok(p[1].ankle.y>.12,'Working foot should be free to move');
  assert.ok(p[-1].ankle.distanceTo(base[-1].ankle)<1e-6,'Support foot must remain planted');
  assert.ok(p.hip.distanceTo(base.hip)<1e-6,'Pelvis must remain seated');
  for(const s of [-1,1])for(const joint of ['elbow','wrist','hand'])assert.ok(p[s][joint].x*s>.12,`${type}: ${joint} crosses the body`);
  assert.ok(p[1].hand.distanceTo(p[1].knee.clone().add(new THREE.Vector3(0,-.16,-.16)))<.003,'Palm must track underside of thigh');
 }
 assert.ok(pose(type,.5)[1].knee.y>base[1].knee.y+.2,'Working arm must lift the leg');
}
const holdA=pose('leghold',.35),holdB=pose('leghold',.75);
assert.ok(holdA[1].wrist.distanceTo(holdB[1].wrist)<1e-6,'Hold variation must stay still');
assert.equal(exercises.curl.equipment,'Sturdy chair');
assert.ok(!Object.values(exercises).some(ex=>ex.name==='Self-resisted curl'));
console.log('PASS: seated curl and hold retain support, palm contact, arm separation, and loop continuity.');

// The high-detail turntable has its own model/renderer, including tissue groups
// absent from the exercise asset. Check both paths when changing either bake.
const studyRenderer = await import('../dist/anatomy-study.js');
const studyBytes = fs.readFileSync(new URL('../dist/assets/body-study.glb', import.meta.url));
const studyAsset = await studyRenderer.bodyLoader().parseAsync(
  studyBytes.buffer.slice(studyBytes.byteOffset, studyBytes.byteOffset + studyBytes.byteLength), ''
);
const study = await studyRenderer.createBody(new THREE.Scene(), studyAsset);
assert.equal(study.structureCount, 640, 'Expected 634 base structures, four hallux sesamoids, and two intersesamoid ligaments');
const studyGroups = new Set(study.occluders.map(mesh => mesh.name));
for (const name of ['face-muscle', 'cornea', 'sclera', 'tooth', 'cartilage', 'hand-muscle', 'foot-muscle']) {
  assert.ok(studyGroups.has(name), 'Missing study tissue group: ' + name);
}
for (const mesh of study.occluders) {
  assert.equal(mesh.geometry.getAttribute('uv').count, mesh.geometry.getAttribute('position').count);
}
console.log('PASS: complete high-detail study and structure shading attributes.');

// A rest-pose study must have the same world-space shape as its bound rig,
// including node transforms that unpack meshopt-quantized vertices.
const {mountRestBody,footStudyGeometry} = await import('../dist/compare/rest-body.js');
const restScene = new THREE.Scene();
mountRestBody(restScene, studyAsset, studyRenderer);
restScene.updateMatrixWorld(true);
study.root.updateMatrixWorld(true);
assert.equal(restScene.children.length, study.occluders.length);
for (const restMesh of restScene.children) {
  assert.ok(restMesh.isMesh && !restMesh.isSkinnedMesh);
  const boundMesh = study.occluders.find(mesh => mesh.name === restMesh.name);
  const count = restMesh.geometry.getAttribute('position').count;
  for (const vertex of [0, Math.floor(count / 2), count - 1]) {
    const rest = restMesh.localToWorld(restMesh.getVertexPosition(vertex, new THREE.Vector3()));
    const bound = boundMesh.localToWorld(boundMesh.getVertexPosition(vertex, new THREE.Vector3()));
    assert.ok(rest.distanceTo(bound) < .0001, 'Rest-pose transform drift: ' + restMesh.name);
  }
}
console.log('PASS: comparison meshes match the original rig in its rest pose.');

// The first triangle spans both foot clip planes even though none of its
// corners is inside the view. The other triangle is wholly above the knee.
const clipGeometry = new THREE.BufferGeometry();
clipGeometry.setAttribute('position',new THREE.Float32BufferAttribute([
  -.1,.2,0, .3,1.2,0, .1,1.3,.2, .2,1.5,0, .3,1.5,0, .2,1.6,.1
],3));
clipGeometry.setIndex([0,1,2,3,4,5]);
const clipped = footStudyGeometry(new THREE.Mesh(clipGeometry));
assert.deepEqual([...clipped.index.array],[0,1,2]);
assert.equal(clipped.getAttribute('position'),clipGeometry.getAttribute('position'));

// Exercise the actual material hooks together. The facial shaders share one
// Three.js build with the frozen reference and must keep distinct program keys.
const previousFace = await import('../dist/compare/face/previous-materials.js');
const renderSources = [];
studyAsset.scene.traverse(mesh => {
  if (mesh.isMesh && !mesh.userData.pick) renderSources.push(mesh);
});
assert.ok(renderSources.some(mesh => mesh.userData.group === 'lid-margin'));
for (const id of ['face-muscle', 'cornea', 'sclera']) {
  const sourceMesh = renderSources.find(mesh => mesh.userData.group === id);
  const currentMaterial = studyRenderer.createDisplayMaterial(sourceMesh);
  const previousMaterial = previousFace.createDisplayMaterial(sourceMesh);
  assert.notEqual(currentMaterial.customProgramCacheKey(), previousMaterial.customProgramCacheKey());
  const shader = {...THREE.ShaderLib.physical, uniforms: {}};
  currentMaterial.onBeforeCompile(shader);
  assert.ok(!shader.fragmentShader.includes('undefined'), 'Incomplete shader for ' + id);
}
const tissue = renderSources.find(mesh => mesh.userData.group === 'face-muscle');
const colors = tissue.geometry.getAttribute('color');
const fiberClasses = new Set();
for (let index = 0; index < colors.count; index++) fiberClasses.add(Math.round(colors.getZ(index) * 8));
assert.deepEqual([...fiberClasses].sort(), [0,1,2,3,4,5,6,7]);
console.log('PASS: facial tissue classes, lid margins and independent eye and muscle materials.');

// Check the topology of the shipped bake, after meshopt and its node
// transforms. Restricting triangles to a UV region lets us inspect the
// digital ends of the fascia separately from its continuous proximal sheet.
function componentsBySide(mesh, insideRegion, includeVertex = () => true, weldMaterialSeams = false) {
  assert.ok(mesh, 'Expected anatomical geometry');
  const positions = mesh.geometry.getAttribute('position');
  const indices = mesh.geometry.index.array;
  const parents = Array.from({length: positions.count}, (_, i) => i);
  const sides = new Uint8Array(positions.count);
  const included = new Uint8Array(positions.count);
  const used = new Set();
  const coincident = new Map();
  const point = new THREE.Vector3();
  for (let i=0; i<positions.count; i++) {
    point.fromBufferAttribute(positions,i);
    // The original Blender surfaces split vertices at cartilage/cortex boundaries.
    if (weldMaterialSeams) {
      const key = point.toArray().join(',');
      const first = coincident.get(key);
      if (first === undefined) coincident.set(key,i);
      else parents[i] = first;
    }
    mesh.localToWorld(point);
    assert.ok(insideRegion(Math.abs(point.x),point.y,point.z), mesh.name + ' has a vertex outside its anatomical region');
    sides[i] = Number(point.x > 0);
    included[i] = Number(includeVertex(i));
  }
  function root(i) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  }
  for (let i=0; i<indices.length; i+=3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2];
    if (!included[a] || !included[b] || !included[c]) continue;
    assert.ok(sides[a] === sides[b] && sides[a] === sides[c], mesh.name + ' crosses the body midline');
    const component = root(a);
    parents[root(b)] = component;
    parents[root(c)] = component;
    used.add(a); used.add(b); used.add(c);
  }
  const sidesFound = [new Set(), new Set()];
  for (const i of used) sidesFound[sides[i]].add(root(i));
  return sidesFound.map(components => components.size);
}

const fingerRegion = (x,y) => x>.4 && x<.65 && y>1.45 && y<1.65;
const pulleys = restScene.getObjectByName('flexor-pulleys');
assert.deepEqual(componentsBySide(pulleys,fingerRegion),[8,8]);
console.log('PASS: sixteen separate digital flexor pulleys, eight per hand.');

const soleRegion = (x,y,z) => x>.08 && x<.34 && y>0 && y<.06 && z>-.09 && z<.25;
const fascia = restScene.getObjectByName('plantar-aponeurosis');
assert.deepEqual(componentsBySide(fascia,soleRegion),[1,1],'Each plantar sheet should remain connected');
const fasciaUV = fascia.geometry.getAttribute('uv');
assert.deepEqual(componentsBySide(fascia,soleRegion,i => fasciaUV.getY(i)>.25),[5,5],
  'The distal portion of each plantar sheet should reach all five toe bases as separate bundles');
// Both corners of the proximal rim must sit in the calcaneus. A sheet can
// pass the topology checks above while visibly floating below the heel.
const heelProbe = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0,1,0), 0, .16);
const skeleton = restScene.getObjectByName('skeleton');
const fasciaPosition = fascia.geometry.getAttribute('position');
const heelCorners = new Set();
for (let i=0; i<fasciaUV.count; i++) {
  const u = fasciaUV.getX(i), v = fasciaUV.getY(i);
  if ((u>.001 && u<.999) || Math.abs(v-.012)>.00005) continue;
  const p = fascia.localToWorld(new THREE.Vector3().fromBufferAttribute(fasciaPosition,i));
  heelProbe.ray.origin.set(p.x,-.01,p.z);
  const contact = heelProbe.intersectObject(skeleton,false)[0];
  assert.ok(contact && Math.abs(contact.point.y-p.y)<.0016 && p.y>=contact.point.y-.00005,
    'Proximal fascial rim should enter the calcaneal surface');
  heelCorners.add(Math.sign(p.x)+','+Math.round(u));
}
assert.equal(heelCorners.size,4,'Missing medial or lateral heel attachment');
const ankleRegion = (x,y,z) => x>.055 && x<.27 && y>.145 && y<.28 && z>-.09 && z<.12;
const ankleBands = restScene.getObjectByName('ankle-retinaculum');
assert.deepEqual(componentsBySide(ankleBands,ankleRegion),[1,1],'Expected one extensor band per ankle');
console.log('PASS: connected plantar sheets, ten distal bundles and paired anterior ankle bands.');

const sesamoids = restScene.getObjectByName('hallux-sesamoids');
const metatarsals = restScene.getObjectByName('hallux-metatarsals');
const halluxPhalanges = restScene.getObjectByName('hallux-phalanges');
const sesamoidRegion = (x,y,z) => x>.12 && x<.25 && y>-.005 && y<.09 && z>.14 && z<.27;
assert.deepEqual(componentsBySide(sesamoids,sesamoidRegion,undefined,true),[2,2],
  'The study should have separate medial and lateral sesamoids beneath each first metatarsal');
assert.deepEqual(componentsBySide(metatarsals,(x,y,z) => x>.07 && x<.27 && y>-.005 && y<.17 && z>-.02 && z<.28,undefined,true),[1,1]);
assert.deepEqual(componentsBySide(halluxPhalanges,(x,y,z) => x>.12 && x<.31 && y>-.005 && y<.12 && z>.17 && z<.41,undefined,true),[2,2]);
for (const boneMesh of [metatarsals,sesamoids,halluxPhalanges]) {
  const color = boneMesh.geometry.getAttribute('color');
  const surfaceTypes = new Set();
  for (let i=0; i<color.count; i++) surfaceTypes.add(Math.round(color.getZ(i)));
  assert.deepEqual([...surfaceTypes].sort(),[0,1],boneMesh.name + ' should retain both cortex and articular facets');
  const shader = {...THREE.ShaderLib.standard,uniforms:{}};
  boneMesh.material.onBeforeCompile(shader);
  assert.ok(shader.uniforms.atlasArticularTint && shader.uniforms.jointRestMatrix);
}
// In v14 the long flexor and short flexor met the fused plantar head. Even
// the separate source meshes can sink into each other at the cartilage caps.
const plantarProbe=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,1,0),0,.2);
for (const side of [-1,1]) {
  let samples=0, nearContact=0;
  for (let x=.15; x<.235; x+=.003) for (let z=.177; z<.240; z+=.003) {
    plantarProbe.ray.origin.set(x*side,-.02,z);
    const cap=plantarProbe.intersectObject(sesamoids,false).at(-1);
    if (!cap) continue;
    const head=plantarProbe.intersectObject(metatarsals,false)[0];
    if (!head) continue;
    const clearance=head.point.y-cap.point.y;
    assert.ok(clearance>-.0004,'Sesamoid intersects the first metatarsal');
    if (clearance<.001) nearContact++;
    samples++;
  }
  assert.ok(samples>30 && nearContact>5,'Both foot joints should have close articular contact');
}
console.log('PASS: separate hallux bones, articular patches and close joint contact in both feet.');

// A floating band and a band crossing the articular facets can both look
// attached from the plantar view. Check the actual terminal rings from the
// baked mesh against the inward-facing cortical wall at each end.
const ligament=restScene.getObjectByName('intersesamoid-ligament');
assert.deepEqual(componentsBySide(ligament,sesamoidRegion,undefined,true),[1,1]);
const ligUV=ligament.geometry.attributes.uv;
const ligP=ligament.geometry.attributes.position;
const insertions=[0,0,0,0];
const probe=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(),0,.0012);
const outward=new THREE.Vector3();
for(let i=0;i<ligUV.count;i++){
  const u=ligUV.getX(i),v=ligUV.getY(i);
  if((u>.001 && u<.999)||v<.2||v>.8)continue;
  ligament.localToWorld(probe.ray.origin.fromBufferAttribute(ligP,i));
  const side=Math.sign(probe.ray.origin.x),end=u>.5?1:0;
  outward.set(.933*side,0,-.359).multiplyScalar(end?-1:1).normalize();
  probe.ray.direction.copy(outward);
  const hit=probe.intersectObject(sesamoids,false)[0];
  assert.ok(hit && hit.face.normal.clone().transformDirection(sesamoids.matrixWorld).dot(outward)>0,
    'Ligament endpoint must sit just inside a facing sesamoid wall');
  assert.ok(sesamoids.geometry.attributes.color.getZ(hit.face.a)<.01,
    'Ligament footprint must meet cortex outside the articular facet');
  insertions[(side>0?2:0)+end]++;
}
assert.ok(insertions.every(count=>count>=3),'Missing ligament footprint samples');

const {mountHalluxFlexor}=await import('../dist/compare/hallux-flexor.js');
const previousFoot=fs.readFileSync(new URL('../dist/assets/foot-study-v15.glb',import.meta.url));
const oldAsset=await studyRenderer.bodyLoader().parseAsync(previousFoot.buffer.slice(
  previousFoot.byteOffset,previousFoot.byteOffset+previousFoot.byteLength),'');
const oldScene=new THREE.Scene();
mountRestBody(oldScene,oldAsset,studyRenderer);
assert.equal(oldScene.getObjectByName('intersesamoid-ligament'),undefined);
const flexor=mountHalluxFlexor(oldScene);
const flexorSpan=new THREE.Box3(), flexorPoint=new THREE.Vector3();
for(const i of flexor.geometry.index.array){
  flexorSpan.expandByPoint(flexorPoint.fromBufferAttribute(flexor.geometry.attributes.position,i).applyMatrix4(flexor.matrix));
}
assert.ok(flexorSpan.max.y>.62 && flexorSpan.max.z>.28 && flexorSpan.min.y<.02 && flexorSpan.min.x>0,
  'The isolated long flexor should include its left toe insertion and lower-leg belly');
oldScene.updateMatrixWorld(true);
// Through the visible groove the long flexor should pass beneath the band,
// which in turn must clear the plantar surface of the first metatarsal.
let grooveSections=0;
for(let x=.171; x<.206; x+=.0015) for(let z=.183; z<.214; z+=.0015){
  plantarProbe.ray.origin.set(x,-.02,z);
  const band=plantarProbe.intersectObject(ligament,false);
  if(band.length<2)continue;
  const head=plantarProbe.intersectObject(metatarsals,false)[0];
  assert.ok(!head || head.point.y>=band.at(-1).point.y,'Ligament crosses first metatarsal');
  const tendon=plantarProbe.intersectObject(flexor,false).at(-1);
  if(!tendon)continue;
  assert.ok(tendon.point.y<=band[0].point.y,'Ligament crosses the isolated long flexor');
  if(head)grooveSections++;
}
assert.ok(grooveSections>10,'Missing sections through the tendon, ligament and metatarsal');
console.log('PASS: bilateral cortical footprints and clear passage for the long flexor beneath the ligament.');

// The original tint marked the palmar sheet and long distal tendons as
// red muscle. Verify the connective-tissue channel in the shipped asset.
const distalClasses = new Set();
const point = new THREE.Vector3();
for (const mesh of renderSources.filter(m => ['hand-muscle','other-muscle','forearms'].includes(m.userData.group))) {
  const color = mesh.geometry.getAttribute('color');
  const position = mesh.geometry.getAttribute('position');
  for (let i = 0; i < color.count; i++) {
    const code = Math.round(255 * color.getZ(i));
    const longDigitalTendon = [169,170,171,172,177,178,179,180,181,182].includes(code);
    const handClass = mesh.userData.fiberStudy === 'arms'
      ? (code === 168 ? 8 : longDigitalTendon ? 1 : 0)
      : Math.round(8 * color.getZ(i));
    if (handClass !== 1 && handClass !== 8) continue;
    mesh.localToWorld(point.fromBufferAttribute(position, i));
    if (point.y >= 1.73) continue;
    assert.ok(color.getY(i) > .98, 'Distal hand tendon classified as muscle');
    distalClasses.add(handClass);
  }
}
assert.deepEqual([...distalClasses].sort(), [1, 8], 'Missing distal tendons or palmar sheet');

// The old tint marked several toe tendons as muscle. Check the decoded
// material masks in the distal forefoot and the two Achilles tendons.
const footClasses = [new Set(), new Set()];
for (const mesh of renderSources) {
  const color = mesh.geometry.getAttribute('color');
  const position = mesh.geometry.getAttribute('position');
  for (let i = 0; i < color.count; i++) {
    const id = Math.round(255 * color.getZ(i));
    if (id !== 4 && id !== 8) continue;
    mesh.localToWorld(point.fromBufferAttribute(position, i));
    if (id === 4 && !(point.y < .15 && point.z > .23)) continue;
    assert.ok(color.getY(i) > .98, 'A distal foot tendon has a muscle-belly tint');
    footClasses[Number(point.x > 0)].add(id);
  }
}
for (const classes of footClasses) assert.deepEqual([...classes].sort(), [4, 8]);

// A shared chart and material should survive both levels of simplification,
// including skinning, and both regional exports should select their own finish.
for (const asset of [source, studyAsset]) {
  asset.scene.updateMatrixWorld(true);
  for (const [group, portions] of [['chest',[91,92,93]],['shoulders',[94,95,96]]]) {
    const mesh=asset.scene.getObjectByName(group);
    assert.equal(mesh.userData.fiberStudy, 'chest-shoulders');
    const {uv,color,position}=mesh.geometry.attributes;
    assert.equal(uv.count, position.count);
    const extents=new Map(), point=new THREE.Vector3();
    for(let i=0;i<position.count;i++){
      const code=Math.round(color.getZ(i)*255);
      if(!portions.includes(code))continue;
      point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      const key=code+'/'+Math.sign(point.x);
      const range=extents.get(key)??[1,-1,1,-1,1,-1];
      for(const [j,v] of [uv.getX(i),uv.getY(i),color.getY(i)].entries()){
        assert.ok(Number.isFinite(v));
        range[2*j]=Math.min(range[2*j],v);range[2*j+1]=Math.max(range[2*j+1],v);
      }
      extents.set(key,range);
    }
    for(const part of portions)for(const side of [-1,1]){
      const range=extents.get(part+'/'+side);
      assert.ok(range && range[1]-range[0]>.025 && range[3]-range[2]>.045,'Collapsed fascicle chart '+part);
      assert.ok(range[4]<.13 && range[5]>.55,'Missing attachment transition '+part);
    }
  }
}
console.log('PASS: bilateral pectoral and deltoid fiber fields and attachment masks in both shipped bodies.');

// Both physical coordinates must cover every named muscle on both sides.
// Loss of the second chart can leave a plausible anterior view and rings on
// the flanks, so exercise and study assets are both checked after decoding.
const legParts={
  quads:[100,101,102,103], hamstrings:[104,105,106,107],
  adductors:[108,109,110,111,112,113,114], calves:[130,131,132,133]
};
for(const asset of [source,studyAsset]){
  asset.scene.updateMatrixWorld(true);
  for(const [group,codes] of Object.entries(legParts)){
    const mesh=asset.scene.getObjectByName(group);
    assert.equal(mesh.userData.fiberStudy,'thighs-calves');
    const {position,uv,uv1,color}=mesh.geometry.attributes;
    assert.equal(uv1.count,position.count);
    assert.equal(uv.count,position.count);
    const stats=new Map(), p=new THREE.Vector3();
    for(let i=0;i<position.count;i++){
      const code=Math.round(color.getZ(i)*255);
      assert.ok(codes.includes(code),'Unexpected structure in '+group);
      p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      const key=code+'/'+Math.sign(p.x);
      const bounds=stats.get(key)??[1,0,1,0,1,0,1,0];
      [uv.getX(i),uv1.getX(i),uv.getY(i),color.getY(i)].forEach((value,c)=>{
        assert.ok(value>=0 && value<=1);
        bounds[2*c]=Math.min(bounds[2*c],value);
        bounds[2*c+1]=Math.max(bounds[2*c+1],value);
      });
      assert.ok(Math.abs(uv.getY(i)-uv1.getY(i))<.0005,'Charts disagree along muscle length');
      stats.set(key,bounds);
    }
    for(const code of codes)for(const side of [-1,1]){
      const b=stats.get(code+'/'+side);
      assert.ok(b && b[1]-b[0]>.015 && b[3]-b[2]>.014 && b[5]-b[4]>.055,'Degenerate leg atlas chart '+code);
      assert.ok(b[6]<.25 && b[7]>.47,'Missing contractile or connective tissue '+code);
    }
  }
}
console.log('PASS: 38 bilateral leg muscles with paired fiber fields and graded tendon masks at both levels of detail.');

// The two releases use different muscle batching in the hand. In the exercise
// mesh a small visible part of the thumb abductor shares the forearm draw call.
for (const asset of [source, studyAsset]) {
  const forearmCount = asset === source ? 24 : 23;
  const bones=rigBones(), indexExtensorSides=new Set();
  const armParts = {
    biceps: [140,141,142,143], triceps: [144,145,146,147],
    forearms: Array.from({length:forearmCount}, (_,i) => i+160)
  };
  for (const [group,codes] of Object.entries(armParts)) {
    const mesh=asset.scene.getObjectByName(group);
    assert.equal(mesh.userData.fiberStudy,'arms');
    const {position,color,uv,uv1}=mesh.geometry.attributes;
    assert.equal(position.count,uv.count);
    assert.equal(position.count,uv1.count);
    const measured=new Map(), p=new THREE.Vector3();
    for (let i=0;i<position.count;i++) {
      p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      const code=Math.round(255*color.getZ(i));
      assert.ok(codes.includes(code),'Unexpected muscle ID in '+group);
      const key=code+'/'+Math.sign(p.x);
      if (code===179 && p.y>1.88) {
        const {skinWeight,skinIndex}=mesh.geometry.attributes;
        const joint=skinIndex.getX(i);
        assert.equal(bones[joint].name,'fore'+Math.sign(p.x),'Index extensor origin must move with its forearm');
        assert.ok(skinWeight.getX(i)>.99);
        indexExtensorSides.add(Math.sign(p.x));
      }
      const fields=[uv.getX(i),uv1.getX(i),uv.getY(i)];
      assert.ok(Math.abs(uv1.getY(i)-fields[2])<.0005,'Paired arm charts disagree along a bundle');
      const bounds=measured.get(key) ?? fields.map(()=>[1,0]);
      fields.forEach((field,j)=>{
        assert.ok(field>=0 && field<=1);
        bounds[j]=[Math.min(bounds[j][0],field),Math.max(bounds[j][1],field)];
      });
      measured.set(key,bounds);
    }
    for (const code of codes) for (const side of [-1,1]) {
      const bounds=measured.get(code+'/'+side);
      assert.ok(bounds && bounds.every(([min,max])=>max-min>.001),'Missing arm fiber field '+code+' on side '+side);
    }
  }
  assert.equal(indexExtensorSides.size,2,'Both index extensor origins are visible');
}
console.log('PASS: all upper-arm and forearm fiber charts survive bilateral skinning and mesh compression.');
