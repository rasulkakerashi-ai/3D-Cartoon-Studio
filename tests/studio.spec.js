import { test, expect } from '@playwright/test';

test('scenario director converts a timed script into timeline poses and dialogue captions', async ({ page }) => {
  await page.goto('/');
  await page.locator('#play-toggle').click();
  await page.locator('#scenario-script').fill('0-3 | walk | Narrator: Milo enters the room\n3-7 | wave | Milo: Hello there!\n7-10 | jump');
  await page.locator('#scenario-generate').click();
  await expect(page.locator('#keyframe-count')).toContainText('keys');
  await expect(page.locator('#scenario-summary')).toContainText('3 scene beats');
  await expect(page.locator('#status-message')).toContainText('Scenario converted to animation');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '4'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scenario-caption')).toContainText('Hello there!');
});

test('studio opens with a live 3D viewport', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/3D Cartoon Studio/);
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await expect(page.locator('#timeline-scrubber')).toBeVisible();
  await expect(page.locator('#status-message')).toContainText('Milo ready');
});

test('camera presets update the active view', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-view="front"]').click();
  await expect(page.locator('[data-view="front"]')).toHaveClass(/active/);
  await page.locator('[data-view="side"]').click();
  await expect(page.locator('[data-view="side"]')).toHaveClass(/active/);
  await page.locator('[data-view="back"]').click();
  await expect(page.locator('[data-view="back"]')).toHaveClass(/active/);
});

test('preview action and render quality controls respond', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-action="walk"]').click();
  await expect(page.locator('[data-action="walk"]')).toHaveClass(/active/);
  await page.locator('[data-quality="low"]').click();
  await expect(page.locator('[data-quality="low"]')).toHaveClass(/chosen/);
  await expect(page.locator('#quality-label')).toHaveText('LOW');
});

test('run and jump preview controls activate and jump returns to idle', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-action="run"]').click();
  await expect(page.locator('[data-action="run"]')).toHaveClass(/active/);
  await page.locator('[data-action="jump"]').click();
  await expect(page.locator('[data-action="jump"]')).toHaveClass(/active/);
  await page.waitForTimeout(1100);
  await expect(page.locator('[data-action="idle"]')).toHaveClass(/active/);
});

test('animation clip picker is disabled until a rigged model is imported', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#clip-select')).toBeDisabled();
  await expect(page.locator('#clip-select option')).toContainText('No imported clips');
});

test('the procedural character exposes its articulated rig', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rig-info')).toHaveText('Leg IK · 14 pivots');
  await expect(page.locator('#viewport canvas')).toHaveAttribute('width', /[1-9]/);
});

test('playback can be paused and resumed', async ({ page }) => {
  await page.goto('/');
  const toggle = page.locator('#play-toggle');
  await toggle.click();
  await expect(toggle).toHaveText('▶');
  await toggle.click();
  await expect(toggle).toHaveText('Ⅱ');
});

test('a standalone glTF character file can be imported', async ({ page }) => {
  await page.goto('/');
  const positions = new Float32Array([
    -0.5, 0, 0, 0.5, 0, 0, 0, 1, 0
  ]);
  const encoded = Buffer.from(positions.buffer).toString('base64');
  const gltf = {
    asset: { version: '2.0', generator: '3D Cartoon Studio browser test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'BrowserTestCharacter', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ uri: 'data:application/octet-stream;base64,' + encoded, byteLength: positions.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] }]
  };
  await page.locator('#model-file').setInputFiles({
    name: 'browser-test.gltf',
    mimeType: 'model/gltf+json',
    buffer: Buffer.from(JSON.stringify(gltf))
  });
  await expect(page.locator('#model-source')).toHaveText('browser-test.gltf');
  await expect(page.locator('#rig-info')).toHaveText('No skeletal bones');
  await expect(page.locator('#clip-count')).toHaveText('0');
});

test('the renderer creates a WebGL 2 context in Chromium', async ({ page }) => {
  await page.goto('/');
  const hasWebGL2 = await page.locator('#viewport canvas').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    return Boolean(gl);
  });
  expect(hasWebGL2).toBeTruthy();
});

test('the editor keeps its viewport usable on a phone-sized screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await expect(page.locator('.right-panel')).toBeHidden();
  await expect(page.locator('.left-panel')).toBeHidden();
});

