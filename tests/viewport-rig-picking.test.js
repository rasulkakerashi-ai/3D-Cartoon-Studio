import test from 'node:test';
import assert from 'node:assert/strict';
import { pickEditablePivot } from '../src/characters/viewportRigPicking.js';

function node(name, userData = {}) {
  return { name, userData, parent: null, children: [] };
}
function add(parent, child) {
  child.parent = parent;
  parent.children.push(child);
  return child;
}
function raycaster(hitObject) {
  return { intersectObjects: () => hitObject ? [{ object: hitObject }] : [] };
}

test('resolves a mesh hit to the nearest editable pivot', () => {
  const root = node('character');
  const torso = add(root, node('Torso_Rig', { isEditablePivot: true }));
  const arm = add(torso, node('Left_Elbow', { isEditablePivot: true }));
  const mesh = add(arm, node('ForearmMesh'));
  assert.equal(pickEditablePivot(root, raycaster(mesh)), arm);
});

test('resolves imported bone hits and ignores non-editable branches', () => {
  const root = node('character');
  const bone = add(root, node('mixamorig:Head', {}));
  bone.isBone = true;
  const mesh = add(bone, node('HeadMesh'));
  assert.equal(pickEditablePivot(root, raycaster(mesh)), bone);
  const decorative = add(root, node('Decoration'));
  assert.equal(pickEditablePivot(root, raycaster(decorative)), null);
});

test('returns null safely for missing roots, raycasters and empty hits', () => {
  const root = node('character');
  assert.equal(pickEditablePivot(null, raycaster(null)), null);
  assert.equal(pickEditablePivot(root, null), null);
  assert.equal(pickEditablePivot(root, raycaster(null)), null);
});
