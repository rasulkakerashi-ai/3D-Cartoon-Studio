import { test, expect } from '@playwright/test';
import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';

test('records a real browser preview GIF of Milo and the new controls', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto('/');
  await expect(page.locator('#viewport canvas')).toBeVisible();

  const frames = [];
  for (let frame = 0; frame < 20; frame += 1) {
    if (frame === 0) await page.locator('[data-action="walk"]').click();
    if (frame === 7) await page.locator('[data-expression="happy"]').click();
    if (frame === 13) await page.locator('[data-expression="curious"]').click();
    if (frame === 17) await page.locator('[data-expression="sad"]').click();
    await page.waitForTimeout(100);
    const shot = await page.screenshot({ type: 'png' });
    frames.push(PNG.sync.read(shot));
  }

  const { width, height } = frames[0];
  const palette = quantize(frames[0].data, 256);
  const gif = GIFEncoder();
  for (const frame of frames) {
    const indexed = applyPalette(frame.data, palette);
    gif.writeFrame(indexed, width, height, { palette, delay: 100, repeat: 0 });
  }
  gif.finish();
  fs.mkdirSync(path.resolve('artifacts'), { recursive: true });
  fs.writeFileSync(path.resolve('artifacts/studio-preview.gif'), gif.bytes());
  expect(fs.statSync(path.resolve('artifacts/studio-preview.gif')).size).toBeGreaterThan(10000);
});
