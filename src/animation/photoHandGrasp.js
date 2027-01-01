import * as THREE from 'three';

const originalParents = new WeakMap();

/**
 * Attach an external prop to a photo-built character's wrist.
 * The prop keeps its world orientation/scale and is moved so its bounds center
 * sits just in front of the palm. Once attached it follows the wrist naturally.
 */
export function attachObjectToPhotoHand(root, object, side = 'right', options = {}) {
  if (!root?.isObject3D) throw new TypeError('Character root must be a Three.js Object3D.');
  if (!object?.isObject3D) throw new TypeError('Grip target must be a Three.js Object3D.');
  if (!['left', 'right'].includes(side)) throw new RangeError(`Unknown hand side: ${side}`);
  if (object === root || object.getObjectById(root.id)) throw new Error('A character cannot hold itself.');
  if (root.getObjectById(object.id)) throw new Error('The prop is already inside the character hierarchy.');
  let ancestor = root;
  while (ancestor) {
    if (ancestor === object) throw new Error('The prop cannot be an ancestor of the character.');
    ancestor = ancestor.parent;
  }
  let descendant = object;
  while (descendant) {
    if (descendant === root) throw new Error('The prop is already inside the character hierarchy.');
    descendant = descendant.parent;
  }

  const wristName = side === 'left' ? 'Left_Wrist' : 'Right_Wrist';
  const wrist = root.getObjectByName(wristName);
  if (!wrist) throw new Error(`The character has no ${side} wrist pivot.`);
  if (object === wrist || object.getObjectById(wrist.id)) throw new Error('The wrist cannot be used as its own prop.');

  object.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty()) throw new Error('Grip target has no measurable geometry.');
  const worldCenter = bounds.getCenter(new THREE.Vector3());
  const originalParent = object.parent;
  if (!originalParents.has(object)) originalParents.set(object, originalParent || root.parent || null);

  wrist.attach(object);
  wrist.updateWorldMatrix(true, false);
  const localCenter = wrist.worldToLocal(worldCenter.clone());
  const offset = new THREE.Vector3(...(options.offset || [0, -0.015, 0.13]));
  object.position.add(offset.sub(localCenter));
  if (Array.isArray(options.rotation)) object.rotation.set(...options.rotation);
  object.userData.photoHandGrip = { side, wristName };
  object.updateWorldMatrix(true, true);
  return { object, wrist, side, localPosition: object.position.toArray() };
}

/** Release a prop while preserving its world transform. */
export function releaseObjectFromPhotoHand(object, destination = null) {
  if (!object?.isObject3D) throw new TypeError('Grip target must be a Three.js Object3D.');
  const grip = object.userData.photoHandGrip;
  if (!grip) return false;
  const originalParent = originalParents.get(object);
  const parent = destination?.isObject3D ? destination : originalParent;
  if (parent?.isObject3D) parent.attach(object);
  else if (object.parent) object.parent.remove(object);
  delete object.userData.photoHandGrip;
  originalParents.delete(object);
  return true;
}