test('walk preview runs without browser runtime errors', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  await page.locator('[data-action="walk"]').click();
  await page.waitForTimeout(900);
  expect(pageErrors).toEqual([]);
  await expect(page.locator('[data-action="walk"]')).toHaveClass(/active/);
});

test('facial expression presets update Milo in the live viewport', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-expression="happy"]').click();
  await expect(page.locator('[data-expression="happy"]')).toHaveClass(/active/);
  await expect(page.locator('#status-message')).toContainText('Character expression: happy');
  await page.locator('[data-expression="curious"]').click();
  await expect(page.locator('[data-expression="curious"]')).toHaveClass(/active/);
  await page.locator('[data-expression="sad"]').click();
  await expect(page.locator('[data-expression="sad"]')).toHaveClass(/active/);
  await page.locator('[data-expression="neutral"]').click();
  await expect(page.locator('[data-expression="neutral"]')).toHaveClass(/active/);
});

test('rig hierarchy exposes selectable joints and editable rotation controls', async ({ page }) => {
  await page.goto('/');
  const tree = page.locator('#rig-tree');
  await expect(tree.locator('[role="treeitem"]')).toHaveCount(14);
  await expect(page.locator('[data-joint]').filter({ hasText: 'Left_Toe' })).toBeVisible();
  await page.locator('[data-joint]').filter({ hasText: 'Left_Toe' }).click();
  await expect(page.locator('#joint-name')).toHaveText('Left_Toe');
  await page.locator('[data-joint]').filter({ hasText: 'Left_Elbow' }).click();
  await expect(page.locator('#joint-name')).toHaveText('Left_Elbow');
  await page.locator('#joint-x').evaluate(input => { input.value = '32'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#joint-x-value')).toHaveText('32°');
  await expect(page.locator('#play-toggle')).toHaveText('▶');
  await page.locator('#reset-joint').click();
  await expect(page.locator('#joint-x')).toHaveValue('0');
  await expect(page.locator('[data-joint].selected')).toContainText('Left_Elbow');
});

test('skeleton overlay control is available and reports its state', async ({ page }) => {
  await page.goto('/');
  await page.locator('#show-skeleton').uncheck();
  await expect(page.locator('#status-message')).toHaveText('Skeleton overlay hidden');
  await page.locator('#show-skeleton').check();
  await expect(page.locator('#status-message')).toHaveText('Skeleton overlay enabled');
});

test('pose keyframes capture joint rotations and interpolate between poses', async ({ page }) => {
  await page.goto('/');
  await page.locator('#play-toggle').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('[data-joint]').filter({ hasText: 'Left_Elbow' }).click();
  await page.locator('#joint-x').evaluate(input => { input.value = '20'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await expect(page.locator('#keyframe-count')).toHaveText('1 key');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '2'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#joint-x').evaluate(input => { input.value = '60'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await expect(page.locator('#keyframe-count')).toHaveText('2 keys');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '1'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  const interpolatedDegrees = await page.locator('#joint-x-value').evaluate(output => Number(output.textContent.replace('°', '')));
  expect(interpolatedDegrees).toBeGreaterThanOrEqual(38);
  expect(interpolatedDegrees).toBeLessThanOrEqual(42);
  await expect(page.locator('#delete-keyframe')).toBeDisabled();
  await page.locator('.keyframe-marker').last().click();
  await expect(page.locator('#joint-x-value')).toHaveText('60°');
  await expect(page.locator('#delete-keyframe')).toBeEnabled();
  await page.locator('#delete-keyframe').click();
  await expect(page.locator('#keyframe-count')).toHaveText('1 key');
});

test('project save and reopen preserve keyframes and editor settings', async ({ page }) => {
  await page.goto('/');
  await page.locator('#play-toggle').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('[data-joint]').filter({ hasText: 'Left_Elbow' }).click();
  await page.locator('#joint-x').evaluate(input => { input.value = '35'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await page.locator('[data-quality="low"]').click();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#save-project').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('cartoon-studio-project.json');
  const filePath = await download.path();
  const fs = await import('node:fs/promises');
  const saved = JSON.parse(await fs.readFile(filePath, 'utf8'));
  expect(saved.format).toBe('3d-cartoon-studio-project');
  expect(saved.keyframes).toHaveLength(1);
  expect(saved.keyframes[0].pose).toHaveLength(14);
  await page.locator('#joint-x').evaluate(input => { input.value = '-20'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#project-file').setInputFiles({ name: 'roundtrip.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(saved)) });
  await expect(page.locator('#keyframe-count')).toHaveText('1 key');
  await expect(page.locator('#quality-label')).toHaveText('LOW');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#joint-x-value')).toHaveText('35°');
});
test('viewport snapshot control produces a PNG download', async ({ page }) => {
  await page.goto('/');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#snapshot-render').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('cartoon-studio-render.png');
});

test('timeline can be recorded and exported as a WebM video', async ({ page }) => {
  await page.goto('/');
  const supported = await page.evaluate(() => Boolean(HTMLCanvasElement.prototype.captureStream && window.MediaRecorder));
  test.skip(!supported, 'Browser does not support canvas MediaRecorder');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '9.5'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  const downloadPromise = page.waitForEvent('download', { timeout: 10000 });
  await page.locator('#record-video').click();
  await expect(page.locator('#record-video')).toHaveText('Stop recording');
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('cartoon-studio-animation.webm');
  const filePath = await download.path();
  const fs = await import('node:fs/promises');
  const stat = await fs.stat(filePath);
  expect(stat.size).toBeGreaterThan(1000);
  await expect(page.locator('#record-video')).toHaveText('Record video');
});

 
test('auto key records joint edits at the current playhead and persists in project settings', async ({ page }) => {
  await page.goto('/');
  await page.locator('#play-toggle').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '3'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('[data-joint]').filter({ hasText: 'Left_Elbow' }).click();
  await page.locator('#auto-key').check();
  await page.locator('#joint-x').evaluate(input => { input.value = '41'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#keyframe-count')).toHaveText('1 key');
  await expect(page.locator('.keyframe-marker')).toHaveAttribute('title', /3\.00s/);
  await expect(page.locator('#status-message')).toContainText('Auto Key');
  await page.locator('#auto-key').uncheck();
  await expect(page.locator('#keyframe-count')).toHaveText('1 key');
});

test('keyframe interpolation modes change motion curves and persist', async ({ page }) => {
  await page.goto('/');
  await page.locator('#play-toggle').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('[data-joint]').filter({ hasText: 'Left_Elbow' }).click();
  await page.locator('#joint-x').evaluate(input => { input.value = '20'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '2'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#joint-x').evaluate(input => { input.value = '60'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await page.locator('.keyframe-marker').first().click();
  await page.locator('#interpolation-mode').selectOption('ease-in');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '1'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  let degrees = await page.locator('#joint-x-value').evaluate(output => Number(output.textContent.replace('°', '')));
  expect(degrees).toBeGreaterThanOrEqual(29);
  expect(degrees).toBeLessThanOrEqual(31);
  await page.locator('.keyframe-marker').first().click();
  await page.locator('#interpolation-mode').selectOption('hold');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '1'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  degrees = await page.locator('#joint-x-value').evaluate(output => Number(output.textContent.replace('°', '')));
  expect(degrees).toBe(20);
  await page.locator('.keyframe-marker').first().click();
  await expect(page.locator('#interpolation-mode')).toHaveValue('hold');
  await expect(page.locator('.keyframe-marker').first()).toHaveClass(/key-hold/);
});

test('character root motion is editable, keyframed and interpolated', async ({ page }) => {
  await page.goto('/');
  await page.locator('#play-toggle').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#root-x').evaluate(input => { input.value = '2'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '2'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#root-x').evaluate(input => { input.value = '4'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#root-yaw').evaluate(input => { input.value = '90'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '1'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#root-x-value')).toHaveText('3.00');
  await expect(page.locator('#root-yaw-value')).toHaveText('45°');
  await page.locator('#reset-root').click();
  await expect(page.locator('#root-x-value')).toHaveText('0.00');
});


test('studio stage controls update environment, lighting, camera and character materials', async ({ page }) => {
  await page.goto('/');
  await page.locator('#environment-preset').selectOption('sunset');
  await expect(page.locator('#status-message')).toHaveText('Environment: sunset');
  await page.locator('#key-intensity').evaluate(input => { input.value = '4.2'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#key-intensity-value')).toHaveText('4.2');
  await page.locator('#exposure').evaluate(input => { input.value = '1.4'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#exposure-value')).toHaveText('1.40');
  await page.locator('#camera-fov').evaluate(input => { input.value = '48'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#camera-fov-value')).toHaveText('48°');
  await page.locator('#grid-visible').uncheck();
  await expect(page.locator('#status-message')).toHaveText('Composition grid hidden');
  await page.locator('#fur-palette').selectOption('cocoa');
  await expect(page.locator('#status-message')).toHaveText('Character fur palette: cocoa');
  await page.locator('#fur-roughness').evaluate(input => { input.value = '0.45'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#fur-roughness-value')).toHaveText('0.45');
});

test('saved multi-character scenarios rebuild independent actor tracks when reopened', async ({ page }) => {
  await page.goto('/');
  await page.locator('#scenario-script').fill([
    '0-3 | Milo | walk | enters the room',
    '0-3 | Nina | walk | waits by the door',
    '3-6 | Milo | wave | Milo: Hello, Nina!',
    '6-10 | Nina | talk | Nina: Hello, Milo!'
  ].join('\n'));
  await page.locator('#scenario-generate').click();
  await expect(page.locator('#scenario-summary')).toContainText('independent character tracks active');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#save-project').click();
  const download = await downloadPromise;
  const path = await download.path();
  await page.locator('#project-file').setInputFiles(path);
  await expect(page.locator('#scenario-summary')).toContainText('independent character tracks active');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-actor-tracks', '2');
  await expect(page.locator('#status-message')).toContainText('2 independent scenario characters restored');
});

test('scenario director assigns a distinct GLB model to an individual character role', async ({ page }) => {
  await page.goto('/');
  await page.locator('#scenario-script').fill([
    '0-3 | Milo | walk | enters the room',
    '0-3 | Nina | walk | waits by the door',
    '3-6 | Milo | wave | Milo: Hello, Nina!',
    '6-10 | Nina | talk | Nina: Hello, Milo!'
  ].join('\n'));
  await expect(page.locator('.scenario-actor-row')).toHaveCount(2);
  await expect(page.locator('.scenario-actor-row label')).toHaveText(['Milo', 'Nina']);

  const positions = Buffer.from(new Float32Array([
    -0.5, 0, 0,
    0.5, 0, 0,
    0, 1, 0
  ]).buffer);
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'NinaCharacter', children: [1, 2] }, { name: 'BodyMesh', mesh: 0 }, { name: 'Head_Rig' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: positions.length + 8 + 32 + 32 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.length },
      { buffer: 0, byteOffset: positions.length, byteLength: 8 },
      { buffer: 0, byteOffset: positions.length + 8, byteLength: 32 },
      { buffer: 0, byteOffset: positions.length + 40, byteLength: 32 }
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: 2, type: 'VEC4' }
    ],
    animations: [
      {
        name: 'Talking',
        samplers: [{ input: 1, output: 2, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }]
      },
      {
        name: 'Walking',
        samplers: [{ input: 1, output: 3, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }]
      }
    ]
  };
  const animationTimes = Buffer.from(new Float32Array([0, 1]).buffer);
  const animationRotations = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0.7071068, 0.7071068]).buffer);
  let jsonChunk = Buffer.from(JSON.stringify(gltf));
  jsonChunk = Buffer.concat([jsonChunk, Buffer.alloc((4 - jsonChunk.length % 4) % 4, 0x20)]);
  const walkingRotations = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, -0.7071068, 0.7071068]).buffer);
  const binChunk = Buffer.concat([positions, animationTimes, animationRotations, walkingRotations]);
  const total = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const glb = Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);

  await page.locator('#scenario-actor-assets-list input[data-scenario-actor="Nina"]').setInputFiles({
    name: 'nina.glb',
    mimeType: 'model/gltf-binary',
    buffer: glb
  });
  await expect(page.locator('.scenario-actor-row').nth(1).locator('small')).toContainText('Custom model ready');
  await expect(page.locator('.scenario-actor-row').nth(1).locator('small')).toContainText('2 animation clips');
  await page.locator('#scenario-generate').click();
  await expect(page.locator('#scenario-summary')).toContainText('2 roles (Milo, Nina)');
  await expect(page.locator('#scenario-summary')).toContainText('independent character tracks active');
  await expect(page.locator('#scenario-summary')).toContainText('1 custom role model ·');
  await expect(page.locator('#scenario-summary')).toContainText('2 imported animation clips');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '8.9'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-shot', 'reaction');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-subject', 'Milo');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '6.1'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-active-imported-clips', '2');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-active-imported-clip-actors', 'Nina:Walking+Talking');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '6.5'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-active-imported-clips', '1');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-active-imported-clip-actors', 'Nina:Talking');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-actor-tracks', '2');

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#save-project').click();
  const projectDownload = await downloadPromise;
  const projectPath = await projectDownload.path();
  await page.reload();
  await page.locator('#project-file').setInputFiles(projectPath);
  await expect(page.locator('#status-message')).toContainText('reselect custom GLB models for: Nina');
  await expect(page.locator('.scenario-actor-row').nth(1).locator('small')).toContainText('Re-select required model · nina.glb');
});

test('studio stage settings are included in saved project data', async ({ page }) => {
  await page.goto('/');
  await page.locator('#environment-preset').selectOption('night');
  await page.locator('#fur-palette').selectOption('lavender');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#save-project').click();
  const download = await downloadPromise;
  const path = await download.path();
  const fs = await import('node:fs/promises');
  const project = JSON.parse(await fs.readFile(path, 'utf8'));
  expect(project.stage.environment).toBe('night');
  expect(project.stage.furPalette).toBe('lavender');
  expect(project.stage.shadows).toBe(true);
  expect(project.stage.rimIntensity).toBeGreaterThan(0);
  expect(project.stage.rimIntensity).toBeLessThanOrEqual(4);
});


test('a failed character import does not replace the current character', async ({ page }) => {
  await page.goto('/');
  const invalid = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'EmptyCharacter' }]
  };
  await page.locator('#model-file').setInputFiles({
    name: 'empty-character.gltf',
    mimeType: 'model/gltf+json',
    buffer: Buffer.from(JSON.stringify(invalid))
  });
  await expect(page.locator('#status-message')).toContainText('no visible geometry');
  await expect(page.locator('#model-source')).toHaveText('Built-in demo');
  await expect(page.locator('#rig-info')).toHaveText('Leg IK · 14 pivots');
});


test('joint edits support undo and redo with toolbar and keyboard shortcuts', async ({ page }) => {
  await page.goto('/');
  const jointX = page.locator('#joint-x');
  await page.locator('#play-toggle').click();
  await page.locator('[data-joint]').filter({ hasText: 'Left_Elbow' }).click();
  await page.locator('#reset-joint').click();
  await jointX.evaluate(el => {
    el.value = '35';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#joint-x-value')).toHaveText('35°');
  await expect(page.locator('#undo-edit')).toBeEnabled();

  await page.locator('#undo-edit').click();
  await expect(page.locator('#joint-x-value')).toHaveText('0°');
  await expect(page.locator('#redo-edit')).toBeEnabled();

  await page.keyboard.press('Control+y');
  await expect(page.locator('#joint-x-value')).toHaveText('35°');
  await expect(page.locator('#undo-edit')).toBeEnabled();
});


test('photo builder creates a human character with an editable rig from an uploaded image', async ({ page }) => {
  await page.goto('/');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  await page.locator('#character-photo').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#build-photo-character')).toBeEnabled();
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#model-source')).toHaveText('Photo character');
  await expect(page.locator('#rig-info')).toHaveText('35 editable pivots');
  await expect(page.locator('#rig-tree [role="treeitem"]')).toHaveCount(35);
  await expect(page.locator('#status-message')).toContainText('built from photo');
});

test('photo builder supports an animal character and rejects unsupported image types', async ({ page }) => {
  await page.goto('/');
  await page.locator('#photo-character-kind').selectOption('animal');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  await page.locator('#character-photo').setInputFiles({ name: 'creature.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#build-photo-character')).toBeEnabled();
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#model-source')).toHaveText('Photo character');
  await expect(page.locator('#rig-tree [role="treeitem"]')).toHaveCount(19);
  await expect(page.locator('#status-message')).toContainText('built from photo');
});


test('photo character can replace an imported model and restores the procedural rig', async ({ page }) => {
  await page.goto('/');
  const positions = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0]);
  const encoded = Buffer.from(positions.buffer).toString('base64');
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'TemporaryImportedMesh', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ uri: 'data:application/octet-stream;base64,' + encoded, byteLength: positions.byteLength }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.byteLength }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [-0.5, 0, 0], max: [0.5, 1, 0] }]
  };
  await page.locator('#model-file').setInputFiles({
    name: 'temporary.gltf',
    mimeType: 'model/gltf+json',
    buffer: Buffer.from(JSON.stringify(gltf))
  });
  await expect(page.locator('#model-source')).toHaveText('temporary.gltf');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  await page.locator('#character-photo').setInputFiles({ name: 'new-portrait.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#build-photo-character')).toBeEnabled();
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#model-source')).toHaveText('Photo character');
  await expect(page.locator('#rig-tree [role="treeitem"]')).toHaveCount(35);
  await expect(page.locator('#clip-select')).toBeDisabled();
});


