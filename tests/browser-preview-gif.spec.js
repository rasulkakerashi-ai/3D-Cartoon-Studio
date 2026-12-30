import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

test('records a real browser preview GIF of Milo and the new controls', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto('/');
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await page.locator('#play-toggle').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('[data-joint]').filter({ hasText: 'Left_Elbow' }).click();
  await page.locator('#joint-z').evaluate(input => { input.value = '28'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#root-x').evaluate(input => { input.value = '-0.5'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await page.locator('.keyframe-marker').first().click();
  await page.locator('#interpolation-mode').selectOption('smooth');
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '1.8'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#joint-z').evaluate(input => { input.value = '-28'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#root-x').evaluate(input => { input.value = '0.5'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#root-yaw').evaluate(input => { input.value = '24'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#add-keyframe').click();
  await page.locator('#timeline-scrubber').evaluate(input => { input.value = '0'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#play-toggle').click();

  const outputDir = path.resolve('artifacts');
  fs.mkdirSync(outputDir, { recursive: true });
  for (let frame = 0; frame < 20; frame += 1) {
    if (frame === 0) await page.locator('[data-action="walk"]').click();
    if (frame === 7) await page.locator('[data-expression="happy"]').click();
    if (frame === 13) await page.locator('[data-expression="curious"]').click();
    if (frame === 17) await page.locator('[data-expression="sad"]').click();
    await page.waitForTimeout(100);
    const shot = await page.screenshot({ type: 'png' });
    fs.writeFileSync(path.join(outputDir, `frame-${String(frame).padStart(2, '0')}.png`), shot);
  }

  const frames = path.join(outputDir, 'frame-%02d.png');
  const palette = path.join(outputDir, 'palette.png');
  const gif = path.join(outputDir, 'studio-preview.gif');
  execFileSync('ffmpeg', ['-y', '-framerate', '10', '-i', frames, '-vf', 'palettegen=stats_mode=diff', palette]);
  execFileSync('ffmpeg', ['-y', '-framerate', '10', '-i', frames, '-i', palette, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3', '-loop', '0', gif]);
  expect(fs.statSync(gif).size).toBeGreaterThan(10000);
});
