import * as THREE from 'three';

/**
 * Parent a prop to a photo-built character wrist while preserving its world transform.
 * Optional centerAt places the measured geometry center at a wrist-local target.
 * Releasing reparents it to the scene and preserves its current world transform.
 */
export function attachPhotoHandObject(root, object, side = 'right', options = {}) {
  if (!root?.getObjectByName) throw new TypeError('A photo character root is required.');
  if (!object?.isObject3D) throw new TypeError('The held prop must be a Three.js Object3D.');
  if (!['left', 'right'].includes(side)) throw new RangeError('Choose the left or right hand.');
  const wrist = root.getObjectByName(side === 'left' ? 'Left_Wrist' : 'Right_Wrist');
  if (!wrist) throw new Error(`The ${side} wrist is not available on this character.`);
  const centerAt = Array.isArray(options.centerAt) && options.centerAt.length === 3
    ? new THREE.Vector3(...options.centerAt)
    : null;
  const worldCenter = centerAt
    ? new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3())
    : null;
  wrist.attach(object);
  if (centerAt && worldCenter) {
    wrist.updateWorldMatrix(true, false);
    const localCenter = wrist.worldToLocal(worldCenter.clone());
    object.position.add(centerAt.sub(localCenter));
  }
  object.userData.photoHandGripSide = side;
  return wrist;
}

export function releasePhotoHandObject(object, scene) {
  if (!object?.isObject3D) throw new TypeError('The held prop must be a Three.js Object3D.');
  if (!scene?.isObject3D) throw new TypeError('A Three.js scene or destination group is required.');
  scene.attach(object);
  delete object.userData.photoHandGripSide;
  return object;
}
