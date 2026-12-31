import * as THREE from 'three';
import { alignFootToGround } from './footGrounding.js';

const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
const REQUIRED = ['hips', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot'];

function resolveDirection(bone, fallbackBone, root) {
  const child = bone.children.find(node => node.isBone) || fallbackBone;
  if (!child) return null;
  root.updateMatrixWorld(true);
  const from = bone.getWorldPosition(new THREE.Vector3());
  const to = child.getWorldPosition(new THREE.Vector3());
  const direction = to.sub(from);
  return direction.lengthSq() > 1e-10 ? direction.normalize() : null;
}

function localSwingAxis(bone, child, root, forwardLocal) {
  const direction = resolveDirection(bone, child, root);
  if (!direction) return null;
  const forward = forwardLocal.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
  let axisWorld = new THREE.Vector3().crossVectors(direction, forward);
  if (axisWorld.lengthSq() < 1e-8) axisWorld.crossVectors(direction, UP);
  if (axisWorld.lengthSq() < 1e-8) return null;
  axisWorld.normalize();
  const boneWorld = bone.getWorldQuaternion(new THREE.Quaternion());
  return axisWorld.applyQuaternion(boneWorld.invert()).normalize();
}

function rememberWorldRotation(bone, deltaWorld, root, appliedDeltas) {
  const parentWorld = bone.parent?.getWorldQuaternion(new THREE.Quaternion()) || new THREE.Quaternion();
  const localDelta = parentWorld.clone().invert().multiply(deltaWorld).multiply(parentWorld).normalize();
  bone.quaternion.premultiply(localDelta).normalize();
  appliedDeltas.push({ bone, delta: localDelta });
  root.updateMatrixWorld(true);
}

function solveTwoBoneIK(upper, lower, foot, target, root, appliedDeltas, rigRight, rigUp, bendHint = null) {
  root.updateMatrixWorld(true);
  const hip = upper.getWorldPosition(new THREE.Vector3());
  const knee = lower.getWorldPosition(new THREE.Vector3());
  const ankle = foot.getWorldPosition(new THREE.Vector3());
  const upperLength = hip.distanceTo(knee);
  const lowerLength = knee.distanceTo(ankle);
  if (upperLength < 1e-5 || lowerLength < 1e-5) return false;

  const toTarget = target.clone().sub(hip);
  const rawDistance = toTarget.length();
  if (rawDistance < 1e-5) return false;
  const minReach = Math.abs(upperLength - lowerLength) + 1e-4;
  const maxReach = upperLength + lowerLength - 1e-4;
  const distance = THREE.MathUtils.clamp(rawDistance, minReach, maxReach);
  const direction = toTarget.normalize();
  const clampedTarget = hip.clone().addScaledVector(direction, distance);

  let bend = knee.clone().sub(hip).addScaledVector(direction, -knee.clone().sub(hip).dot(direction));
  // Prefer the bend plane calibrated from the rest skeleton. A live knee
  // position can become almost collinear during a stride; using it alone can
  // make the solver choose the opposite side and visibly snap the knee.
  if (bendHint && bendHint.lengthSq() > 1e-8) {
    const preferred = bendHint.clone().addScaledVector(direction, -bendHint.dot(direction));
    if (preferred.lengthSq() > 1e-8) bend.copy(preferred.normalize());
  }
  if (bend.lengthSq() < 1e-8) {
    const rootRight = rigRight.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
    bend.crossVectors(direction, rootRight);
  }
  if (bend.lengthSq() < 1e-8) {
    const rootUp = rigUp.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
    bend.crossVectors(direction, rootUp);
  }
  if (bend.lengthSq() < 1e-8) return false;
  bend.normalize();

  const along = (upperLength * upperLength - lowerLength * lowerLength + distance * distance) / (2 * distance);
  const height = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
  const kneeGoal = hip.clone().addScaledVector(direction, along).addScaledVector(bend, height);

  const upperCurrent = knee.clone().sub(hip).normalize();
  const upperDesired = kneeGoal.clone().sub(hip).normalize();
  const upperDelta = new THREE.Quaternion().setFromUnitVectors(upperCurrent, upperDesired);
  rememberWorldRotation(upper, upperDelta, root, appliedDeltas);

  root.updateMatrixWorld(true);
  const kneeAfter = lower.getWorldPosition(new THREE.Vector3());
  const ankleAfter = foot.getWorldPosition(new THREE.Vector3());
  const lowerCurrent = ankleAfter.clone().sub(kneeAfter).normalize();
  const lowerDesired = clampedTarget.clone().sub(kneeAfter).normalize();
  if (lowerCurrent.lengthSq() < 1e-8 || lowerDesired.lengthSq() < 1e-8) return false;
  const lowerDelta = new THREE.Quaternion().setFromUnitVectors(lowerCurrent, lowerDesired);
  rememberWorldRotation(lower, lowerDelta, root, appliedDeltas);
  return true;
}

/**
 * In-place imported-rig gait with two-bone IK and stance anchors.
 * The mixer owns the source pose. Each frame removes this solver's previous
 * local deltas, lets the mixer update, then solves the legs toward world-space
 * foot targets. Stance anchors remain fixed in world space until lift-off.
 */
export function createImportedGaitRetargeter(mapping, root) {
  const bones = mapping?.bones || {};
  const missing = REQUIRED.filter(role => !bones[role]);
  const targets = [];
  const appliedDeltas = [];
  const appliedPositions = [];
  root.updateMatrixWorld(true);
  const toRootLocal = node => node ? root.worldToLocal(node.getWorldPosition(new THREE.Vector3())) : null;
  const hipsPosition = toRootLocal(bones.hips) || new THREE.Vector3();
  const headPosition = toRootLocal(bones.head || bones.chest || bones.spine);
  const leftSide = toRootLocal(bones.leftUpperLeg);
  const rightSide = toRootLocal(bones.rightUpperLeg);

  // Infer the rig's own coordinate frame from semantic landmarks instead of
  // assuming every GLTF uses +Y up and +Z forward.
  let upAxis = headPosition ? headPosition.sub(hipsPosition).normalize() : UP.clone();
  if (upAxis.lengthSq() < 1e-8) upAxis.copy(UP);
  let rightAxis = leftSide && rightSide ? rightSide.sub(leftSide) : RIGHT.clone();
  rightAxis.addScaledVector(upAxis, -rightAxis.dot(upAxis));
  if (rightAxis.lengthSq() < 1e-8) {
    rightAxis.copy(RIGHT).addScaledVector(upAxis, -RIGHT.dot(upAxis));
  }
  if (rightAxis.lengthSq() < 1e-8) rightAxis.set(1, 0, 0);
  rightAxis.normalize();
  let forwardAxis = new THREE.Vector3().crossVectors(rightAxis, upAxis);
  if (forwardAxis.lengthSq() < 1e-8) {
    forwardAxis.copy(FORWARD).addScaledVector(upAxis, -FORWARD.dot(upAxis));
  }
  forwardAxis.normalize();
  // Re-orthogonalize to eliminate accumulated landmark noise.
  rightAxis.crossVectors(upAxis, forwardAxis).normalize();
  const addTarget = (role, childRole, angleFor) => {
    const bone = bones[role];
    if (!bone || targets.some(target => target.bone === bone)) return;
    const axis = localSwingAxis(bone, bones[childRole], root, forwardAxis);
    if (!axis) return;
    targets.push({ bone, axis, angleFor });
  };

  root.updateMatrixWorld(true);
  const legData = {};
  for (const side of ['left', 'right']) {
    const upper = bones[side + 'UpperLeg'];
    const lower = bones[side + 'LowerLeg'];
    const foot = bones[side + 'Foot'];
    if (!upper || !lower || !foot) continue;
    const hipLocal = root.worldToLocal(upper.getWorldPosition(new THREE.Vector3()));
    const kneeLocal = root.worldToLocal(lower.getWorldPosition(new THREE.Vector3()));
    const footLocal = root.worldToLocal(foot.getWorldPosition(new THREE.Vector3()));
    const upperLength = hipLocal.distanceTo(kneeLocal);
    const lowerLength = kneeLocal.distanceTo(footLocal);
    const verticalReach = Math.abs(hipLocal.clone().sub(footLocal).dot(upAxis));
    if (upperLength < 1e-5 || lowerLength < 1e-5) continue;
    const legAxis = footLocal.clone().sub(hipLocal).normalize();
    const bendLocal = kneeLocal.clone().sub(hipLocal)
      .addScaledVector(legAxis, -kneeLocal.clone().sub(hipLocal).dot(legAxis));
    // Degenerate straight-leg rigs get a deterministic forward-facing hint.
    if (bendLocal.lengthSq() < 1e-8) {
      bendLocal.copy(forwardAxis).addScaledVector(legAxis, -forwardAxis.dot(legAxis));
    }
    if (bendLocal.lengthSq() < 1e-8) {
      bendLocal.copy(rightAxis).addScaledVector(legAxis, -rightAxis.dot(legAxis));
    }
    bendLocal.normalize();
    legData[side] = {
      upper, lower, foot, footLocal, bendLocal,
      upperLength, lowerLength,
      stride: Math.min((upperLength + lowerLength) * 0.22, Math.sqrt(Math.max(0, Math.pow((upperLength + lowerLength) * 0.985, 2) - Math.pow(verticalReach, 2))) * 0.55),
      lift: lowerLength * 0.28,
      stanceAnchor: null,
      landingAnchor: null,
      wasStance: false
    };
  }

  if (!missing.length && legData.left && legData.right) {
    addTarget('leftFoot', 'leftToe', phase => -Math.sin(phase) * 0.06);
    addTarget('rightFoot', 'rightToe', phase => -Math.sin(phase + Math.PI) * 0.06);
    addTarget('leftUpperArm', 'leftLowerArm', phase => -Math.sin(phase) * 0.22);
    addTarget('rightUpperArm', 'rightLowerArm', phase => -Math.sin(phase + Math.PI) * 0.22);
    addTarget('leftLowerArm', 'leftHand', phase => 0.08 + Math.max(0, Math.sin(phase)) * 0.10);
    addTarget('rightLowerArm', 'rightHand', phase => 0.08 + Math.max(0, Math.sin(phase + Math.PI)) * 0.10);
    addTarget('head', 'neck', phase => Math.cos(phase) * 0.012);
  }

  const enabled = missing.length === 0 && Boolean(legData.left && legData.right);
  const pelvisShiftScale = enabled
    ? Math.min((legData.left.upper.getWorldPosition(new THREE.Vector3()).distanceTo(legData.left.lower.getWorldPosition(new THREE.Vector3())) +
      legData.left.lower.getWorldPosition(new THREE.Vector3()).distanceTo(legData.left.foot.getWorldPosition(new THREE.Vector3()))) * 0.025, 0.035)
    : 0;

  function removePrevious() {
    for (let index = appliedDeltas.length - 1; index >= 0; index -= 1) {
      const item = appliedDeltas[index];
      item.bone.quaternion.premultiply(item.delta.clone().invert()).normalize();
    }
    appliedDeltas.length = 0;
    for (let index = appliedPositions.length - 1; index >= 0; index -= 1) {
      const item = appliedPositions[index];
      item.bone.position.sub(item.delta);
    }
    appliedPositions.length = 0;
    root.updateMatrixWorld(true);
  }

  function clearStanceAnchors() {
    for (const leg of Object.values(legData)) {
      leg.stanceAnchor = null;
      leg.wasStance = false;
    }
  }

  function applyFootTarget(side, phase01, root) {
    const leg = legData[side];
    const isLeft = side === 'left';
    const stance = isLeft ? phase01 < 0.5 : phase01 >= 0.5;
    const forwardOffset = isLeft ? -leg.stride / 2 : leg.stride / 2;
    const forward = forwardAxis.clone();
    const stanceLocal = leg.footLocal.clone().addScaledVector(forward, forwardOffset);

    if (stance) {
      if (!leg.wasStance || !leg.stanceAnchor) {
        root.updateMatrixWorld(true);
        leg.stanceAnchor = root.localToWorld(stanceLocal.clone());
      }
      leg.wasStance = true;
      return leg.stanceAnchor.clone();
    }

    leg.wasStance = false;
    leg.stanceAnchor = null;
    const progress = isLeft ? (phase01 - 0.5) * 2 : phase01 * 2;
    const startOffset = isLeft ? -leg.stride / 2 : leg.stride / 2;
    const endOffset = -startOffset;
    const offset = THREE.MathUtils.lerp(startOffset, endOffset, progress);
    const targetLocal = leg.footLocal.clone().addScaledVector(forward, offset);
    targetLocal.addScaledVector(upAxis, Math.sin(Math.PI * progress) * leg.lift);
    root.updateMatrixWorld(true);
    return root.localToWorld(targetLocal);
  }

  function apply(phase, walking, dynamics = null) {
    removePrevious();
    if (!enabled || !walking || !Number.isFinite(phase)) {
      clearStanceAnchors();
      return { enabled, applied: 0, missing };
    }

    const phase01 = ((phase / (Math.PI * 2)) % 1 + 1) % 1;
    let applied = 0;
    // Shift the pelvis toward the supporting side without translating the
    // model root. The subsequent two-bone IK keeps the planted ankle anchored.
    const pelvisOffsetRoot = rightAxis.clone().multiplyScalar(
      (Number.isFinite(dynamics?.supportShift) ? dynamics.supportShift : -Math.cos(phase) * pelvisShiftScale)
    ).addScaledVector(upAxis, Number(dynamics?.bob) || 0);
    if (pelvisOffsetRoot.lengthSq() > 1e-12) {
      root.updateMatrixWorld(true);
      const rootOrigin = root.getWorldPosition(new THREE.Vector3());
      const worldOffset = root.localToWorld(pelvisOffsetRoot.clone()).sub(rootOrigin);
      const parent = bones.hips.parent;
      const parentWorldQuaternion = parent?.getWorldQuaternion(new THREE.Quaternion()) || new THREE.Quaternion();
      const parentWorldScale = parent?.getWorldScale(new THREE.Vector3()) || new THREE.Vector3(1, 1, 1);
      const pelvisOffset = worldOffset.applyQuaternion(parentWorldQuaternion.invert());
      pelvisOffset.set(
        parentWorldScale.x ? pelvisOffset.x / parentWorldScale.x : 0,
        parentWorldScale.y ? pelvisOffset.y / parentWorldScale.y : 0,
        parentWorldScale.z ? pelvisOffset.z / parentWorldScale.z : 0
      );
      bones.hips.position.add(pelvisOffset);
      appliedPositions.push({ bone: bones.hips, delta: pelvisOffset });
      root.updateMatrixWorld(true);
      applied += 1;
    }
    for (const side of ['left', 'right']) {
      const target = applyFootTarget(side, phase01, root);
      const leg = legData[side];
      root.updateMatrixWorld(true);
      const bendOrigin = root.localToWorld(new THREE.Vector3());
      const bendHint = root.localToWorld(leg.bendLocal.clone()).sub(bendOrigin).normalize();
      if (solveTwoBoneIK(leg.upper, leg.lower, leg.foot, target, root, appliedDeltas, rightAxis, upAxis, bendHint)) {
        applied += 2;
      }
    }

    for (const target of targets) {
      const armTarget = target.bone === bones.leftUpperArm || target.bone === bones.rightUpperArm;
      const angle = target.angleFor(phase) * (armTarget ? THREE.MathUtils.clamp(Number(dynamics?.armBoost) || 1, 1, 1.35) : 1);
      if (!Number.isFinite(angle) || Math.abs(angle) < 1e-8) continue;
      const delta = new THREE.Quaternion().setFromAxisAngle(target.axis, angle);
      target.bone.quaternion.premultiply(delta).normalize();
      appliedDeltas.push({ bone: target.bone, delta });
      applied += 1;
    }

    // Imported rigs receive the same support-aware trunk counter-motion as
    // the procedural character. The mixer remains the source pose; these
    // deltas are removed at the next beginFrame boundary.
    const trunkEntries = [
      ['spine', 'chest', (Number(dynamics?.pitch) || 0) + (Number(dynamics?.counterLean) || 0)],
      ['chest', 'neck', -(Number(dynamics?.pitch) || 0) * 0.35 - (Number(dynamics?.counterLean) || 0) * 1.25]
    ];
    for (const [role, childRole, angle] of trunkEntries) {
      const bone = bones[role];
      if (!bone || !Number.isFinite(angle) || Math.abs(angle) < 1e-8) continue;
      const axis = localSwingAxis(bone, bones[childRole], root, forwardAxis);
      if (!axis) continue;
      const delta = new THREE.Quaternion().setFromAxisAngle(axis, angle);
      bone.quaternion.premultiply(delta).normalize();
      appliedDeltas.push({ bone, delta });
      root.updateMatrixWorld(true);
      applied += 1;
    }
    // Rotate the imported trunk around the rig-calibrated up/forward axes.
    // These are additive local deltas, so beginFrame can remove them exactly.
    const rootWorld = root.getWorldQuaternion(new THREE.Quaternion());
    const axisRotations = [
      ['spine', upAxis, Number(dynamics?.yaw) || 0],
      ['chest', forwardAxis, Number(dynamics?.roll) || 0]
    ];
    for (const [role, axisRoot, angle] of axisRotations) {
      const bone = bones[role];
      if (!bone || Math.abs(angle) < 1e-8) continue;
      const axisWorld = axisRoot.clone().applyQuaternion(rootWorld).normalize();
      const axisLocal = axisWorld.applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
      const delta = new THREE.Quaternion().setFromAxisAngle(axisLocal, angle);
      bone.quaternion.premultiply(delta).normalize();
      appliedDeltas.push({ bone, delta });
      root.updateMatrixWorld(true);
      applied += 1;
    }

    const head = bones.head;
    const headYaw = Number(dynamics?.headCounterYaw) || 0;
    if (head && Math.abs(headYaw) > 1e-8) {
      const worldUp = upAxis.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const localUp = worldUp.applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
      const delta = new THREE.Quaternion().setFromAxisAngle(localUp, headYaw);
      head.quaternion.premultiply(delta).normalize();
      appliedDeltas.push({ bone: head, delta });
      root.updateMatrixWorld(true);
      applied += 1;
    }
    const headRoll = Number(dynamics?.headCounterRoll) || 0;
    if (head && Math.abs(headRoll) > 1e-8) {
      const worldForward = forwardAxis.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const localForward = worldForward.applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
      const delta = new THREE.Quaternion().setFromAxisAngle(localForward, headRoll);
      head.quaternion.premultiply(delta).normalize();
      appliedDeltas.push({ bone: head, delta });
      root.updateMatrixWorld(true);
      applied += 1;
    }
    for (const side of ['left', 'right']) {
      const leg = legData[side];
      if (leg) alignFootToGround(leg.foot, bones[side + 'Toe'], root, upAxis, forwardAxis, appliedDeltas);
    }
    root.updateMatrixWorld(true);
    return { enabled, applied, missing, footPlanting: true, weightTransfer: true };
  }


  function applyJump(pose = {}) {
    removePrevious();
    if (!enabled || !pose || pose.finished) {
      clearStanceAnchors();
      for (const leg of Object.values(legData)) leg.landingAnchor = null;
      return { enabled, applied: 0, missing, jumping: false };
    }
    const landingWeight = THREE.MathUtils.clamp(Number(pose.landingWeight) || 0, 0, 1);
    if (landingWeight <= 1e-4) {
      for (const leg of Object.values(legData)) leg.landingAnchor = null;
    }
    let applied = 0;
    const pelvisDrop = THREE.MathUtils.clamp(Number(pose.pelvisDrop) || 0, 0, 0.08);
    if (pelvisDrop > 1e-8 && bones.hips) {
      root.updateMatrixWorld(true);
      const worldOffset = upAxis.clone().multiplyScalar(-pelvisDrop)
        .applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()));
      const parent = bones.hips.parent;
      const parentWorldQuaternion = parent?.getWorldQuaternion(new THREE.Quaternion()) || new THREE.Quaternion();
      const parentWorldScale = parent?.getWorldScale(new THREE.Vector3()) || new THREE.Vector3(1, 1, 1);
      const localOffset = worldOffset.applyQuaternion(parentWorldQuaternion.invert());
      localOffset.set(
        parentWorldScale.x ? localOffset.x / parentWorldScale.x : 0,
        parentWorldScale.y ? localOffset.y / parentWorldScale.y : 0,
        parentWorldScale.z ? localOffset.z / parentWorldScale.z : 0
      );
      bones.hips.position.add(localOffset);
      appliedPositions.push({ bone: bones.hips, delta: localOffset });
      root.updateMatrixWorld(true);
      applied += 1;
    }
    const spineRecoil = THREE.MathUtils.clamp(Number(pose.spineRecoil) || 0, -0.04, 0.05);
    const hipSpread = THREE.MathUtils.clamp(Number(pose.hipSpread) || 0, 0, 0.08);
    const landingAsymmetry = THREE.MathUtils.clamp(Number(pose.landingAsymmetry) || 0, -0.05, 0.05);
    const entries = [
      ['spine', 'chest', (pose.bodyPitch || 0) + spineRecoil],
      ['chest', 'neck', (pose.bodyPitch || 0) * 0.45 - spineRecoil * 1.4],
      ['leftUpperLeg', 'leftLowerLeg', (pose.hipFold || 0) + hipSpread],
      ['rightUpperLeg', 'rightLowerLeg', (pose.hipFold || 0) - hipSpread],
      ['leftLowerLeg', 'leftFoot', (pose.kneeFold || 0) + landingAsymmetry],
      ['rightLowerLeg', 'rightFoot', (pose.kneeFold || 0) - landingAsymmetry],
      ['leftFoot', 'leftToe', pose.ankleFold || 0],
      ['rightFoot', 'rightToe', pose.ankleFold || 0],
      ['leftUpperArm', 'leftLowerArm', pose.armRaise || 0],
      ['rightUpperArm', 'rightLowerArm', pose.armRaise || 0],
      ['leftLowerArm', 'leftHand', pose.elbowFold || 0],
      ['rightLowerArm', 'rightHand', pose.elbowFold || 0]
    ];
    for (const [role, childRole, angle] of entries) {
      const bone = bones[role];
      if (!bone || !Number.isFinite(angle) || Math.abs(angle) < 1e-8) continue;
      const axis = localSwingAxis(bone, bones[childRole], root, forwardAxis)
        || RIGHT.clone()
          .applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()))
          .applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert())
          .normalize();
      const delta = new THREE.Quaternion().setFromAxisAngle(axis, angle);
      bone.quaternion.premultiply(delta).normalize();
      appliedDeltas.push({ bone, delta });
      applied += 1;
      root.updateMatrixWorld(true);
    }
    // During the final descent, establish world-space ankle targets on the
    // calibrated floor plane. Blend into two-bone IK so contact is progressive,
    // then keep both feet fixed while the root completes its descent.
    if (landingWeight > 1e-4) {
      root.updateMatrixWorld(true);
      const rootWorld = root.getWorldQuaternion(new THREE.Quaternion());
      const upWorld = upAxis.clone().applyQuaternion(rootWorld).normalize();
      let allContactsReachable = true;
      for (const side of ['left', 'right']) {
        const leg = legData[side];
        if (!leg) {
          allContactsReachable = false;
          continue;
        }
        const ankle = leg.foot.getWorldPosition(new THREE.Vector3());
        if (!leg.landingAnchor) {
          // Derive contact from the calibrated rest-foot location, not the
          // currently folded ankle. This prevents jump pose rotations from
          // baking a transient knee/ankle offset into the planted target.
          const calibratedFoot = root.localToWorld(leg.footLocal.clone());
          leg.landingAnchor = calibratedFoot.addScaledVector(upWorld, -(Number(pose.rootY) || 0));
        }
        const hip = leg.upper.getWorldPosition(new THREE.Vector3());
        const knee = leg.lower.getWorldPosition(new THREE.Vector3());
        const upperLength = hip.distanceTo(knee);
        const lowerLength = knee.distanceTo(ankle);
        const contactDistance = hip.distanceTo(leg.landingAnchor);
        const minReach = Math.abs(upperLength - lowerLength) + 1e-4;
        const maxReach = upperLength + lowerLength - 1e-4;
        const reachable = contactDistance >= minReach && contactDistance <= maxReach;
        allContactsReachable = allContactsReachable && reachable;
        // Keep blending while the target is out of reach, but do not report
        // contact until both ankles can physically reach their fixed anchors.
        const target = ankle.clone().lerp(leg.landingAnchor, landingWeight);
        const bendOrigin = root.localToWorld(new THREE.Vector3());
        const bendHint = root.localToWorld(leg.bendLocal.clone()).sub(bendOrigin).normalize();
        if (solveTwoBoneIK(leg.upper, leg.lower, leg.foot, target, root, appliedDeltas, rightAxis, upAxis, bendHint)) {
          applied += 2;
        }
        if (landingWeight > 0.98 && reachable) {
          alignFootToGround(leg.foot, bones[side + 'Toe'], root, upAxis, forwardAxis, appliedDeltas);
        }
      }
      var footPlanting = landingWeight > 0.98 && allContactsReachable;
    } else {
      var footPlanting = false;
    }
    return { enabled, applied, missing, jumping: true, footPlanting, landingWeight };
  }

  return {
    enabled,
    missing,
    get targetCount() { return targets.length + Object.keys(legData).length * 2; },
    get axes() { return { forward: forwardAxis.clone(), up: upAxis.clone(), right: rightAxis.clone() }; },
    apply,
    applyJump,
    beginFrame: removePrevious,
    reset: () => {
      removePrevious();
      clearStanceAnchors();
      for (const leg of Object.values(legData)) leg.landingAnchor = null;
    }
  };
}
