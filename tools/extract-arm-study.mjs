// Each released body batches many anatomical structures in one draw call.
// Recover their named surfaces from the original atlas landmarks, preserving
// the released indices, transforms, and vertex fields for both panes.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { compactPrimitive, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Box3, Matrix4, Vector3 } from 'three';
import { fileURLToPath } from 'node:url';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node tools/extract-arm-study.mjs input.glb output.glb');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});
const original = await io.read(fileURLToPath(new URL('../dist/assets/ecorche.glb', import.meta.url)));
const doc = await io.read(input);
const scene = doc.getRoot().listScenes()[0];
const point = new Vector3(), xyz = [];

// Match against the named original surfaces, including the long digital
// tendons, which can be disconnected from their muscle belly in the atlas.
function layer(name, group) {
  if (group === 'skeleton') return 'bone';
  if (group === 'shoulders') return 'shoulder';
  if (group === 'biceps') return 'biceps';
  if (group === 'triceps') return 'triceps';
  if (/extensor |abductor pollicis longus/i.test(name)) return 'extensors';
  if (/brachioradialis/i.test(name)) return 'brachioradialis';
  if (/pronator quadratus/i.test(name)) return 'pronator-quadratus';
  if (/supinator/i.test(name)) return 'supinator';
  if (/flexor digitorum profundus|flexor pollicis longus/i.test(name)) return 'deep-flexors';
  if (/flexor carpi|flexor digitorum superficialis|palmaris longus|pronator teres/i.test(name)) return 'flexors';
  return 'hand';
}

