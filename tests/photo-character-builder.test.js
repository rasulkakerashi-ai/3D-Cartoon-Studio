import test from 'node:test';
import assert from 'node:assert/strict';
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
    assert.equal(human.root.userData.photoCharacter.generation, 'photo-assisted-procedural-v5');
    assert.deepEqual(human.root.userData.photoCharacter.faceCrop, { x: 100, y: 0, zoom: 2.4 });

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
