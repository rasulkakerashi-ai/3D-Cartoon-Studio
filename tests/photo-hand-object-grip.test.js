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

function worldPosition(object) {
  object.updateWorldMatrix(true, false);
  return object.getWorldPosition(new THREE.Vector3()).toArray();
}

test('attaches a prop to the selected wrist and preserves its world transform', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  prop.position.set(2, 1.5, 0.4);
  scene.add(prop);
  const before = worldPosition(prop);
  const wrist = attachPhotoHandObject(root, prop, 'right');
  assert.equal(prop.parent, wrist);
  assert.deepEqual(worldPosition(prop).map(n => Math.round(n * 1e6) / 1e6), before.map(n => Math.round(n * 1e6) / 1e6));
  assert.equal(prop.userData.photoHandGripSide, 'right');
});

test('release reparents the prop to the scene without a world-space jump', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const prop = new THREE.Mesh(new THREE.SphereGeometry(0.08), new THREE.MeshBasicMaterial());
  scene.add(prop);
  attachPhotoHandObject(root, prop, 'left');
  prop.position.set(0.02, -0.12, 0.14);
  const before = worldPosition(prop);
  releasePhotoHandObject(prop, scene);
  assert.equal(prop.parent, scene);
  assert.deepEqual(worldPosition(prop).map(n => Math.round(n * 1e6) / 1e6), before.map(n => Math.round(n * 1e6) / 1e6));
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

test('optional centerAt aligns an off-origin prop geometry with the palm grip point', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const prop = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.1), new THREE.MeshBasicMaterial());
  mesh.position.set(0.45, 0.2, 0.1);
  prop.add(mesh);
  prop.position.set(3, 2, 1);
  scene.add(prop);

  const wrist = attachPhotoHandObject(root, prop, 'right', { centerAt: [0, -0.12, 0.14] });
  const bounds = new THREE.Box3().setFromObject(prop);
  const center = bounds.getCenter(new THREE.Vector3());
  const target = wrist.localToWorld(new THREE.Vector3(0, -0.12, 0.14));
  assert.ok(center.distanceTo(target) < 1e-8);
});
