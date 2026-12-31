import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { analyzeHumanoidSkeleton } from '../src/animation/skeletonMapping.js';
import { createImportedGaitRetargeter } from '../src/animation/importedGaitRetargeter.js';

function makeBone(name, y) {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.y = y;
  return bone;
}

function makeHumanoid() {
  const root = new THREE.Group();
  const hips = makeBone('Hips', 1);
  root.add(hips);
  const spine = makeBone('Spine', 0.2);
  hips.add(spine);
  const chest = makeBone('Spine1', 0.2);
  spine.add(chest);
  const neck = makeBone('Neck', 0.15);
  chest.add(neck);
  neck.add(makeBone('Head', 0.12));

  for (const side of ['Left', 'Right']) {
    const upperLeg = makeBone(side + 'UpLeg', -0.15);
    hips.add(upperLeg);
    const lowerLeg = makeBone(side + 'Leg', -0.42);
    lowerLeg.position.z = side === 'Left' ? 0.12 : -0.12;
    upperLeg.add(lowerLeg);
    const foot = makeBone(side + 'Foot', -0.38);
    foot.position.z = side === 'Left' ? -0.12 : 0.12;
    lowerLeg.add(foot);
    foot.add(makeBone(side + 'ToeBase', 0.02));

    const upperArm = makeBone(side + 'Arm', 0.08);
    chest.add(upperArm);
    const lowerArm = makeBone(side + 'ForeArm', -0.25);
    upperArm.add(lowerArm);
    lowerArm.add(makeBone(side + 'Hand', -0.22));
  }
  root.updateMatrixWorld(true);
  return root;
}

test('retargeter safely enables only when the core bilateral leg chain is mapped', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  assert.equal(retargeter.enabled, true);
  assert.ok(retargeter.targetCount >= 8);
});

test('imported knees keep their calibrated anatomical bend side throughout the gait cycle', () => {
  const root = makeHumanoid();
  root.position.set(0.7, -0.2, 1.1);
  root.rotation.y = Math.PI * 0.37;
  root.scale.setScalar(1.25);
  root.updateMatrixWorld(true);
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const calibrated = {};

  for (const side of ['left', 'right']) {
    const hip = mapping.bones[side + 'UpperLeg'].getWorldPosition(new THREE.Vector3());
    const knee = mapping.bones[side + 'LowerLeg'].getWorldPosition(new THREE.Vector3());
    const ankle = mapping.bones[side + 'Foot'].getWorldPosition(new THREE.Vector3());
    const axis = ankle.clone().sub(hip).normalize();
    calibrated[side] = knee.clone().sub(hip)
      .addScaledVector(axis, -knee.clone().sub(hip).dot(axis)).normalize();
    assert.ok(calibrated[side].lengthSq() > 0.9, side + ' rest pose should define a bend plane');
  }

  for (let frame = 0; frame < 48; frame += 1) {
    retargeter.apply(frame / 48 * Math.PI * 2, true);
    root.updateMatrixWorld(true);
    for (const side of ['left', 'right']) {
      const hip = mapping.bones[side + 'UpperLeg'].getWorldPosition(new THREE.Vector3());
      const knee = mapping.bones[side + 'LowerLeg'].getWorldPosition(new THREE.Vector3());
      const ankle = mapping.bones[side + 'Foot'].getWorldPosition(new THREE.Vector3());
      const axis = ankle.clone().sub(hip).normalize();
      const actual = knee.clone().sub(hip)
        .addScaledVector(axis, -knee.clone().sub(hip).dot(axis)).normalize();
      assert.ok(actual.dot(calibrated[side]) > 0.95,
        side + ' knee should not flip to the opposite anatomical bend side at frame ' + frame);
    }
  }
  retargeter.reset();
});

test('gait overlay changes mapped bones and reset restores the exact source pose', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const left = mapping.bones.leftUpperLeg;
  const base = left.quaternion.clone();
  const result = retargeter.apply(Math.PI / 2, true);
  assert.equal(result.enabled, true);
  assert.ok(result.applied > 0);
  assert.ok(1 - Math.abs(left.quaternion.dot(base)) > 1e-5);
  retargeter.reset();
  assert.ok(1 - Math.abs(left.quaternion.dot(base)) < 1e-7);
});

