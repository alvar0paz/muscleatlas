// The camera orbits a fixed rest pose. Keep each node's dequantization transform
// and surface material, and omit the exercise skeleton and touch-picking proxies.
import { Mesh } from '../vendor/three.module.min.js';

export function mountRestBody(scene, asset, anatomy) {
  asset.scene.updateMatrixWorld(true);
  asset.scene.traverse(source => {
    if (!source.isMesh || source.userData.pick) return;
    const mesh = new Mesh(source.geometry, anatomy.createDisplayMaterial(source));
    mesh.name = source.userData.group;
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(source.matrixWorld);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  });
}
