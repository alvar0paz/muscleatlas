import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Scene,Vector3} from '../dist/vendor/three.module.min.js';
import * as anatomy from '../dist/anatomy-study.js';
import {mountRestBody} from '../dist/compare/rest-body.js';
import {armViews,armFocusVisible} from '../dist/compare/arm-dissection.js';

async function open(name) {
  const bytes = await readFile(new URL('../dist/assets/'+name+'.glb', import.meta.url));
  const gltf = await anatomy.bodyLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const scene = new Scene();
  mountRestBody(scene,gltf,anatomy);
  scene.updateMatrixWorld(true);
  return {scene,bytes};
}
const baseline = await open('arm-study-v18');
assert.equal(createHash('sha256').update(baseline.bytes).digest('hex'),
  '96e0942db64ade1eef82cd1050d2c7c0160941ca8beecfeba3d5015787a80306',
  'The left pane must match the archived cut from 2ea2483.');
const revised = await open('arm-study-v19');

function focusAnatomy(scene,view) {
  return scene.children.filter(m=>armFocusVisible(view,m.userData.armLayer))
    .flatMap(m=>m.userData.structures).sort();
}
for (const view of Object.keys(armViews)) {
  const previous = focusAnatomy(baseline.scene,view);
  assert.ok(previous.length>0,'Empty preset '+view);
  assert.deepEqual(focusAnatomy(revised.scene,view),previous,'Unequal dissection depth in '+view);
}
assert.deepEqual(focusAnatomy(revised.scene,'pronator-quadratus'),['Left pronator quadratus']);
assert.deepEqual(focusAnatomy(revised.scene,'deep-forearm'),
  ['Left flexor digitorum profundus','Left flexor pollicis longus','Left pronator quadratus','Left supinator']);
assert.equal(focusAnatomy(revised.scene,'arm').length,31);
for (const name of ['Left extensor indicis','Left extensor digiti minimi']) {
  assert.ok(focusAnatomy(revised.scene,'extensors').includes(name));
}
assert.ok(!focusAnatomy(revised.scene,'flexors').includes('Left brachioradialis'));

// Compare actual triangles and per-vertex render attributes against the live
// body bake. Index renumbering and cyclic rotations during compression are
// permitted. Reversed triangle winding or a missing fingertip slip must fail.
function triangleDigest(scene,group) {
  const triangles = [], point = new Vector3();
  for (const mesh of scene.children.filter(m=>m.name===group)) {
    const geometry=mesh.geometry, pos=geometry.attributes.position;
    const index=geometry.index.array, vertexKeys=[];
    for(let i=0;i<pos.count;i++) {
      point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
      if(point.x<0) continue;
      const values=point.toArray().map(v=>v.toFixed(6));
      for(const key of ['normal','color','uv','uv1']) {
        const attr=geometry.getAttribute(key);
        if(attr)for(let c=0;c<attr.itemSize;c++)values.push(attr.getComponent(i,c).toFixed(5));
      }
      vertexKeys[i]=values.join(',');
    }
    for(let i=0;i<index.length;i+=3) {
      const a=vertexKeys[index[i]], b=vertexKeys[index[i+1]], c=vertexKeys[index[i+2]];
      if(!a||!b||!c) continue;
      triangles.push([a+'|'+b+'|'+c,b+'|'+c+'|'+a,c+'|'+a+'|'+b].sort()[0]);
    }
  }
  const hash=createHash('sha256');
  for(const key of triangles.sort()) hash.update(key+'\n');
  return [triangles.length,hash.digest('hex')];
}
const full = await open('body-study');
for(const group of ['biceps','triceps','forearms','shoulders','hand-muscle','flexor-pulleys']) {
  assert.deepEqual(triangleDigest(revised.scene,group),triangleDigest(full.scene,group),'Modified '+group+' in the regional cut');
}
console.log('PASS: frozen v18 arms, matched anatomical layers, and complete v19 muscle surfaces through the hand.');
