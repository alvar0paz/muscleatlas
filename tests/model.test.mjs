import assert from 'node:assert/strict';
import * as THREE from '../dist/vendor/three.module.js';
import {createBody,pose} from '../dist/model.js';
import {muscles,exercises} from '../dist/data.js';
const scene=new THREE.Scene(),body=createBody(scene);
const ids=new Set(muscles.map(m=>m.id));
assert.equal(ids.size,15);
for(const m of muscles){assert.ok(exercises[m.exercise],`Missing exercise for ${m.id}`);assert.ok(body.meshes.some(mesh=>mesh.userData.muscle===m.id),`Missing selectable mesh for ${m.id}`);}
for(const ex of Object.values(exercises)){
 assert.ok(ex.works.every(id=>ids.has(id)));
 for(let frame=0;frame<=200;frame++){
  const p=pose(ex.motion,frame/100);body.update(p);scene.updateMatrixWorld(true);
  scene.traverse(obj=>assert.ok(obj.matrixWorld.elements.every(Number.isFinite),`${ex.motion} produces a nonfinite transform at frame ${frame}`));
 }
}
body.highlight('chest',['triceps']);
const chest=body.meshes.find(m=>m.userData.muscle==='chest'),arm=body.meshes.find(m=>m.userData.muscle==='triceps');
assert.notEqual(chest.material.color.getHex(),arm.material.color.getHex());
console.log('PASS: 15 muscle groups, all exercise mappings, 2,211 animation poses, and distinct highlights.');
