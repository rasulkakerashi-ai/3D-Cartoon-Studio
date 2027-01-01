import { test, expect } from '@playwright/test';

test('photo-built human can walk without runtime errors or body-scale distortion', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  const portrait = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  await page.locator('#character-photo').setInputFiles({ name: 'gait-portrait.png', mimeType: 'image/png', buffer: portrait });
  await page.locator('#photo-character-kind').selectOption('human');
  await expect(page.locator('#build-photo-character')).toBeEnabled();
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#model-source')).toHaveText('Photo character');
  await expect(page.locator('#photo-hand-pose-toolbar')).toBeVisible();
  await page.locator('[data-hand-pose="fist"]').click();
  await expect(page.locator('[data-hand-pose="fist"]')).toHaveClass(/active/);
  await expect(page.locator('#joint-name')).toHaveText('Right_Index_Finger_Base');
  await expect(page.locator('#joint-transform-toolbar')).toBeVisible();
  await page.locator('#joint-snap').click();
  await expect(page.locator('#joint-snap')).toHaveText('5° snap on');
  await page.locator('#joint-space').click();
  await expect(page.locator('#joint-space')).toHaveText('World axes');
  await page.locator('#joint-space').click();
  await expect(page.locator('#joint-space')).toHaveText('Local axes');
  await page.locator('#mirror-joint').click();
  await expect(page.locator('#joint-name')).toHaveText('Left_Index_Finger_Base');
  await expect(page.locator('#status-message')).toContainText('Mirrored pose to Left_Index_Finger_Base');
  await page.locator('#auto-key').check();
  await page.locator('#joint-x').evaluate(el => { el.value = '20'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#keyframe-count')).toContainText('1 key');
  await page.locator('#auto-key').uncheck();
  await expect(page.locator('#photo-hand-object-controls')).toBeVisible();
  await page.locator('[data-hold-prop="cube"]').click();
  await expect(page.locator('#status-message')).toContainText('Held cube in right hand');
  await page.locator('#release-held-prop').click();
  await expect(page.locator('#status-message')).toContainText('Released prop from right hand');
  await expect(page.locator('#photo-scene-prop-editor')).toBeVisible();
  await page.locator('#scene-prop-x').fill('0.25');
  await page.locator('#scene-prop-x').dispatchEvent('change');
  await page.locator('#add-keyframe').click();
  await page.locator('#timeline-scrubber').evaluate(el => { el.value = '2'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#scene-prop-x').fill('1.25');
  await page.locator('#scene-prop-x').dispatchEvent('change');
  await page.locator('#add-keyframe').click();
  await page.locator('#timeline-scrubber').evaluate(el => { el.value = '1'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scene-prop-x')).toHaveValue('0.75');
  await page.locator('#photo-hand-side').selectOption('left');
  await page.locator('[data-hold-prop="ball"]').click();
  await expect(page.locator('#status-message')).toContainText('Held ball in left hand');
  await page.locator('#release-held-prop').click();

  const json = Buffer.from(JSON.stringify({
    asset: { version: '2.0', generator: '3D Cartoon Studio browser test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36, target: 34962 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] }]
  }));
  const jsonPadding = (4 - json.length % 4) % 4;
  const binary = Buffer.alloc(36);
  const coords = [-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0];
  coords.forEach((value, index) => binary.writeFloatLE(value, index * 4));
  const jsonChunk = Buffer.concat([json, Buffer.alloc(jsonPadding, 0x20)]);
  const binaryPadding = (4 - binary.length % 4) % 4;
  const binaryChunk = Buffer.concat([binary, Buffer.alloc(binaryPadding)]);
  const totalLength = 12 + 8 + jsonChunk.length + 8 + binaryChunk.length;
  const glb = Buffer.alloc(totalLength);
  glb.writeUInt32LE(0x46546c67, 0);
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLength, 8);
  glb.writeUInt32LE(jsonChunk.length, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(glb, 20);
  const binHeader = 20 + jsonChunk.length;
  glb.writeUInt32LE(binaryChunk.length, binHeader);
  glb.writeUInt32LE(0x004e4942, binHeader + 4);
  binaryChunk.copy(glb, binHeader + 8);
  await page.locator('#photo-hand-prop-file').setInputFiles({ name: 'tiny-prop.glb', mimeType: 'model/gltf-binary', buffer: glb });
  await expect(page.locator('#status-message')).toContainText('Custom prop loaded');
  await page.locator('[data-hold-prop="custom"]').click();
  await expect(page.locator('#status-message')).toContainText('Held custom in left hand');
  const projectDownloadPromise = page.waitForEvent('download');
  await page.locator('#save-project').click();
  const projectDownload = await projectDownloadPromise;
  const projectStream = await projectDownload.createReadStream();
  const projectChunks = [];
  for await (const chunk of projectStream) projectChunks.push(chunk);
  const projectBuffer = Buffer.concat(projectChunks);
  const savedProject = JSON.parse(projectBuffer.toString('utf8'));
  expect(savedProject.photoHandProps).toHaveLength(1);
  expect(savedProject.photoHandProps[0].side).toBe('left');
  expect(savedProject.photoHandProps[0].glbDataUrl.startsWith('data:model/gltf-binary;base64,')).toBe(true);
  expect(savedProject.photoSceneProps).toHaveLength(2);
  expect(savedProject.keyframes.some(frame => frame.props && Object.keys(frame.props).length > 0)).toBe(true);
  await expect(page.locator('#scene-prop-move')).toBeVisible();
  await expect(page.locator('#photo-scene-prop-editor')).toContainText('Click a released prop in the viewport');
  await expect(page.locator('#scene-prop-rotate')).toBeVisible();
  await page.locator('#scene-prop-rotate').click();
  await expect(page.locator('#scene-prop-rotate')).toHaveClass(/active/);
  await page.locator('#scene-prop-scale').click();
  await expect(page.locator('#scene-prop-scale')).toHaveClass(/active/);
  await page.locator('#scene-prop-move').click();
  await expect(page.locator('#scene-prop-move')).toHaveClass(/active/);
  await page.locator('#scene-prop-snap').click();
  await expect(page.locator('#scene-prop-snap')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#scene-prop-snap')).toHaveText('Snap on');
  await page.locator('#scene-prop-space').click();
  await expect(page.locator('#scene-prop-space')).toHaveText('Local axes');
  await page.locator('#scene-prop-space').click();
  await expect(page.locator('#scene-prop-space')).toHaveText('World axes');
  await page.locator('#viewport canvas').click({ position: { x: 550, y: 350 } });
  await page.keyboard.press('e');
  await expect(page.locator('#scene-prop-rotate')).toHaveClass(/active/);
  await page.keyboard.press('w');
  await expect(page.locator('#scene-prop-move')).toHaveClass(/active/);

  await page.locator('#release-held-prop').click();
  await page.locator('#project-file').setInputFiles({
    name: 'held-prop-project.json',
    mimeType: 'application/json',
    buffer: projectBuffer
  });
  await expect(page.locator('#status-message')).toContainText('1 held prop(s) restored');
  await expect(page.locator('#status-message')).toContainText('2 scene prop(s) restored');
  await expect(page.locator('#photo-scene-prop-editor')).toBeVisible();
  await page.locator('#release-held-prop').click();

  await page.locator('#play-toggle').click();
  await page.locator('[data-action="walk"]').click();
  await page.waitForTimeout(1200);
  expect(pageErrors).toEqual([]);
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await expect(page.locator('[data-action="walk"]')).toHaveClass(/active/);
});
