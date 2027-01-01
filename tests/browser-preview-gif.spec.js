import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

test('records a real browser preview GIF of a human photo-generated character and its rig', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto('/');
  await expect(page.locator('#viewport canvas')).toBeVisible();
  // The demo's independent torso pivot must be editable before switching to a photo-built rig.
  await expect(page.locator('[data-joint]').filter({ hasText: 'Torso_Rig' })).toBeVisible();
  await page.locator('[data-joint]').filter({ hasText: 'Torso_Rig' }).click();
  await expect(page.locator('#joint-name')).toHaveText('Torso_Rig');
  const outputDir = path.resolve('artifacts');
  fs.mkdirSync(outputDir, { recursive: true });
  await expect(page.locator('[data-joint]').filter({ hasText: 'Left_Toe' })).toBeVisible();
  await page.locator('[data-action="walk"]').click();
  for (let frame = 0; frame < 20; frame += 1) {
    await page.waitForTimeout(100);
    fs.writeFileSync(path.join(outputDir, `milo-frame-${String(frame).padStart(2, '0')}.png`), await page.screenshot({ type: 'png' }));
  }
  const miloFrames = path.join(outputDir, 'milo-frame-%02d.png');
  const miloPalette = path.join(outputDir, 'milo-palette.png');
  const miloGif = path.join(outputDir, 'studio-preview.gif');
  execFileSync('ffmpeg', ['-y', '-framerate', '10', '-i', miloFrames, '-vf', 'palettegen=stats_mode=diff', miloPalette]);
  execFileSync('ffmpeg', ['-y', '-framerate', '10', '-i', miloFrames, '-i', miloPalette, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3', '-loop', '0', miloGif]);
  expect(fs.statSync(miloGif).size).toBeGreaterThan(10000);
  const portrait = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAY0lEQVR4nO3PQQ3AIADAQEAmShCGwIngcVnSU9DOe/b4s6UDXjWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgfcQJAgbIqobmAAAAAElFTkSuQmCC', 'base64');
  await page.locator('#character-photo').setInputFiles({ name: 'preview-portrait.png', mimeType: 'image/png', buffer: portrait });
  await page.locator('#photo-character-kind').selectOption('human');
  await page.locator('#photo-character-style').selectOption('toon');
  await expect(page.locator('#photo-face-preview')).toBeVisible();
  await page.locator('#photo-face-x').evaluate(input => { input.value = '62'; input.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#photo-face-preview')).toHaveAttribute('data-crop-x', '62');
  await page.locator('#build-photo-character').click();
  await expect(page.locator('#model-source')).toHaveText('Photo character');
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
  const gif = path.join(outputDir, 'photo-character-preview.gif');
  execFileSync('ffmpeg', ['-y', '-framerate', '10', '-i', frames, '-vf', 'palettegen=stats_mode=diff', palette]);
  execFileSync('ffmpeg', ['-y', '-framerate', '10', '-i', frames, '-i', palette, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3', '-loop', '0', gif]);
  expect(fs.statSync(gif).size).toBeGreaterThan(10000);
});


test('records a real browser GIF preview of a generated scenario animation', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto('/');
  await expect(page.locator('#viewport canvas')).toBeVisible();
  await page.locator('#play-toggle').click();
  await page.locator('#scenario-script').fill(['0-3 | Milo | walk | enters the forest','3-7 | Milo | wave | Milo: Hello, Turtle!','7-10 | Milo | jump | Milo: Let us race!'].join(String.fromCharCode(10)));
  await page.locator('#scenario-generate').click();
  await expect(page.locator('#scenario-summary')).toContainText('3 scene beats');
  await expect(page.locator('#status-message')).toContainText('Scenario converted to animation');
  const outputDir = path.resolve('artifacts');
  fs.mkdirSync(outputDir, { recursive: true });
  for (let frame = 0; frame < 24; frame += 1) {
    const time = (frame / 23) * 10;
    await page.locator('#timeline-scrubber').evaluate((input, value) => {
      input.value = String(value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, time);
    await page.waitForTimeout(70);
    fs.writeFileSync(path.join(outputDir, `scenario-frame-${String(frame).padStart(2, '0')}.png`), await page.screenshot({ type: 'png' }));
  }
  const frames = path.join(outputDir, 'scenario-frame-%02d.png');
  const palette = path.join(outputDir, 'scenario-palette.png');
  const gif = path.join(outputDir, 'scenario-animation-preview.gif');
  execFileSync('ffmpeg', ['-y', '-framerate', '8', '-i', frames, '-vf', 'palettegen=stats_mode=diff', palette]);
  execFileSync('ffmpeg', ['-y', '-framerate', '8', '-i', frames, '-i', palette, '-lavfi', 'paletteuse=dither=bayer:bayer_scale=3', '-loop', '0', gif]);
  expect(fs.statSync(gif).size).toBeGreaterThan(10000);
});
