import { test, expect } from '@playwright/test';

test('facial expressions remain composable with blink animation on photo-built characters', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto('/');
  const portrait = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  for (const expression of ['happy', 'curious', 'sad', 'neutral']) {
    await page.locator(`[data-expression="${expression}"]`).click();
    await expect(page.locator(`[data-expression="${expression}"]`)).toHaveClass(/active/);
  }
  await page.locator('#character-photo').setInputFiles({ name: 'expression-portrait.png', mimeType: 'image/png', buffer: portrait });
  await page.locator('#photo-character-kind').selectOption('human');
  await expect(page.locator('#build-photo-character')).toBeEnabled();
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#model-source')).toHaveText('Photo character');
  for (const expression of ['happy', 'curious', 'sad', 'neutral']) {
    await page.locator(`[data-expression="${expression}"]`).click();
    await expect(page.locator(`[data-expression="${expression}"]`)).toHaveClass(/active/);
  }
  await page.locator('#play-toggle').click();
  await page.waitForTimeout(1800);
  expect(pageErrors).toEqual([]);
  await expect(page.locator('#viewport canvas')).toBeVisible();
});
