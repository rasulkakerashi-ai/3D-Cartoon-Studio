import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { attachObjectToPhotoHand, releaseObjectFromPhotoHand } from '../src/animation/photoHandGrasp.js';

function makeCharacter() {
  const root = new THREE.Group();
  const wrist = new THREE.Group();
  wrist.name = 'Right_Wrist';
  wrist.position.set(1, 1, 0);
  root.add(wrist);
  const left = new THREE.Group();
  left.name = 'Left_Wrist';
  left.position.set(-1, 1, 0);
  root.add(left);
  return root;
}

function worldPosition(object) {
  object.updateWorldMatrix(true, false);
  return object.getWorldPosition(new THREE.Vector3());
}

test('attaching a prop parents it to the selected wrist and it follows arm movement', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.1), new THREE.MeshBasicMaterial());
  prop.position.set(3, 2, 1);
  scene.add(prop);

  const result = attachObjectToPhotoHand(root, prop, 'right');
  assert.equal(result.wrist, root.getObjectByName('Right_Wrist'));
  assert.equal(prop.parent, result.wrist);
  assert.equal(prop.userData.photoHandGrip.side, 'right');
  const heldAt = worldPosition(prop);
  result.wrist.position.x += 0.5;
  const movedTo = worldPosition(prop);
  assert.ok(Math.abs((movedTo.x - heldAt.x) - 0.5) < 1e-8);
});

test('release restores the original parent and preserves world transform', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const propParent = new THREE.Group();
  propParent.position.set(2, 0, -1);
  scene.add(propParent);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  prop.position.set(0.3, 0.4, 0.5);
  propParent.add(prop);

  attachObjectToPhotoHand(root, prop, 'left');
  const before = prop.matrixWorld.clone();
  assert.equal(releaseObjectFromPhotoHand(prop), true);
  assert.equal(prop.parent, propParent);
  prop.updateWorldMatrix(true, false);
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(prop.matrixWorld.elements[i] - before.elements[i]) < 1e-8);
  assert.equal(releaseObjectFromPhotoHand(prop), false);
});

test('grasp rejects invalid sides, geometry-free props and character-owned meshes', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  assert.throws(() => attachObjectToPhotoHand(root, mesh, 'both'), /Unknown hand side/);
  const empty = new THREE.Group();
  scene.add(empty);
  assert.throws(() => attachObjectToPhotoHand(root, empty, 'right'), /measurable geometry/);
  const internal = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  root.add(internal);
  assert.throws(() => attachObjectToPhotoHand(root, internal, 'right'), /already inside/);
});

test('grasp can be moved from one wrist to the other without losing original parent', () => {
  const root = makeCharacter();
  const scene = new THREE.Scene();
  scene.add(root);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  scene.add(prop);
  attachObjectToPhotoHand(root, prop, 'right');
  attachObjectToPhotoHand(root, prop, 'left');
  assert.equal(prop.parent, root.getObjectByName('Left_Wrist'));
  releaseObjectFromPhotoHand(prop);
  assert.equal(prop.parent, scene);
});
