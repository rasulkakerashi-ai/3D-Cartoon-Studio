import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { analyzeHumanoidSkeleton, getHumanoidMappingSummary } from '../src/animation/skeletonMapping.js';

function skeleton(names) {
  const root = new THREE.Group();
  for (const name of names) {
    const bone = new THREE.Bone();
    bone.name = name;
    root.add(bone);
  }
  return root;
}

test('maps common Mixamo humanoid names into semantic left/right roles', () => {
  const root = skeleton([
    'mixamorigHips', 'mixamorigSpine', 'mixamorigSpine1', 'mixamorigNeck', 'mixamorigHead',
    'mixamorigLeftArm', 'mixamorigLeftForeArm', 'mixamorigLeftHand',
    'mixamorigRightArm', 'mixamorigRightForeArm', 'mixamorigRightHand',
    'mixamorigLeftUpLeg', 'mixamorigLeftLeg', 'mixamorigLeftFoot', 'mixamorigLeftToeBase',
    'mixamorigRightUpLeg', 'mixamorigRightLeg', 'mixamorigRightFoot', 'mixamorigRightToeBase'
  ]);
  const result = analyzeHumanoidSkeleton(root);
  assert.equal(result.bones.hips.name, 'mixamorigHips');
  assert.equal(result.bones.leftUpperArm.name, 'mixamorigLeftArm');
  assert.equal(result.bones.rightLowerArm.name, 'mixamorigRightForeArm');
  assert.equal(result.bones.leftUpperLeg.name, 'mixamorigLeftUpLeg');
  assert.equal(result.bones.rightToe.name, 'mixamorigRightToeBase');
  assert.equal(result.boneCount, 19);
  assert.equal(result.mappedCount, 19);
  assert.equal(result.coverage, 1);
});

test('maps common Blender-style names and leaves unknown or ambiguous bones visible', () => {
  const result = analyzeHumanoidSkeleton(skeleton([
    'Hips', 'Spine', 'Chest', 'Neck', 'Head',
    'Left_UpperArm', 'Left_Forearm', 'Right_UpperArm', 'Right_Forearm',
    'Left_Thigh', 'Left_Shin', 'Right_Thigh', 'Right_Shin',
    'FingerIndex1', 'Left_Hand', 'Left_Hand'
  ]));
  assert.equal(result.bones.chest.name, 'Chest');
  assert.equal(result.bones.leftUpperArm.name, 'Left_UpperArm');
  assert.equal(result.bones.leftLowerLeg.name, 'Left_Shin');
  assert.ok(result.unmapped.includes('FingerIndex1'));
  assert.ok(result.ambiguous.some(item => item.startsWith('leftHand:')));
  assert.equal(result.mappedCount, 13);
});

test('handles empty and non-skeletal roots without throwing', () => {
  const result = analyzeHumanoidSkeleton(new THREE.Group());
  assert.equal(result.boneCount, 0);
  assert.equal(result.coverage, 0);
  assert.equal(getHumanoidMappingSummary(result), 'No skeletal bones');
});

test('summary distinguishes core humanoid coverage from partial mappings', () => {
  const full = analyzeHumanoidSkeleton(skeleton([
    'Hips', 'Head', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg'
  ]));
  assert.match(getHumanoidMappingSummary(full), /core body mapped/);
  const partial = analyzeHumanoidSkeleton(skeleton(['Hips', 'Head', 'LeftArm']));
  assert.match(getHumanoidMappingSummary(partial), /partial/);
});