function cell(x, y, z) {
  // Bounds of this source are below ten atlas units on every axis.
  return (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
}
const spacing = .009, landmarks = new Map(), entries = [];
for (const node of original.getRoot().listNodes()) {
  const source = node.getMesh();
  if (!source) continue;
  const name = node.getExtras().name || node.getName();
  const matrix = new Matrix4().makeScale(2, 2, 2).multiply(new Matrix4().fromArray(node.getWorldMatrix()));
  for (const primitive of source.listPrimitives()) {
    const positions = primitive.getAttribute('POSITION'), box = new Box3();
    for (let i=0; i<positions.getCount(); i++) {
      point.fromArray(positions.getElement(i, xyz)).applyMatrix4(matrix);
      box.expandByPoint(point);
    }
    const nearHand = box.min.x > .39 && box.min.y > 1.44 && box.max.y < 1.81;
    const nearArm = box.min.x > .20 && box.min.y > 1.43 && box.max.y < 2.89;
    const shoulder = box.min.x > 0 && /deltoid|scapula|clavicle/i.test(name);
    if (!nearArm && !shoulder) continue;
    const id = entries.push({name, nearHand}) - 1;
    for (let i=0; i<positions.getCount(); i++) {
      point.fromArray(positions.getElement(i, xyz)).applyMatrix4(matrix);
      const k = cell(Math.floor(point.x/spacing), Math.floor(point.y/spacing), Math.floor(point.z/spacing));
      if (!landmarks.has(k)) landmarks.set(k, []);
      landmarks.get(k).push(id, point.x, point.y, point.z);
    }
  }
}

function nearest(point, allowed) {
  const x = Math.floor(point.x / spacing), y = Math.floor(point.y / spacing), z = Math.floor(point.z / spacing);
  let best = -1, distance = spacing*spacing;
  for (let dx=-1; dx<=1; dx++) for (let dy=-1; dy<=1; dy++) for (let dz=-1; dz<=1; dz++) {
    const bucket = landmarks.get(cell(x+dx, y+dy, z+dz));
    if (!bucket) continue;
    for (let i=0; i<bucket.length; i+=4) {
      if (!allowed.has(bucket[i])) continue;
      const squared = (bucket[i+1]-point.x)**2 + (bucket[i+2]-point.y)**2 + (bucket[i+3]-point.z)**2;
      if (squared < distance) { best=bucket[i]; distance=squared; }
    }
  }
  return best;
}

function connectedVertices(index, count) {
  const parent = Uint32Array.from({length:count}, (_,i)=>i);
  function root(i) {
    while (parent[i]!==i) { parent[i]=parent[parent[i]]; i=parent[i]; }
    return i;
  }
  for (let i=0; i<index.length; i+=3) {
    const first = root(index[i]);
    parent[root(index[i+1])] = first;
    parent[root(index[i+2])] = first;
  }
  const components = new Map();
  for (let i=0; i<count; i++) {
    parent[i] = root(i);
    if (!components.has(parent[i])) components.set(parent[i], []);
    components.get(parent[i]).push(i);
  }
  return {components, parent};
}

const muscleGroups = new Set(['biceps', 'triceps', 'forearms', 'shoulders', 'hand-muscle', 'other-muscle']);
const included = new Set();
for (const node of doc.getRoot().listNodes()) {
  const source = node.getMesh(), extras = node.getExtras(), group = extras.group;
  if (!source) continue;
  const matrix = new Matrix4().fromArray(node.getWorldMatrix());
  const sourceNames = new Set(extras.structures);
  const allowed = new Set(entries.flatMap(({name,nearHand},i) => {
    if (!sourceNames.has(name)) return [];
    if (group==='skeleton' && !nearHand && !/humerus|radius|ulna|scapula|clavicle/i.test(name)) return [];
    if (group==='other-muscle' && !/extensor digiti minimi|extensor indicis/i.test(name)) return [];
    return [i];
  }));
  if (extras.pick || (!muscleGroups.has(group) && group!=='skeleton' && group!=='flexor-pulleys')) {
    node.dispose();
    continue;
  }
  for (const primitive of source.listPrimitives()) {
    const positions = primitive.getAttribute('POSITION'), indices = primitive.getIndices().getArray();
    const {components, parent} = connectedVertices(indices, positions.getCount());
    const assignment = new Map(), batches = new Map();
    for (const [id, vertices] of components) {
      point.fromArray(positions.getElement(vertices[0], xyz)).applyMatrix4(matrix);
      if (point.x<=0 || point.y<1.44 || point.y>2.89) continue;
      let name;
      if (group==='flexor-pulleys') name='Left digital flexor pulleys';
      else {
        // Simplification retains source vertices. A majority vote over each
        // component also resolves small seams and surviving distal slips.
        const votes = new Map(), step = Math.max(1, Math.floor(vertices.length / 100));
        let samples = 0;
        for (let j=0; j<vertices.length; j+=step) {
          point.fromArray(positions.getElement(vertices[j], xyz)).applyMatrix4(matrix);
          const hit = nearest(point, allowed);
          if (hit>=0) votes.set(hit,(votes.get(hit)||0)+1);
          samples++;
        }
        const best = [...votes].sort((a,b)=>b[1]-a[1])[0];
        if (!best || best[1] < samples*.30) continue;
        name = entries[best[0]].name;
      }
      const key = layer(name,group);
      if (!batches.has(key)) batches.set(key,{names:new Set(),indices:[]});
      batches.get(key).names.add(name);
      assignment.set(id,key);
      included.add(name);
    }
    for (let i=0; i<indices.length; i+=3) {
      const batch = batches.get(assignment.get(parent[indices[i]]));
      if (batch) batch.indices.push(indices[i], indices[i+1], indices[i+2]);
    }
    for (const [key,batch] of batches) {
      const part = primitive.clone()
        .setIndices(doc.createAccessor().setArray(indices.constructor.from(batch.indices)))
        .setAttribute('JOINTS_0', null).setAttribute('WEIGHTS_0', null);
      compactPrimitive(part);
      const name = group+' · '+key;
      const partNode = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(part))
        .setMatrix(matrix.elements).setExtras({...extras, structures:[...batch.names].sort(), armLayer:key});
      scene.addChild(partNode);
    }
  }
  node.dispose();
}
if (![...included].some(n=>/extensor indicis/i.test(n))) throw new Error('Missing extensor indicis.');
await doc.transform(prune({keepAttributes:true}));
doc.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
await io.write(output, doc);
console.log(output+' contains '+included.size+' named left upper-limb structures.');
