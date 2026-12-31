import * as THREE from 'three';

/**
 * Rotate an imported ankle/foot bone so its toe direction lies in the
 * character's calibrated ground plane. This corrects foot pitch without
 * changing the ankle target solved by the leg IK.
 *
 * The additive local delta is recorded so beginFrame/reset can restore the
 * animation-mixer pose exactly, just like the other gait overlays.
 */
export function alignFootToGround(foot, toe, root, upLocal, forwardLocal, appliedDeltas) {
  if (!foot || !root || !upLocal || !forwardLocal || !Array.isArray(appliedDeltas)) return false;
  const toeBone = toe || foot.children.find(child => child.isBone);
  if (!toeBone) return false;

  root.updateMatrixWorld(true);
  const footPosition = foot.getWorldPosition(new THREE.Vector3());
  const toePosition = toeBone.getWorldPosition(new THREE.Vector3());
  const currentDirection = toePosition.sub(footPosition);
  if (currentDirection.lengthSq() < 1e-10) return false;

  const rootWorld = root.getWorldQuaternion(new THREE.Quaternion());
  const upWorld = upLocal.clone().applyQuaternion(rootWorld).normalize();
  const desiredDirection = currentDirection.clone()
    .addScaledVector(upWorld, -currentDirection.dot(upWorld));

  // If a rig's toe points almost vertically, use its calibrated forward axis
  // as a stable fallback instead of producing an undefined rotation.
  if (desiredDirection.lengthSq() < 1e-8) {
    desiredDirection.copy(forwardLocal).applyQuaternion(rootWorld);
    desiredDirection.addScaledVector(upWorld, -desiredDirection.dot(upWorld));
  }
  if (desiredDirection.lengthSq() < 1e-8) return false;

  const worldDelta = new THREE.Quaternion().setFromUnitVectors(
    currentDirection.normalize(),
    desiredDirection.normalize()
  );
  const parentWorld = foot.parent?.getWorldQuaternion(new THREE.Quaternion()) || new THREE.Quaternion();
  const localDelta = parentWorld.clone().invert()
    .multiply(worldDelta)
    .multiply(parentWorld)
    .normalize();

  foot.quaternion.premultiply(localDelta).normalize();
  appliedDeltas.push({ bone: foot, delta: localDelta });
  root.updateMatrixWorld(true);
  return true;
}
