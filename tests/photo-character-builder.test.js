import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPhotoCharacter, renderPhotoFaceCrop, normalizePhotoFraming, validatePhotoCharacterPackage } from '../src/characters/PhotoCharacterBuilder.js';

test('human photo builds have human anatomy, no tail, and keep the editable rig', async () => {
  const previousDocument = globalThis.document;
  const previousBitmap = globalThis.createImageBitmap;
  const context = {
    clearRect() {}, save() {}, beginPath() {}, roundRect() {}, clip() {}, drawImage() {}, restore() {}
  };
  globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: () => context }) };
  globalThis.createImageBitmap = async () => ({ width: 1024, height: 1536, close() {} });
  try {
    const file = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'portrait'], { type: 'image/png' });
    const human = await buildPhotoCharacter({ file, kind: 'human', style: 'toon', framing: { x: 100, y: 0, zoom: 2.4 } });
    assert.equal(human.root.getObjectByName('Tail'), undefined);
    assert.equal(human.root.getObjectByName('Muzzle'), undefined);
    assert.ok(human.root.getObjectByName('Nose_Bridge'));
    assert.ok(human.root.getObjectByName('Human_Eye_White'));
    assert.ok(human.root.getObjectByName('Human_Iris'));
    assert.ok(human.root.getObjectByName('Human_Smile'));
    assert.ok(human.root.getObjectByName('Shirt_Placket'));
    assert.equal(human.root.getObjectByName('Shirt_Button').name, 'Shirt_Button');
    assert.ok(human.root.getObjectByName('Chest_Pocket'));
    assert.ok(human.root.getObjectByName('Sleeve_Cuff'));
    assert.ok(human.root.getObjectByName('Shoe_Sole'));
    assert.ok(human.root.getObjectByName('Shoe_Lace'));
    assert.equal(human.root.getObjectByName('Photo_Face_Texture').geometry.type, 'SphereGeometry');
    assert.equal(human.root.getObjectByName('Left_Index_Finger_Segment').name, 'Left_Index_Finger_Segment');
    assert.equal(human.root.getObjectByName('Left_Thumb_Finger_Segment').name, 'Left_Thumb_Finger_Segment');
    assert.equal(human.rig.length, 35);
    assert.ok(human.root.getObjectByName('Left_Wrist'));
    assert.ok(human.root.getObjectByName('Right_Wrist'));
    assert.ok(human.root.getObjectByName('Left_Index_Finger_Base'));
    assert.ok(human.root.getObjectByName('Left_Index_Finger_Tip'));
    assert.ok(human.root.getObjectByName('Right_Thumb_Finger_Base'));
    assert.ok(human.root.getObjectByName('Left_Toe_Roll'));
    assert.equal(human.root.getObjectByName('Left_Index_Finger_Base').parent.name, 'Left_Wrist');
    assert.equal(human.parts.bodyBaseScaleY, human.parts.body.scale.y);
    assert.equal(human.root.userData.photoCharacter.generation, 'photo-assisted-procedural-v5');
    assert.equal(human.root.userData.photoCharacter.rigProfile, 'articulated-wrists-fingers-toes-v1');
    assert.deepEqual(human.root.userData.photoCharacter.sourceDimensions, [1024, 1536]);
    assert.deepEqual(human.root.userData.photoCharacter.faceCrop, { x: 100, y: 0, zoom: 2.4 });

    const animal = await buildPhotoCharacter({ file, kind: 'animal', style: 'toon' });
    assert.ok(animal.root.getObjectByName('Tail'));
    assert.ok(animal.root.getObjectByName('Muzzle'));
    assert.ok(animal.root.getObjectByName('Chest_Patch'));
    assert.ok(animal.root.getObjectByName('Paw_Toe'));
    assert.equal(animal.rig.length, 19);
    assert.ok(animal.root.getObjectByName('Left_Wrist'));
    assert.ok(animal.root.getObjectByName('Right_Paw_Toe_3'));
    assert.ok(animal.root.getObjectByName('Left_Paw_Toe_1'));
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


test('photo framing clamps invalid values and package validation preserves legacy packages', () => {
  assert.deepEqual(normalizePhotoFraming({ x: 120, y: -4, zoom: NaN }, true), { x: 100, y: 0, zoom: 1.35 });
  assert.deepEqual(normalizePhotoFraming({ x: 'bad', y: null, zoom: 9 }, false), { x: 50, y: 0, zoom: 2.4 });
  const legacy = validatePhotoCharacterPackage({
    format: '3d-cartoon-studio-character',
    version: 1,
    kind: 'human',
    style: 'toon',
    sourceName: 'portrait.png',
    imageDataUrl: 'data:image/png;base64,AAAA',
    framing: { x: 140, y: 30, zoom: 4 }
  });
  assert.equal(legacy.framing.x, 100);
  assert.equal(legacy.framing.zoom, 2.4);
  assert.throws(() => validatePhotoCharacterPackage({ ...legacy, imageDataUrl: 'https://example.com/photo.png' }), /invalid|unsupported|large/i);
  assert.throws(() => validatePhotoCharacterPackage({ ...legacy, kind: 'unknown' }), /invalid|unsupported|large/i);
});

test('photo builder rejects unsupported image MIME types before decoding', async () => {
  await assert.rejects(
    buildPhotoCharacter({ file: new Blob(['not an image'], { type: 'image/svg+xml' }) }),
    /PNG, JPG or WebP/
  );
});


test('photo crop preview falls back when canvas roundRect is unavailable', () => {
  let drew = false;
  const context = {
    clearRect() {}, save() {}, beginPath() {}, rect() {}, clip() {},
    drawImage() { drew = true; }, restore() {}
  };
  const canvas = { width: 128, height: 128, getContext: () => context };
  renderPhotoFaceCrop({ width: 400, height: 600 }, canvas);
  assert.equal(drew, true);
});

test('photo builder rejects spoofed MIME types and mismatched image signatures before decoding', async () => {
  const spoofedPng = new Blob(['not a PNG'], { type: 'image/png' });
  const mislabeledJpeg = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/jpeg' });
  await assert.rejects(buildPhotoCharacter({ file: spoofedPng }), /contents do not match/i);
  await assert.rejects(buildPhotoCharacter({ file: mislabeledJpeg }), /contents do not match/i);
});