test('repeated frames replace rather than accumulate the previous additive overlay', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const left = mapping.bones.leftUpperLeg;
  const base = left.quaternion.clone();
  retargeter.apply(0.7, true);
  retargeter.apply(1.4, true);
  const second = left.quaternion.clone();
  retargeter.apply(1.4, true);
  assert.ok(1 - Math.abs(second.dot(left.quaternion)) < 1e-7);
  retargeter.apply(1.4, false);
  assert.ok(1 - Math.abs(left.quaternion.dot(base)) < 1e-7);
});

test('incomplete skeletons remain untouched and report missing required roles', () => {
  const root = new THREE.Group();
  const hips = makeBone('Hips', 1);
  root.add(hips);
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const before = hips.quaternion.clone();
  assert.equal(retargeter.enabled, false);
  assert.ok(retargeter.missing.includes('leftUpperLeg'));
  assert.equal(retargeter.apply(1, true).applied, 0);
  assert.ok(1 - Math.abs(before.dot(hips.quaternion)) < 1e-10);
});


test('stance foot remains fixed in world space while the opposite foot swings', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const leftFoot = mapping.bones.leftFoot;
  root.updateMatrixWorld(true);
  const baseline = leftFoot.getWorldPosition(new THREE.Vector3());
  retargeter.apply(Math.PI * 0.5, true); // left stance
  root.updateMatrixWorld(true);
  const plantedA = leftFoot.getWorldPosition(new THREE.Vector3());
  root.position.x += 0.05; // simulate root translation during stance
  retargeter.beginFrame(); // mixer frame boundary must not clear the world anchor
  retargeter.apply(Math.PI * 0.8, true); // still left stance
  root.updateMatrixWorld(true);
  const plantedB = leftFoot.getWorldPosition(new THREE.Vector3());
  assert.ok(plantedA.distanceTo(plantedB) < 1e-4, `planted foot drifted ${plantedA.distanceTo(plantedB)}`);
  assert.ok(plantedA.distanceTo(baseline) > 1e-4, 'stance target should include a stride offset');
});

test('swing foot lifts and returning to idle restores the source pose', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const leftFoot = mapping.bones.leftFoot;
  const leftUpper = mapping.bones.leftUpperLeg;
  const leftLower = mapping.bones.leftLowerLeg;
  root.updateMatrixWorld(true);
  const baselineFoot = leftFoot.getWorldPosition(new THREE.Vector3());
  const baseUpper = leftUpper.quaternion.clone();
  const baseLower = leftLower.quaternion.clone();
  const baseFoot = leftFoot.quaternion.clone();

  retargeter.apply(Math.PI * 1.5, true); // left swing midpoint
  root.updateMatrixWorld(true);
  const lifted = leftFoot.getWorldPosition(new THREE.Vector3());
  assert.ok(lifted.y > baselineFoot.y + 0.01, `swing foot did not lift: ${lifted.y} vs ${baselineFoot.y}`);

  retargeter.reset();
  assert.ok(1 - Math.abs(leftUpper.quaternion.dot(baseUpper)) < 1e-7);
  assert.ok(1 - Math.abs(leftLower.quaternion.dot(baseLower)) < 1e-7);
  assert.ok(1 - Math.abs(leftFoot.quaternion.dot(baseFoot)) < 1e-7);
});


test('calibrates a humanoid whose local up axis is not world Y', () => {
  const root = makeHumanoid();
  const quarterTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  root.traverse(node => {
    if (node.isBone) node.position.applyQuaternion(quarterTurn);
  });
  root.updateMatrixWorld(true);
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  assert.equal(retargeter.enabled, true);
  const axes = retargeter.axes;
  assert.ok(Math.abs(axes.up.dot(new THREE.Vector3(0, 0, 1))) > 0.99, 'up axis should follow the skeleton landmarks');
  assert.ok(Math.abs(axes.forward.dot(new THREE.Vector3(0, -1, 0))) > 0.99, 'forward should derive from left/right and up landmarks');

  const foot = mapping.bones.leftFoot;
  const before = foot.getWorldPosition(new THREE.Vector3());
  retargeter.apply(Math.PI * 1.5, true);
  root.updateMatrixWorld(true);
  const after = foot.getWorldPosition(new THREE.Vector3());
  const upWorld = axes.up.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
  assert.ok(after.clone().sub(before).dot(upWorld) > 0.01, 'swing clearance should follow the calibrated up axis');
});


