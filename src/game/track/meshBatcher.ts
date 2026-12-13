import * as THREE from 'three';

type ParametricGeometry = THREE.BufferGeometry & {
  parameters?: Record<string, unknown>;
};

function getMaterialSignature(material: THREE.Material): string | null {
  if (material instanceof THREE.MeshStandardMaterial) {
    return JSON.stringify([
      'std',
      material.color.getHex(),
      material.emissive.getHex(),
      material.emissiveIntensity,
      material.roughness,
      material.metalness,
      material.flatShading,
      material.transparent,
      material.opacity,
      material.side,
      material.depthWrite,
      material.fog,
      material.vertexColors,
    ]);
  }
  if (material instanceof THREE.MeshBasicMaterial) {
    return JSON.stringify([
      'basic',
      material.color.getHex(),
      material.transparent,
      material.opacity,
      material.side,
      material.depthWrite,
      material.fog,
      material.vertexColors,
    ]);
  }
  return null;
}

function hasAnimatedAncestor(object: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = object;
  while (curr && curr !== stopAt) {
    if (curr.userData?.animated) return true;
    curr = curr.parent;
  }
  return false;
}

/**
 * Collapses repeated static primitive meshes inside `root` into THREE.InstancedMesh
 * buckets to drastically reduce draw calls and duplicate GPU buffers while keeping
 * exact world transforms and visual fidelity.
 */
export function batchStaticMeshes(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const localMatrix = new THREE.Matrix4();

  const buckets = new Map<string, THREE.Mesh[]>();

  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh) return;
    if (hasAnimatedAncestor(child, root)) return;
    if (Array.isArray(child.material)) return;

    const geo = child.geometry as ParametricGeometry;
    if (!geo.parameters) return;

    const matSig = getMaterialSignature(child.material);
    if (!matSig) return;

    const geoSig = JSON.stringify([geo.type, geo.parameters]);
    const key = `${geoSig}|${matSig}|${child.castShadow ? 1 : 0}|${child.receiveShadow ? 1 : 0}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(child);
  });

  const replacedGeos = new Set<THREE.BufferGeometry>();
  const replacedMats = new Set<THREE.Material>();

  for (const meshes of buckets.values()) {
    if (meshes.length < 2) continue;

    const template = meshes[0];
    const canonicalGeo = template.geometry;
    const canonicalMat = template.material as THREE.Material;
    const instanced = new THREE.InstancedMesh(canonicalGeo, canonicalMat, meshes.length);
    instanced.castShadow = template.castShadow;
    instanced.receiveShadow = template.receiveShadow;

    for (let i = 0; i < meshes.length; i += 1) {
      const mesh = meshes[i];
      localMatrix.multiplyMatrices(invRoot, mesh.matrixWorld);
      instanced.setMatrixAt(i, localMatrix);
      replacedGeos.add(mesh.geometry);
      replacedMats.add(mesh.material as THREE.Material);
      mesh.parent?.remove(mesh);
    }

    instanced.instanceMatrix.needsUpdate = true;
    instanced.computeBoundingSphere();
    root.add(instanced);
  }

  // Prune empty intermediate groups left behind after hoisting meshes
  const pruneEmpty = (node: THREE.Object3D): void => {
    for (let i = node.children.length - 1; i >= 0; i -= 1) {
      const child = node.children[i];
      pruneEmpty(child);
      if (child instanceof THREE.Group && child.children.length === 0 && !child.userData?.animated) {
        node.remove(child);
      }
    }
  };
  pruneEmpty(root);

  // Dispose only geometries/materials that are no longer referenced anywhere in root
  const keptGeos = new Set<THREE.BufferGeometry>();
  const keptMats = new Set<THREE.Material>();
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      keptGeos.add(child.geometry);
      if (Array.isArray(child.material)) {
        for (const m of child.material) keptMats.add(m);
      } else {
        keptMats.add(child.material);
      }
    }
  });

  for (const geo of replacedGeos) {
    if (!keptGeos.has(geo)) geo.dispose();
  }
  for (const mat of replacedMats) {
    if (!keptMats.has(mat)) mat.dispose();
  }
}

export function disposeObject3DResources(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      if (child.geometry) geometries.add(child.geometry);
      if (Array.isArray(child.material)) {
        for (const m of child.material) materials.add(m);
      } else if (child.material) {
        materials.add(child.material);
      }
    }
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
}
