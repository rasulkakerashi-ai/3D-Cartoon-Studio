import * as THREE from 'three';

function reparentPreservingWorldTransform(object, parent) {
  if (!object?.isObject3D || !parent?.isObject3D) throw new TypeError('A Three.js object and destination parent are required.');
  object.updateWorldMatrix(true, false);
  const worldMatrix = object.matrixWorld.clone();
  parent.updateWorldMatrix(true, false);
  const localMatrix = new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(worldMatrix);
  parent.add(object);
  localMatrix.decompose(object.position, object.quaternion, object.scale);
  object.updateMatrix();
  object.updateWorldMatrix(false, true);
  return object;
}

/** Attach a prop to a photo-character wrist; it then follows wrist motion. */
export function attachPhotoHandProp(wrist, object) {
  if (!wrist?.isObject3D || !/^((Left|Right)_Wrist)$/.test(wrist.name || '')) throw new TypeError('Choose a photo-character wrist pivot.');
  reparentPreservingWorldTransform(object, wrist);
  object.userData.photoHandAttachment = { wrist: wrist.name };
  return object;
}

/** Release an attached prop into the scene without changing its world transform. */
export function releasePhotoHandProp(object, scene) {
  if (!object?.isObject3D || !scene?.isObject3D || !object.userData.photoHandAttachment) {
    throw new TypeError('Choose a prop currently attached to a photo-character hand.');
  }
  reparentPreservingWorldTransform(object, scene);
  delete object.userData.photoHandAttachment;
  return object;
}

export function isPhotoHandPropAttached(object) {
  return Boolean(object?.userData?.photoHandAttachment);
}
