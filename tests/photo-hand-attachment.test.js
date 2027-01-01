import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { attachPhotoHandProp, releasePhotoHandProp, isPhotoHandPropAttached } from '../src/animation/photoHandAttachment.js';

function closeVector(actual, expected, epsilon = 1e-8) {
  assert.ok(actual.distanceTo(expected) < epsilon, `Expected ${actual.toArray()} to match ${expected.toArray()}`);
}

test('attaching a prop preserves world transform and makes it follow wrist motion', () => {
  const scene = new THREE.Scene();
  const character = new THREE.Group();
  scene.add(character);
  character.position.set(1, 0.5, -2);
  const wrist = new THREE.Group();
  wrist.name = 'Right_Wrist';
  wrist.position.set(0.4, 1, 0.2);
  character.add(wrist);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.1), new THREE.MeshStandardMaterial());
  prop.position.set(2, 1.8, 0.5);
  prop.rotation.set(0.2, 0.4, -0.1);
  scene.add(prop);
  scene.updateMatrixWorld(true);
  const before = prop.getWorldPosition(new THREE.Vector3());
  attachPhotoHandProp(wrist, prop);
  closeVector(prop.getWorldPosition(new THREE.Vector3()), before);
  assert.equal(prop.parent, wrist);
  assert.equal(isPhotoHandPropAttached(prop), true);
  wrist.position.x += 0.5;
  scene.updateMatrixWorld(true);
  closeVector(prop.getWorldPosition(new THREE.Vector3()), before.clone().add(new THREE.Vector3(0.5, 0, 0)));
});

test('releasing a prop preserves world transform and clears attachment metadata', () => {
  const scene = new THREE.Scene();
  const wrist = new THREE.Group();
  wrist.name = 'Left_Wrist';
  wrist.position.set(-1, 2, 0.5);
  scene.add(wrist);
  const prop = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshBasicMaterial());
  prop.position.set(0.2, -0.1, 0.3);
  wrist.add(prop);
  scene.updateMatrixWorld(true);
  attachPhotoHandProp(wrist, prop);
  wrist.rotation.y = 0.7;
  scene.updateMatrixWorld(true);
  const releasePosition = prop.getWorldPosition(new THREE.Vector3());
  releasePhotoHandProp(prop, scene);
  closeVector(prop.getWorldPosition(new THREE.Vector3()), releasePosition);
  assert.equal(prop.parent, scene);
  assert.equal(isPhotoHandPropAttached(prop), false);
});

test('attachment rejects invalid wrist pivots and release rejects unattached props', () => {
  const object = new THREE.Group();
  assert.throws(() => attachPhotoHandProp(new THREE.Group(), object), /wrist pivot/);
  assert.throws(() => releasePhotoHandProp(object, new THREE.Scene()), /currently attached/);
});
