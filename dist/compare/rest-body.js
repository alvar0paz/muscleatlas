// The camera orbits a fixed rest pose. Keep each node's dequantization transform
// and surface material, and omit the exercise skeleton and touch-picking proxies.
import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from '../vendor/three.module.min.js';

// The viewer uses these same two planes for an even cut across both specimens.
export const torsoRegion = {lowerY:2.17, upperY:2.97};
export function torsoClipMask(point) {
  return Number(point.y < torsoRegion.lowerY) | (Number(point.y > torsoRegion.upperY) << 1);
}

// The rest-pose left limb lies at +X. Keep the femoral attachments at the
// pelvis and the calcaneal insertion below. The lateral plane excludes the hand.
export const legRegion = {medialX:0, lateralX:.342, upperY:1.98};
export function legClipMask(point) {
  return Number(point.x < legRegion.medialX) | (Number(point.x > legRegion.lateralX) << 1)
    | (Number(point.y > legRegion.upperY) << 2);
}

export const footRegion = {medialX:.025, upperY:1.12};
export function footClipMask(point) {
  return Number(point.x < footRegion.medialX) | (Number(point.y > footRegion.upperY) << 1);
}

// Keep triangles that can appear in any foot preset. Test each half-space
// separately so triangles crossing the clip planes survive this coarse cut.
// Source attributes and dequantization transforms are shared without rebaking.
export function footStudyGeometry(mesh) {
  const geometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  const point = new Vector3(), outside = new Uint8Array(positions.count);
  let common = 3, any = 0;
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrixWorld);
    const code = footClipMask(point);
    outside[i] = code;
    common &= code;
    any |= code;
  }
  if (common) return null;
  if (!any) return geometry;
  const sourceIndices = geometry.index.array, indices = [];
  for (let i = 0; i < sourceIndices.length; i += 3) {
    const a = sourceIndices[i], b = sourceIndices[i+1], c = sourceIndices[i+2];
    if (!(outside[a] & outside[b] & outside[c])) indices.push(a,b,c);
  }
  if (!indices.length) return null;
  const part = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name,attribute);
  part.setIndex(new BufferAttribute(sourceIndices.constructor.from(indices),1));
  part.boundingSphere = geometry.boundingSphere;
  return part;
}

export function mountRestBody(scene, asset, anatomy, geometryFor = source => source.geometry) {
  asset.scene.updateMatrixWorld(true);
  asset.scene.traverse(source => {
    if (!source.isMesh || source.userData.pick) return;
    const geometry = geometryFor(source);
    if (!geometry) return;
    const mesh = new Mesh(geometry, anatomy.createDisplayMaterial(source));
    mesh.name = source.userData.group;
    mesh.userData = source.userData;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(source.matrixWorld);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
}
