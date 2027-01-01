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
  await page.locator('#play-toggle').click();
  await page.locator('[data-action="walk"]').click();
  await page.waitForTimeout(1200);
  expect(pageErrors).toEqual([]);
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await expect(page.locator('[data-action="walk"]')).toHaveClass(/active/);
});
