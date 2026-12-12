// @ts-nocheck
/* eslint-disable */
// Turn a multi-mesh object into a set of InstancedMeshes (one per material) so a
// ballroom of 20 tables and 160 chairs costs a few dozen draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function instancer(source, count) {
  source.updateMatrixWorld(true);
  const byMat = new Map();
  source.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const mats = Array.isArray(o.material) ? [o.material[2] || o.material[0]] : [o.material];
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    // normalise attributes so geometries can merge
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    const ng = g.index ? g.toNonIndexed() : g;
    ng.clearGroups();
    const key = mats[0];
    if (!byMat.has(key)) byMat.set(key, []);
    byMat.get(key).push(ng);
  });
  const meshes = [];
  for (const [m, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const im = new THREE.InstancedMesh(merged, m, count);
    im.castShadow = true; im.receiveShadow = true; im.count = 0;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    meshes.push(im);
  }
  const group = new THREE.Group(); meshes.forEach(m => group.add(m));
  return {
    group, meshes, count,
    set(i, matrix) { for (const m of meshes) { m.setMatrixAt(i, matrix); if (i + 1 > m.count) m.count = i + 1; } },
    setCount(n) { for (const m of meshes) m.count = n; },
    commit() { for (const m of meshes) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); } },
    dispose() { meshes.forEach(m => { m.geometry.dispose(); m.dispose(); }); group.removeFromParent(); },
  };
}
