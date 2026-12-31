import * as THREE from 'three';

const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const REQUIRED = ['hips', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg'];

function resolveDirection(bone, fallbackBone, root) {
  const child = bone.children.find(node => node.isBone) || fallbackBone;
  if (!child) return null;
  root.updateMatrixWorld(true);
  const from = bone.getWorldPosition(new THREE.Vector3());
  const to = child.getWorldPosition(new THREE.Vector3());
  const direction = to.sub(from);
  return direction.lengthSq() > 1e-10 ? direction.normalize() : null;
}

function localSwingAxis(bone, child, root) {
  const direction = resolveDirection(bone, child, root);
  if (!direction) return null;
  const forward = FORWARD.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
  let axisWorld = new THREE.Vector3().crossVectors(direction, forward);
  if (axisWorld.lengthSq() < 1e-8) axisWorld.crossVectors(direction, UP);
  if (axisWorld.lengthSq() < 1e-8) return null;
  axisWorld.normalize();
  const boneWorld = bone.getWorldQuaternion(new THREE.Quaternion());
  return axisWorld.applyQuaternion(boneWorld.invert()).normalize();
}

/**
 * Conservative additive gait overlay for common humanoid rigs.
 * It never rewrites clips: the previous overlay is removed before the next
 * frame's offset is applied, preserving the pose produced by the mixer.
 */
export function createImportedGaitRetargeter(mapping, root) {
  const bones = mapping?.bones || {};
  const missing = REQUIRED.filter(role => !bones[role]);
  const targets = [];
  const addTarget = (role, childRole, angleFor) => {
    const bone = bones[role];
    if (!bone || targets.some(target => target.bone === bone)) return;
    const axis = localSwingAxis(bone, bones[childRole], root);
    if (!axis) return;
    targets.push({ bone, axis, angleFor, previous: new THREE.Quaternion() });
  };

  if (!missing.length) {
    addTarget('leftUpperLeg', 'leftLowerLeg', phase => Math.sin(phase) * 0.30);
    addTarget('rightUpperLeg', 'rightLowerLeg', phase => Math.sin(phase + Math.PI) * 0.30);
    addTarget('leftLowerLeg', 'leftFoot', phase => Math.max(0, -Math.sin(phase)) * 0.52);
    addTarget('rightLowerLeg', 'rightFoot', phase => Math.max(0, -Math.sin(phase + Math.PI)) * 0.52);
    addTarget('leftFoot', 'leftToe', phase => -Math.sin(phase) * 0.10);
    addTarget('rightFoot', 'rightToe', phase => -Math.sin(phase + Math.PI) * 0.10);
    addTarget('leftUpperArm', 'leftLowerArm', phase => -Math.sin(phase) * 0.22);
    addTarget('rightUpperArm', 'rightLowerArm', phase => -Math.sin(phase + Math.PI) * 0.22);
    addTarget('leftLowerArm', 'leftHand', phase => 0.08 + Math.max(0, Math.sin(phase)) * 0.10);
    addTarget('rightLowerArm', 'rightHand', phase => 0.08 + Math.max(0, Math.sin(phase + Math.PI)) * 0.10);
    addTarget('head', 'neck', phase => Math.cos(phase) * 0.012);
  }

  const enabled = missing.length === 0 && targets.some(target => target.bone === bones.leftUpperLeg)
    && targets.some(target => target.bone === bones.rightUpperLeg);

  function removePrevious() {
    for (const target of targets) {
      if (target.previous.equals(new THREE.Quaternion())) continue;
      target.bone.quaternion.multiply(target.previous.clone().invert()).normalize();
      target.previous.identity();
    }
  }

  function apply(phase, walking) {
    removePrevious();
    if (!enabled || !walking || !Number.isFinite(phase)) return { enabled, applied: 0, missing };
    let applied = 0;
    for (const target of targets) {
      const angle = target.angleFor(phase);
      if (!Number.isFinite(angle) || Math.abs(angle) < 1e-8) continue;
      target.previous.setFromAxisAngle(target.axis, angle);
      target.bone.quaternion.multiply(target.previous).normalize();
      applied += 1;
    }
    return { enabled, applied, missing };
  }

  return {
    enabled,
    missing,
    get targetCount() { return targets.length; },
    apply,
    reset: removePrevious
  };
}