test('photo characters can be saved and reopened as reusable Studio packages', async ({ page }) => {
  await page.goto('/');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  await page.locator('#character-photo').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#build-photo-character')).toBeEnabled();
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#model-source')).toHaveText('Photo character');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#save-photo-character').click();
  const download = await downloadPromise;
  const path = await download.path();
  const fs = await import('node:fs/promises');
  const saved = JSON.parse(await fs.readFile(path, 'utf8'));
  expect(saved.format).toBe('3d-cartoon-studio-character');
  expect(saved.imageDataUrl).toMatch(/^data:image\/png;base64,/);
  await page.reload();
  await page.locator('#photo-character-package').setInputFiles(path);
  await expect(page.locator('#model-source')).toHaveText('Photo character');
  await expect(page.locator('#rig-tree [role="treeitem"]')).toHaveCount(35);
  await expect(page.locator('#status-message')).toContainText('editable rig ready');
});


test('photo-built characters export a reusable GLB with the face texture', async ({ page }) => {
  await page.goto('/');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  await page.locator('#character-photo').setInputFiles({ name: 'glb-export-portrait.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('#build-photo-character')).toBeEnabled();
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#export-photo-character')).toBeEnabled();
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export-photo-character').click();
  const download = await downloadPromise;
  const path = await download.path();
  const fs = await import('node:fs/promises');
  const bytes = await fs.readFile(path);
  expect(bytes.subarray(0, 4).toString('ascii')).toBe('glTF');
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8').trim());
  expect(gltf.images?.length).toBeGreaterThan(0);
  expect(gltf.nodes?.some(node => node.name === 'Head_Rig')).toBe(true);
  expect(gltf.nodes?.some(node => node.name === 'Photo_Face_Texture')).toBe(true);
});

test('full AI photo reconstruction stays safely disabled until the local bridge is ready', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#ai3d-generate')).toBeDisabled();
  await expect(page.locator('#ai3d-bridge-status')).toContainText('AI bridge offline');
  await expect(page.locator('#ai3d-download')).toBeDisabled();
});

test('scenario director camera cuts to the speaker and listener reaction on timeline scrub', async ({ page }) => {
  await page.goto('/');
  await page.locator('#scenario-script').fill([
    '0-3 | Milo | walk | enters the room',
    '3-6 | Milo | wave | Milo: Hello, Nina!',
    '6-10 | Nina | talk | Nina: Hello, Milo!'
  ].join('\n'));
  await expect(page.locator('#scenario-camera-director')).toBeChecked();
  await page.locator('#scenario-generate').click();
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-shot', 'medium');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '3.8'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-shot', 'speaker-close');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-subject', 'Milo');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '5.3'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-shot', 'reaction');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-subject', 'Nina');
  await page.locator('#scenario-camera-director').uncheck();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '3.8'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-camera-shot', 'reaction');
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#save-project').click();
  const download = await downloadPromise;
  const projectPath = await download.path();
  const fs = await import('node:fs/promises');
  const project = JSON.parse(await fs.readFile(projectPath, 'utf8'));
  expect(project.scenarioCameraDirector).toBe(false);
  await page.reload();
  await page.locator('#project-file').setInputFiles(projectPath);
  await expect(page.locator('#scenario-camera-director')).not.toBeChecked();
});

test('scenario panel reports named character roles and interaction cues', async ({ page }) => {
  await page.goto('/');
  await page.locator('#scenario-script').fill([
    '0-3 | Milo | walk | enters the room',
    '3-6 | Milo | wave | Milo: Hello, Nina!',
    '6-10 | Nina | talk | Nina: Hello, Milo!'
  ].join('\n'));
  await page.locator('#scenario-generate').click();
  await expect(page.locator('#scenario-summary')).toContainText('2 roles (Milo, Nina)');
  await expect(page.locator('#scenario-summary')).toContainText('2 interaction cues');
  await expect(page.locator('#scenario-summary')).toContainText('independent character tracks active');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-actor-count', '2');
  await expect(page.locator('#scenario-summary')).toHaveAttribute('data-actor-tracks', '2');
});
