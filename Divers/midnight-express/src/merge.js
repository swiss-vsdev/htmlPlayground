import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* Merge all static meshes under `root` into one mesh per (material, shadow-flag)
   pair. Objects flagged userData.dynamic (or under a dynamic ancestor) are left
   untouched, as are multi-material meshes and non-Mesh objects. */
export function mergeStatic(root) {
  root.updateMatrixWorld(true);

  const isDynamic = (obj) => {
    let o = obj;
    while (o) {
      if (o.userData && o.userData.dynamic) return true;
      o = o.parent;
    }
    return false;
  };

  const groups = new Map(); // key -> { material, cast, receive, geometries: [] }
  const toRemove = [];

  root.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh) return;
    if (Array.isArray(obj.material)) return;
    if (isDynamic(obj)) return;
    const geo = obj.geometry;
    if (!geo || !geo.attributes.position || !geo.attributes.normal || !geo.attributes.uv) return;
    const key = `${obj.material.uuid}|${obj.castShadow ? 1 : 0}|${obj.receiveShadow ? 1 : 0}`;
    if (!groups.has(key)) {
      groups.set(key, {
        material: obj.material,
        cast: obj.castShadow,
        receive: obj.receiveShadow,
        geometries: [],
      });
    }
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    // keep only the attributes every geometry shares
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    }
    g.applyMatrix4(obj.matrixWorld);
    groups.get(key).geometries.push(g);
    toRemove.push(obj);
  });

  const merged = new THREE.Group();
  merged.name = 'merged-static';
  let mergedCount = 0;
  for (const { material, cast, receive, geometries } of groups.values()) {
    if (geometries.length === 0) continue;
    const geo = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    merged.add(mesh);
    mergedCount++;
  }

  for (const obj of toRemove) {
    if (obj.parent) obj.parent.remove(obj);
  }
  root.add(merged);
  return { mergedMeshes: mergedCount, removed: toRemove.length };
}