test('aligns imported toe direction to the calibrated ground plane and resets cleanly', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const foot = mapping.bones.leftFoot;
  const toe = mapping.bones.leftToe;
  const base = foot.quaternion.clone();
  retargeter.apply(Math.PI * 0.5, true);
  root.updateMatrixWorld(true);
  const footPosition = foot.getWorldPosition(new THREE.Vector3());
  const toePosition = toe.getWorldPosition(new THREE.Vector3());
  const toeDirection = toePosition.sub(footPosition).normalize();
  const upWorld = retargeter.axes.up.clone().applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())).normalize();
  assert.ok(Math.abs(toeDirection.dot(upWorld)) < 1e-5, 'toe direction should lie in the ground plane');
  retargeter.reset();
  assert.ok(1 - Math.abs(foot.quaternion.dot(base)) < 1e-7, 'reset should restore the original foot rotation');
});

test('keeps IK stable for nearly straight imported legs', () => {
  const root = makeHumanoid();
  for (const side of ['Left', 'Right']) {
    const upper = root.getObjectByName(side + 'UpLeg');
    const lower = root.getObjectByName(side + 'Leg');
    const foot = root.getObjectByName(side + 'Foot');
    lower.position.z = 0;
    foot.position.z = 0;
    // Keep the chain almost collinear to exercise the solver's bend fallback.
    lower.position.x = 1e-7;
    foot.position.x = -1e-7;
  }
  root.updateMatrixWorld(true);
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  assert.equal(retargeter.enabled, true);
  assert.doesNotThrow(() => retargeter.apply(Math.PI * 0.5, true));
  root.updateMatrixWorld(true);
  for (const side of ['left', 'right']) {
    const upper = mapping.bones[side + 'UpperLeg'];
    const lower = mapping.bones[side + 'LowerLeg'];
    assert.ok(Number.isFinite(upper.quaternion.x + upper.quaternion.y + upper.quaternion.z + upper.quaternion.w));
    assert.ok(Number.isFinite(lower.quaternion.x + lower.quaternion.y + lower.quaternion.z + lower.quaternion.w));
  }
});


test('keeps imported foot grounding stable across rotated and uniformly scaled roots', () => {
  const cases = [
    { axis: new THREE.Vector3(0, 1, 0), angle: Math.PI / 3, scale: 0.65 },
    { axis: new THREE.Vector3(1, 0, 0), angle: -Math.PI / 4, scale: 1.7 },
    { axis: new THREE.Vector3(1, 2, 3).normalize(), angle: Math.PI * 0.72, scale: 1.0 }
  ];

  for (const { axis, angle, scale } of cases) {
    const root = makeHumanoid();
    root.position.set(1.3, -0.4, 2.1);
    root.quaternion.setFromAxisAngle(axis, angle);
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);

    const mapping = analyzeHumanoidSkeleton(root);
    const retargeter = createImportedGaitRetargeter(mapping, root);
    assert.equal(retargeter.enabled, true);

    const foot = mapping.bones.leftFoot;
    const toe = mapping.bones.leftToe;
    const base = foot.quaternion.clone();
    assert.doesNotThrow(() => retargeter.apply(Math.PI * 0.5, true));
    root.updateMatrixWorld(true);

    const footPosition = foot.getWorldPosition(new THREE.Vector3());
    const toePosition = toe.getWorldPosition(new THREE.Vector3());
    const toeDirection = toePosition.sub(footPosition).normalize();
    const upWorld = retargeter.axes.up
      .applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();
    assert.ok(
      Math.abs(toeDirection.dot(upWorld)) < 1e-5,
      `toe should stay in transformed ground plane (scale=${scale}, angle=${angle})`
    );

    retargeter.reset();
    assert.ok(
      1 - Math.abs(foot.quaternion.dot(base)) < 1e-7,
      'transformed-root reset should restore the original foot rotation'
    );
  }
});


test('support-aware pelvis transfer follows the stance side and resets without drift', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const hips = mapping.bones.hips;
  const base = hips.position.clone();

  retargeter.apply(0, true); // left stance
  const leftShift = hips.position.clone().sub(base);
  assert.ok(leftShift.x < 0, 'pelvis should shift toward the left support foot');
  retargeter.beginFrame();
  assert.ok(hips.position.distanceTo(base) < 1e-8, 'frame boundary should remove previous pelvis offset');

  retargeter.apply(Math.PI, true); // right stance
  const rightShift = hips.position.clone().sub(base);
  assert.ok(rightShift.x > 0, 'pelvis should shift toward the right support foot');
  retargeter.apply(Math.PI, true);
  assert.ok(hips.position.distanceTo(base.clone().add(rightShift)) < 1e-8, 'repeated phase must not accumulate offset');

  retargeter.reset();
  assert.ok(hips.position.distanceTo(base) < 1e-8, 'reset should restore the exact source pelvis position');
});


