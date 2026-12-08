import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {Scene} from '../dist/vendor/three.module.min.js';
import * as anatomy from '../dist/anatomy-study.js';
import {mountRestBody} from '../dist/compare/rest-body.js';
import {legFocusVisible,legViews,prepareLegDissection} from '../dist/compare/leg-dissection.js';

const expected={
  leg:['adductors','calves','hamstrings','leg-achilles','leg-soleus','quads'],
  'anterior-thigh':['quads'], 'posterior-thigh':['hamstrings'], 'medial-thigh':['adductors'],
  calf:['calves','leg-achilles','leg-soleus'], soleus:['leg-achilles','leg-soleus']
};
assert.deepEqual(Object.keys(legViews).sort(),Object.keys(expected).sort());

// The release archive's complete world-space cut was checked against ac8d255.
// Pin it so rebuilding the working model cannot quietly change both panes.
const archivedHash='c153040968a850bca9f5b9064cbfc2505a137f643ee1832466a3ea2780a99c1c';

function triangles(geometry) {
  const list=[], indices=geometry.index.array;
  for(let i=0;i<indices.length;i+=3)list.push(indices[i]+'/'+indices[i+1]+'/'+indices[i+2]);
  return list;
}

for(const version of [17,18]) {
  const path=new URL('../dist/assets/leg-study-v'+version+'.glb',import.meta.url);
  const bytes=await readFile(path);
  if(version===17)assert.equal(createHash('sha256').update(bytes).digest('hex'),archivedHash);
  const asset=await anatomy.bodyLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const scene=new Scene();
  mountRestBody(scene,asset,anatomy);
  const before=new Map(scene.children.map(mesh=>[mesh.name,mesh.geometry]));
  prepareLegDissection(scene);
  const names=scene.children.map(mesh=>mesh.name);
  assert.deepEqual(names.sort(),[...before.keys(),'leg-achilles','leg-soleus'].sort());

  for(const [view,groupNames] of Object.entries(expected)){
    assert.deepEqual(names.filter(group=>legFocusVisible(view,group)),groupNames,'Changed anatomy in '+view);
  }
  for(const [group,isolated] of [['calves','leg-soleus'],['other-muscle','leg-achilles']]){
    const original=before.get(group), remainder=scene.getObjectByName(group), muscle=scene.getObjectByName(isolated);
    // New submeshes must partition the released indices exactly so the full
    // depth has neither a hole nor a duplicate, flickering surface.
    assert.deepEqual([...triangles(remainder.geometry),...triangles(muscle.geometry)].sort(),triangles(original).sort());
    assert.equal(muscle.material,remainder.material);
    assert.deepEqual(muscle.matrix.elements,remainder.matrix.elements);
    for(const [name,attribute] of Object.entries(original.attributes)){
      assert.equal(muscle.geometry.getAttribute(name),attribute);
      assert.equal(remainder.geometry.getAttribute(name),attribute);
    }
  }
}
console.log('PASS: frozen v17 leg, matched focus layers, and lossless soleus and Achilles isolation in both versions.');
