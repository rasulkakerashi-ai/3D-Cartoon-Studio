import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyPhotoHandPose, applyPhotoHandGrip, calculatePhotoGripProfile, transitionPhotoHandGrip, transitionPhotoHandPose, PHOTO_HAND_POSES } from '../src/animation/photoHandPoses.js';

function makeHumanHands() {
  const root = new THREE.Group();
  for (const side of ['Left', 'Right']) {
    const wrist = new THREE.Group();
    wrist.name = side + '_Wrist';
    root.add(wrist);
    for (const finger of ['Little', 'Ring', 'Middle', 'Index', 'Thumb']) {
      const base = new THREE.Group();
      base.name = side + '_' + finger + '_Finger_Base';
      wrist.add(base);
      if (finger !== 'Thumb') {
        const tip = new THREE.Group();
        tip.name = side + '_' + finger + '_Finger_Tip';
        base.add(tip);
      } else {
        const tip = new THREE.Group();
        tip.name = side + '_Thumb_Finger_Tip';
        base.add(tip);
      }
    }
  }
  return root;
}

test('photo hand presets are available and update both articulated hands', () => {
  const root = makeHumanHands();
  assert.deepEqual(PHOTO_HAND_POSES, ['relaxed', 'open', 'fist', 'point', 'grip']);
  assert.equal(applyPhotoHandPose(root, 'fist', 'both'), 20);
  assert.ok(Math.abs(root.getObjectByName('Left_Index_Finger_Base').rotation.z - (-0.92 * 0.82)) < 1e-9);
  assert.ok(root.getObjectByName('Right_Ring_Finger_Tip').rotation.z < -0.5);
  assert.equal(applyPhotoHandPose(root, 'relaxed', 'both'), 20);
  assert.ok(Math.abs(root.getObjectByName('Left_Index_Finger_Base').rotation.z) < 0.1);
});

test('open and point poses keep the index finger readable', () => {
  const root = makeHumanHands();
  applyPhotoHandPose(root, 'open');
  assert.notEqual(root.getObjectByName('Left_Little_Finger_Base').rotation.y, 0);
  const leftIndexBefore = root.getObjectByName('Left_Index_Finger_Base').rotation.z;
  applyPhotoHandPose(root, 'point', 'right');
  assert.equal(root.getObjectByName('Left_Index_Finger_Base').rotation.z, leftIndexBefore);
  assert.ok(Math.abs(root.getObjectByName('Right_Index_Finger_Base').rotation.z) < 0.1);
  assert.ok(root.getObjectByName('Right_Ring_Finger_Base').rotation.z < -0.8);
});

test('hand pose application tolerates missing hands and rejects invalid presets', () => {
  assert.equal(applyPhotoHandPose(new THREE.Group(), 'open'), 0);
  assert.throws(() => applyPhotoHandPose(makeHumanHands(), 'wave'), /Unknown hand pose/);
  assert.throws(() => applyPhotoHandPose(makeHumanHands(), 'open', 'center'), /Unknown hand side/);
});



test('size-aware grip curls more for small objects and opens for larger objects', () => {
  const small = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8));
  const large = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.18));
  const smallProfile = calculatePhotoGripProfile(small);
  const largeProfile = calculatePhotoGripProfile(large);
  assert.ok(smallProfile.curl > largeProfile.curl);
  assert.ok(largeProfile.spread > smallProfile.spread);
  assert.ok(smallProfile.thumb > 0.58 && smallProfile.thumb < 0.86);
  assert.deepEqual(smallProfile.objectSize.map(value => Math.round(value * 1000)), [50, 50, 50]);
});

test('size-aware grip applies only to the requested hand and reports measured target size', () => {
  const root = makeHumanHands();
  const target = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.06));
  const result = applyPhotoHandGrip(root, target, 'left');
  assert.equal(result.changed, 10);
  assert.deepEqual(result.objectSize.map(value => Math.round(value * 100)), [12, 8, 6]);
  assert.ok(root.getObjectByName('Left_Index_Finger_Base').rotation.z < -0.3);
  assert.equal(root.getObjectByName('Right_Index_Finger_Base').rotation.z, 0);
});


test('size-aware grip supports a smooth-transition API and preserves per-hand results', async () => {
  const root = makeHumanHands();
  const target = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8));
  const result = await transitionPhotoHandGrip(root, target, 'right', 0);
  assert.equal(result.changed, 10);
  assert.ok(result.profiles.right.curl > 0.4);
  assert.equal(result.profiles.left, undefined);
  assert.equal(root.getObjectByName('Left_Index_Finger_Base').rotation.z, 0);
  assert.ok(root.getObjectByName('Right_Index_Finger_Base').rotation.z < -0.3);
});

test('size-aware grip rejects non-3D and geometry-free targets', () => {
  assert.throws(() => calculatePhotoGripProfile({}, 0.21), /Three.js Object3D/);
  assert.throws(() => calculatePhotoGripProfile(new THREE.Group()), /no measurable geometry/);
  assert.throws(() => applyPhotoHandGrip(makeHumanHands(), new THREE.Group()), /no measurable geometry/);
});

test('hand pose transitions reach the target pose and isolate the requested side', async () => {
  const root = makeHumanHands();
  const changed = await transitionPhotoHandPose(root, 'grip', 'left', 0);
  assert.equal(changed, 10);
  assert.ok(root.getObjectByName('Left_Index_Finger_Base').rotation.z < -0.5);
  assert.equal(root.getObjectByName('Right_Index_Finger_Base').rotation.z, 0);
});


test('hand pose transition interpolates instead of snapping to its endpoint', async () => {
  const root = makeHumanHands();
  const previousRaf = globalThis.requestAnimationFrame;
  const frames = [];
  globalThis.requestAnimationFrame = callback => { frames.push(callback); return frames.length; };
  try {
    const finished = transitionPhotoHandPose(root, 'fist', 'right', 100);
    assert.equal(frames.length, 1);
    frames.shift()(performance.now() + 50);
    const middle = root.getObjectByName('Right_Index_Finger_Base').rotation.z;
    assert.ok(middle < -0.05 && middle > -0.8, `expected intermediate curl, got ${middle}`);
    frames.shift()(performance.now() + 200);
    assert.equal(await finished, 10);
    assert.ok(root.getObjectByName('Right_Index_Finger_Base').rotation.z < -0.6);
  } finally {
    if (previousRaf === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = previousRaf;
  }
});
