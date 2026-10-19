import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createBody,pose,cycle,lengths} from '../dist/model.js';
import {muscles,exercises,coaching} from '../dist/data.js';
const scene=new THREE.Scene(),body=createBody(scene),ids=new Set(muscles.map(m=>m.id));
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
for(const motion of ['squat','bridge','fullpushup']){
 for(const s of [-1,1]){const planted=pose(motion,0)[s].ankle;for(const t of [.15,.3,.5,.8,.99])assert.ok(planted.distanceTo(pose(motion,t)[s].ankle)<.025,`${motion}: planted foot slides`);}
}
const plank=pose('plank',.5);for(const s of [-1,1])assert.ok(Math.abs(plank[s].elbow.y-.12)<.02,'Plank elbow should stay on the floor');
const bridge=pose('bridge',.5);assert.ok(bridge.shoulder.y<.26,'Bridge shoulder lifts off floor');
body.highlight('chest',['triceps']);assert.notEqual(body.meshes.find(m=>m.userData.muscle==='chest').material.color.getHex(),body.meshes.find(m=>m.userData.muscle==='triceps').material.color.getHex());
console.log(`PASS: ${ids.size} selectable groups, ${Object.keys(exercises).length} exercises, ${poses} valid poses, fixed bone lengths, planted contacts, four-phase coaching, and distinct highlights.`);
const side=pose('sideplank',.5);
assert.ok(Math.abs(side[-1].knee.y-.12)<.005,'Side-plank support knee must be grounded');
assert.ok(Math.abs(side[-1].elbow.y-.12)<.005,'Side-plank support elbow must be grounded');
for(const type of ['curl','wrist']){const before=pose(type,.99999),after=pose(type,1);for(const s of [-1,1])assert.ok(before[s].wrist.distanceTo(after[s].wrist)<.001,'Arm switch must be continuous');}
