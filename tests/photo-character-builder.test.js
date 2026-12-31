import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildPhotoCharacter, renderPhotoFaceCrop } from '../src/characters/PhotoCharacterBuilder.js';

test('human photo builds have human anatomy, no tail, and keep the editable rig', async () => {
  const previousDocument = globalThis.document;
  const previousBitmap = globalThis.createImageBitmap;
  const context = {
    clearRect() {}, save() {}, beginPath() {}, roundRect() {}, clip() {}, drawImage() {}, restore() {}
  };
  globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: () => context }) };
  globalThis.createImageBitmap = async () => ({ width: 1024, height: 1536, close() {} });
  try {
    const file = new Blob(['portrait'], { type: 'image/png' });
    const human = await buildPhotoCharacter({ file, kind: 'human', style: 'toon', framing: { x: 100, y: 0, zoom: 2.4 } });
    assert.equal(human.root.getObjectByName('Tail'), undefined);
    assert.equal(human.root.getObjectByName('Muzzle'), undefined);
    assert.ok(human.root.getObjectByName('Nose_Bridge'));
    assert.ok(human.root.getObjectByName('Human_Eye_White'));
    assert.ok(human.root.getObjectByName('Human_Iris'));
    assert.ok(human.root.getObjectByName('Human_Smile'));
    assert.ok(human.root.getObjectByName('Hair_Lock'), 'hair silhouette should have layered locks');
    assert.ok(human.root.getObjectByName('Shirt_Collar'), 'human clothing should include a collar');
    assert.ok(human.root.getObjectByName('Belt_Buckle'), 'human clothing should include a waist detail');
    assert.ok(human.root.getObjectByName('Sleeve_Cuff'), 'arms should include a sleeve cuff');
    assert.ok(human.root.getObjectByName('Shoe_Sole'), 'feet should include a distinct sole');
    assert.ok(human.root.getObjectByName('Shoe_Lace'), 'human shoes should include lightweight laces');
    for (const name of ['Shoulder_Joint', 'Elbow_Joint', 'Hip_Joint', 'Knee_Joint', 'Ankle_Joint']) {
      assert.ok(human.root.getObjectByName(name), `${name} should visibly reinforce the articulation pivot`);
    }
    const leftElbow = human.root.getObjectByName('Left_Elbow');
    const leftShoulder = human.root.getObjectByName('Left_Shoulder');
    assert.equal(leftElbow.parent, leftShoulder, 'elbow pivot must remain hierarchically attached to shoulder');
    const leftKnee = human.root.getObjectByName('Left_Knee');
    const leftHip = human.root.getObjectByName('Left_Hip');
    assert.equal(leftKnee.parent, leftHip, 'knee pivot must remain hierarchically attached to hip');
    assert.equal(human.root.getObjectByName('Finger').name, 'Finger');
    assert.equal(human.root.getObjectByName('Thumb').name, 'Thumb');
    assert.equal(human.rig.length, 11);
    assert.equal(human.parts.bodyBaseScaleY, human.parts.body.scale.y);
    assert.equal(human.root.userData.photoCharacter.generation, 'photo-assisted-procedural-v6');
    assert.deepEqual(human.root.userData.photoCharacter.proportions, { head: 1, arm: 1, leg: 1 });
    assert.deepEqual(human.root.userData.photoCharacter.faceCrop, { x: 100, y: 0, zoom: 2.4 });

    const chibi = await buildPhotoCharacter({ file, kind: 'human', style: 'chibi' });
    const stylized = await buildPhotoCharacter({ file, kind: 'human', style: 'stylized' });
    for (const [character, expected] of [
      [chibi, { head: 1.18, arm: 0.90, leg: 0.94 }],
      [stylized, { head: 0.94, arm: 1.02, leg: 1.02 }]
    ]) {
      assert.deepEqual(character.root.userData.photoCharacter.proportions, expected);
      character.root.updateMatrixWorld(true);
      for (const side of ['Left', 'Right']) {
        const hip = character.root.getObjectByName(side + '_Hip');
        const shoulder = character.root.getObjectByName(side + '_Shoulder');
        const ankle = character.root.getObjectByName(side + '_Ankle');
        const ankleWorld = ankle.getWorldPosition(new THREE.Vector3());
        assert.ok(Math.abs(hip.scale.y - expected.leg) < 1e-8, side + ' leg should use the selected proportion');
        assert.ok(Math.abs(shoulder.scale.y - expected.arm) < 1e-8, side + ' arm should use the selected proportion');
        assert.ok(Math.abs(ankleWorld.y - 0.02) < 1e-8, side + ' ankle pivot must remain at the calibrated floor height');
      }
      assert.ok(Math.abs(character.parts.legs[0].upperLength - 0.34 * expected.leg) < 1e-8);
      assert.ok(Math.abs(character.parts.legs[0].lowerLength - 0.30 * expected.leg) < 1e-8);
      assert.ok(Math.abs(character.parts.legs[0].hipHeight - (0.69 - 0.64 * (1 - expected.leg))) < 1e-8);
      assert.ok(Math.abs(character.parts.legs[0].soleOffsetY + 0.12 * expected.leg) < 1e-8);
    }

    const animal = await buildPhotoCharacter({ file, kind: 'animal', style: 'toon' });
    assert.ok(animal.root.getObjectByName('Tail'));
    assert.ok(animal.root.getObjectByName('Muzzle'));
    assert.equal(animal.rig.length, 11);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previousBitmap;
  }
});

test('live crop preview uses the same crop renderer as the character texture', () => {
  const calls = [];
  const context = { clearRect: (...args) => calls.push(['clear', ...args]), save() {}, beginPath() {}, roundRect() {}, clip() {}, drawImage: (...args) => calls.push(['draw', ...args]), restore() {} };
  const canvas = { width: 320, height: 320, getContext: () => context };
  renderPhotoFaceCrop({ width: 800, height: 1200 }, canvas, { x: 50, y: 13, zoom: 1.35 });
  const draw = calls.find(call => call[0] === 'draw');
  assert.ok(draw, 'crop renderer should draw the source photo');
  assert.equal(draw.length, 10, 'drawImage should receive source and destination rectangles');
  assert.equal(draw[8], 320);
  assert.equal(draw[9], 320);
});
