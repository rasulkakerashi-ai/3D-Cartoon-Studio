import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Load a standalone GLB as a detached, normalized scenario-role source.
 * GLB is used here so each role can be assigned a single portable file.
 */
export async function loadScenarioActorAsset(file) {
  if (!file || !/\.glb$/i.test(file.name || '')) {
    throw new Error('Choose a .glb file for this character role.');
  }
  const bytes = await file.arrayBuffer();
  const gltf = await new GLTFLoader().parseAsync(bytes, '');
  const root = gltf.scene;
  if (!root) throw new Error('The GLB file contains no scene.');
  const bounds = new THREE.Box3().setFromObject(root);
  if (bounds.isEmpty()) throw new Error('This character has no visible geometry.');
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const maxAxis = Math.max(size.x, size.y, size.z);
  if (!Number.isFinite(maxAxis) || maxAxis <= 0) throw new Error('The character dimensions are invalid.');
  root.scale.setScalar(2.45 / maxAxis);
  root.position.set(-center.x * root.scale.x, -bounds.min.y * root.scale.y, -center.z * root.scale.z);
  root.name = file.name.replace(/\.glb$/i, '') || 'Scenario_Character';
  root.animations = gltf.animations || [];
  root.traverse(node => {
    if (node.isMesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  return { root, fileName: file.name, clipCount: gltf.animations?.length || 0 };
}