test('imported jump articulates hips, knees, ankles and arms then restores the source pose', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const roles = ['leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg',
    'leftFoot', 'rightFoot', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'spine', 'chest'];
  const base = Object.fromEntries(roles.map(role => [role, mapping.bones[role].quaternion.clone()]));
  const result = retargeter.applyJump({
    bodyPitch: -0.1, hipFold: -0.48, kneeFold: 0.78, ankleFold: -0.22,
    armRaise: -0.52, elbowFold: 0.24, finished: false
  });
  assert.equal(result.jumping, true);
  assert.ok(result.applied >= 10, 'jump should articulate the available full-body chains');
  for (const role of roles) {
    const changed = 1 - Math.abs(mapping.bones[role].quaternion.dot(base[role]));
    assert.ok(changed > 1e-6, role + ' should rotate during jump');
  }
  retargeter.beginFrame();
  for (const role of roles) {
    assert.ok(1 - Math.abs(mapping.bones[role].quaternion.dot(base[role])) < 1e-7,
      role + ' should restore the mixer/source pose at the next frame boundary');
  }
});

test('jump overlay is neutral for incomplete rigs and safely exits on landing', () => {
  const root = new THREE.Group();
  const hips = makeBone('Hips', 1);
  root.add(hips);
  const retargeter = createImportedGaitRetargeter(analyzeHumanoidSkeleton(root), root);
  assert.equal(retargeter.applyJump({ kneeFold: 0.8 }).applied, 0);
  assert.equal(retargeter.applyJump({ finished: true, kneeFold: 0.8 }).jumping, false);
});


test('jump landing blends into fixed world-space foot contacts as the root descends', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  root.position.y = 0.2;
  root.updateMatrixWorld(true);
  const first = retargeter.applyJump({
    rootY: 0.2, landingWeight: 0.35, bodyPitch: 0, hipFold: -0.1,
    kneeFold: 0.2, ankleFold: -0.04, finished: false
  });
  assert.equal(first.jumping, true);
  assert.ok(first.applied > 0);
  root.position.y = 0.1;
  root.updateMatrixWorld(true);
  const second = retargeter.applyJump({
    rootY: 0.1, landingWeight: 1, bodyPitch: 0, hipFold: 0,
    kneeFold: 0.05, ankleFold: 0, finished: false
  });
  assert.equal(second.footPlanting, false, 'contact must not be reported while the anchors are outside leg reach');
  root.position.y = 0;
  root.updateMatrixWorld(true);
  const settled = retargeter.applyJump({
    rootY: 0, landingWeight: 1, bodyPitch: 0, hipFold: 0,
    kneeFold: 0, ankleFold: 0, finished: false
  });
  assert.equal(settled.footPlanting, true, 'both feet should establish contact once the root reaches the floor');
  root.updateMatrixWorld(true);
  const plantedLeft = mapping.bones.leftFoot.getWorldPosition(new THREE.Vector3());
  const plantedRight = mapping.bones.rightFoot.getWorldPosition(new THREE.Vector3());
  retargeter.applyJump({
    rootY: 0, landingWeight: 1, bodyPitch: 0, hipFold: 0,
    kneeFold: 0, ankleFold: 0, finished: false
  });
  root.updateMatrixWorld(true);
  assert.ok(mapping.bones.leftFoot.getWorldPosition(new THREE.Vector3()).distanceTo(plantedLeft) < 1e-4,
    'left foot should remain planted across settled frames');
  assert.ok(mapping.bones.rightFoot.getWorldPosition(new THREE.Vector3()).distanceTo(plantedRight) < 1e-4,
    'right foot should remain planted across settled frames');
  retargeter.reset();
});


