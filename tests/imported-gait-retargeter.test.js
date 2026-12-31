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
    upperLeg.add(lowerLeg);
    const foot = makeBone(side + 'Foot', -0.38);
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
