import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { attachPhotoHandObject, releasePhotoHandObject } from '../src/animation/photoHandObjectGrip.js';

function makeCharacter() {
  const root = new THREE.Group();
  const left = new THREE.Group();
  left.name = 'Left_Wrist';
  left.position.set(-1, 1, 0.2);
  const right = new THREE.Group();
  right.name = 'Right_Wrist';
  right.position.set(1, 1, 0.2);
  root.add(left, right);
  return root;
}

function worldPose(object) {
  object.updateWorldMatrix(true, false);
  return {
    position: object.getWorldPosition(new THREE.Vector3()),
    quaternion: object.getWorldQuaternion(new THREE.Quaternion()),
    scale: object.getWorldScale(new THREE.Vector3())
  };
}

function assertPoseClose(actual, expected) {
  assert.ok(actual.position.distanceTo(expected.position) < 1e-8);
  assert.ok(1 - Math.abs(actual.quaternion.dot(expected.quaternion)) < 1e-8);
  assert.ok(actual.scale.distanceTo(expected.scale) < 1e-8);
}

test('attaches a prop to the selected wrist and preserves its complete world pose', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  root.rotation.y = 0.25;
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  prop.position.set(2, 1.5, 0.4);
  prop.rotation.set(0.15, -0.3, 0.2);
  prop.scale.setScalar(1.2);
  scene.add(prop);
  scene.updateMatrixWorld(true);
  const before = worldPose(prop);
  const wrist = attachPhotoHandObject(root, prop, 'right');
  assert.equal(prop.parent, wrist);
  assertPoseClose(worldPose(prop), before);
  assert.equal(prop.userData.photoHandGripSide, 'right');
});

test('attached prop follows wrist rotation and release preserves its world pose', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const prop = new THREE.Mesh(new THREE.SphereGeometry(0.08), new THREE.MeshBasicMaterial());
  scene.add(prop);
  attachPhotoHandObject(root, prop, 'left');
  prop.position.set(0.02, -0.12, 0.14);
  const beforeRotation = worldPose(prop);
  root.getObjectByName('Left_Wrist').rotation.z = 0.65;
  scene.updateMatrixWorld(true);
  const afterRotation = worldPose(prop);
  assert.ok(beforeRotation.quaternion.angleTo(afterRotation.quaternion) > 0.1);
  releasePhotoHandObject(prop, scene);
  scene.updateMatrixWorld(true);
  assert.equal(prop.parent, scene);
  assertPoseClose(worldPose(prop), afterRotation);
  assert.equal('photoHandGripSide' in prop.userData, false);
});

test('rejects invalid hand side, root, object, and destination', () => {
  const root = makeCharacter();
  const prop = new THREE.Group();
  assert.throws(() => attachPhotoHandObject(root, prop, 'middle'), /left or right/);
  assert.throws(() => attachPhotoHandObject(root, {}, 'right'), /Three.js Object3D/);
  assert.throws(() => attachPhotoHandObject(new THREE.Group(), prop, 'right'), /wrist is not available/);
  assert.throws(() => releasePhotoHandObject(prop, {}), /Three.js scene/);
});
