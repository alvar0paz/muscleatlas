// Create the rest-pose comparison asset directly from a released body-study GLB.
// Retain the source node transforms and the original quantized vertex attributes.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { compactPrimitive, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';
import { footClipMask } from '../dist/compare/rest-body.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node tools/extract-foot-study.mjs input.glb output.glb');
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
});
const document = await io.read(input);
const point = new Vector3();
const xyz = [];
for (const node of document.getRoot().listNodes()) {
  if (node.getExtras().pick) { node.dispose(); continue; }
  const mesh = node.getMesh();
  if (!mesh) continue;
  const matrix = new Matrix4().fromArray(node.getWorldMatrix());
  for (const primitive of mesh.listPrimitives()) {
    const position = primitive.getAttribute('POSITION');
    const outside = new Uint8Array(position.getCount());
    for (let i = 0; i < outside.length; i++) {
      point.fromArray(position.getElement(i, xyz)).applyMatrix4(matrix);
      outside[i] = footClipMask(point);
    }
    const indices = primitive.getIndices();
    const source = indices.getArray(), kept = [];
    for (let i = 0; i < source.length; i += 3) {
      const a = source[i], b = source[i + 1], c = source[i + 2];
      if (!(outside[a] & outside[b] & outside[c])) kept.push(a, b, c);
    }
    if (!kept.length) { primitive.dispose(); continue; }
    primitive.setIndices(document.createAccessor().setArray(source.constructor.from(kept)));
    primitive.setAttribute('JOINTS_0', null).setAttribute('WEIGHTS_0', null);
    compactPrimitive(primitive);
  }
  if (!mesh.listPrimitives().length) node.dispose();
}
await document.transform(prune({ keepAttributes: true }));
document.createExtension(EXTMeshoptCompression).setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(output, document);
