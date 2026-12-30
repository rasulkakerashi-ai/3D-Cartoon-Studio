import { test, expect } from '@playwright/test';

test('studio opens with a live 3D viewport', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/3D Cartoon Studio/);
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await expect(page.locator('#status-message')).toContainText('Milo ready');
});

test('camera presets update the active view', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Front' }).click();
  await expect(page.locator('[data-view="front"]')).toHaveClass(/active/);
  await page.getByRole('button', { name: 'Side' }).click();
  await expect(page.locator('[data-view="side"]')).toHaveClass(/active/);
  await page.getByRole('button', { name: 'Back' }).click();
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

test('animation clip picker is disabled until a rigged model is imported', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#clip-select')).toBeDisabled();
  await expect(page.locator('#clip-select option')).toContainText('No imported clips');
});

test('the procedural character exposes its articulated rig', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#rig-info')).toHaveText('Articulated · 11 pivots');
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
  const gltf = {
    asset: { version: '2.0', generator: '3D Cartoon Studio browser test' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'BrowserTestCharacter' }]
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
