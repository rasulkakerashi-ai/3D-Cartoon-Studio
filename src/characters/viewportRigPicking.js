import * as THREE from 'three';

/**
 * Resolve a viewport ray hit to the nearest editable rig pivot.
 * Meshes are hit-tested, then walked upward so every visible body part
 * selects its controlling joint rather than an arbitrary render mesh.
 */
export function pickEditablePivot(root, raycaster) {
  if (!root || !raycaster?.intersectObjects) return null;
  const hits = raycaster.intersectObjects(root.children || [], true);
  for (const hit of hits) {
    for (let node = hit.object; node && node !== root; node = node.parent) {
      if (node.userData?.isEditablePivot || node.isBone) return node;
    }
  }
  return null;
}

export function createViewportRigRaycaster() {
  return new THREE.Raycaster();
}