test('jump landing adds reversible pelvis drop, spine recoil and balanced leg follow-through', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const roles = ['hips', 'spine', 'chest', 'leftUpperLeg', 'rightUpperLeg',
    'leftLowerLeg', 'rightLowerLeg'];
  const basePosition = mapping.bones.hips.position.clone();
  const baseRotations = Object.fromEntries(roles.filter(role => role !== 'hips')
    .map(role => [role, mapping.bones[role].quaternion.clone()]));
  const result = retargeter.applyJump({
    rootY: 0.04, pelvisDrop: 0.05, spineRecoil: 0.03, hipSpread: 0.04,
    landingAsymmetry: 0.025, bodyPitch: 0.02, hipFold: 0.08,
    kneeFold: 0.25, ankleFold: -0.04, landingWeight: 0.4, finished: false
  });
  assert.equal(result.jumping, true);
  assert.ok(mapping.bones.hips.position.distanceTo(basePosition) > 0.01,
    'pelvis should absorb a portion of the landing compression');
  const upperLegMoved = ['leftUpperLeg', 'rightUpperLeg'].some(role =>
    1 - Math.abs(mapping.bones[role].quaternion.dot(baseRotations[role])) > 1e-6);
  assert.ok(upperLegMoved, 'at least one upper leg should retain follow-through after foot-contact IK');
  for (const role of roles.filter(role => !['hips', 'leftUpperLeg', 'rightUpperLeg'].includes(role))) {
    assert.ok(1 - Math.abs(mapping.bones[role].quaternion.dot(baseRotations[role])) > 1e-6,
      role + ' should receive landing follow-through');
  }
  retargeter.beginFrame();
  assert.ok(mapping.bones.hips.position.distanceTo(basePosition) < 1e-8,
    'pelvis translation should be removed at the next source-pose boundary');
  for (const role of roles.filter(role => role !== 'hips')) {
    assert.ok(1 - Math.abs(mapping.bones[role].quaternion.dot(baseRotations[role])) < 1e-7,
      role + ' should restore the exact source rotation');
  }
});


test('imported running coordinates pelvis, trunk, head and arm motion without accumulating overlays', () => {
  const root = makeHumanoid();
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const roles = ['hips', 'spine', 'chest', 'head', 'leftUpperArm'];
  const basePositions = mapping.bones.hips.position.clone();
  const baseRotations = Object.fromEntries(roles.filter(role => role !== 'hips')
    .map(role => [role, mapping.bones[role].quaternion.clone()]));
  const dynamics = {
    bob: 0.018, pitch: 0.045, supportShift: -0.025,
    counterLean: 0.02, armBoost: 1.18, headCounterYaw: -0.014
  };

  const result = retargeter.apply(Math.PI / 3, true, dynamics);
  assert.equal(result.enabled, true);
  assert.ok(result.applied > 0);
  assert.ok(mapping.bones.hips.position.distanceTo(basePositions) > 0.005,
    'pelvis should follow the blended support shift and vertical bounce');
  for (const role of ['spine', 'chest', 'head', 'leftUpperArm']) {
    assert.ok(1 - Math.abs(mapping.bones[role].quaternion.dot(baseRotations[role])) > 1e-7,
      role + ' should receive coordinated running motion');
  }

  retargeter.beginFrame();
  assert.ok(mapping.bones.hips.position.distanceTo(basePositions) < 1e-8);
  for (const role of roles.filter(role => role !== 'hips')) {
    assert.ok(1 - Math.abs(mapping.bones[role].quaternion.dot(baseRotations[role])) < 1e-7,
      role + ' should restore the exact source pose');
  }
});


test('imported trunk and head counter-rotation follow calibrated yaw and roll axes reversibly', () => {
  const root = makeHumanoid();
  root.rotation.set(0.18, 0.42, -0.11);
  root.updateMatrixWorld(true);
  const mapping = analyzeHumanoidSkeleton(root);
  const retargeter = createImportedGaitRetargeter(mapping, root);
  const roles = ['spine', 'chest', 'head'];
  const base = Object.fromEntries(roles.map(role => [role, mapping.bones[role].quaternion.clone()]));
  const result = retargeter.apply(Math.PI / 4, true, {
    bob: 0.01, pitch: 0.04, yaw: 0.026, roll: 0.021,
    supportShift: -0.02, counterLean: 0.018, armBoost: 1.18,
    headCounterYaw: -0.018, headCounterRoll: -0.01
  });
  assert.equal(result.enabled, true);
  for (const role of roles) {
    assert.ok(1 - Math.abs(mapping.bones[role].quaternion.dot(base[role])) > 1e-7,
      role + ' should receive pitch/yaw/roll coordination');
  }
  retargeter.beginFrame();
  for (const role of roles) {
    assert.ok(1 - Math.abs(mapping.bones[role].quaternion.dot(base[role])) < 1e-7,
      role + ' should restore its exact source rotation');
  }
});
