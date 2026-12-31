import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPhotoCharacter } from '../src/characters/PhotoCharacterBuilder.js';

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
    assert.equal(human.rig.length, 11);
    assert.equal(human.root.userData.photoCharacter.generation, 'photo-assisted-procedural-v2');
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
