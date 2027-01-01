import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

test('renders a one-minute six-scene Milo adventure from scenario director', async ({ page }) => {
  test.setTimeout(600000);
  // A smaller capture viewport keeps the browser render lightweight while the final MP4 is upscaled to 720p.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?capture=1');
  await expect(page.locator('#viewport canvas')).toBeVisible();

  const scenes = [
    {
      title: 'A beautiful morning',
      script: [
        '0-3 | Milo | walk | enters a sunny forest clearing',
        '3-6 | Milo | look | notices the flowers and trees',
        '6-10 | Milo | talk | Milo: What a beautiful morning!'
      ]
    },
    {
      title: 'A strange sound',
      script: [
        '0-2 | Milo | turn | hears a sound behind the trees',
        '2-5 | Milo | walk | carefully approaches the sound',
        '5-8 | Milo | look | searches between the trees',
        '8-10 | Milo | talk | Milo: Hello? Is somebody there?'
      ]
    },
    {
      title: 'The little discovery',
      script: [
        '0-3 | Milo | look | discovers a tiny trail on the ground',
        '3-6 | Milo | sit | kneels down to inspect it',
        '6-10 | Milo | talk | Milo: Someone may need my help!'
      ]
    },
    {
      title: 'Hurry to help',
      script: [
        '0-4 | Milo | run | runs along the forest path',
        '4-7 | Milo | jump | jumps over a fallen branch',
        '7-10 | Milo | talk | Milo: I am coming! Hold on!'
      ]
    },
    {
      title: 'A happy moment',
      script: [
        '0-3 | Milo | walk | reaches a quiet sunny spot',
        '3-6 | Milo | wave | Milo: There you are, little friend!',
        '6-10 | Milo | dance | celebrates with a joyful dance'
      ]
    },
    {
      title: 'The adventure continues',
      script: [
        '0-3 | Milo | look | looks toward the bright forest path',
        '3-6 | Milo | jump | jumps with excitement',
        '6-10 | Milo | wave | Milo: Every day can be an adventure!'
      ]
    }
  ];

  const outputDir = path.resolve('artifacts');
  fs.mkdirSync(outputDir, { recursive: true });
  let frameIndex = 0;

  for (const scene of scenes) {
    await page.goto('/?capture=1');
    await expect(page.locator('#viewport canvas')).toBeVisible();
    // Scenario generation can refresh timeline controls; resolve the live input
    // only after the generated animation has settled.
    const cameraDirector = page.locator('#scenario-camera-director');
    if (await cameraDirector.isChecked()) await cameraDirector.uncheck();
    await page.locator('#environment-preset').selectOption('forest');
    await page.locator('#grid-visible').uncheck();
    await page.locator('#scenario-script').fill(scene.script.join(String.fromCharCode(10)));
    await page.locator('#scenario-generate').click();
    await expect(page.locator('#scenario-summary')).toContainText(`${scene.script.length} scene beats`);
    // Descriptive nouns must not be mistaken for extra character names.
    await expect(page.locator('#scenario-summary')).toHaveAttribute('data-actor-count', '1');
    await expect(page.locator('#scenario-summary')).toHaveAttribute('data-visible-actor-roots', '1');
    await expect(page.locator('#status-message')).toContainText('Scenario converted to animation');
    const timelineScrubber = page.locator('#timeline-scrubber');
    await expect(timelineScrubber).toBeVisible();
    // Re-generating must replace the previous scene rather than accumulate
    // a second visible Milo or leave an old scenario clone in the stage.
    if (scene.title === 'A beautiful morning') {
      for (let regeneration = 0; regeneration < 3; regeneration += 1) {
        await page.locator('#scenario-generate').click();
        await expect(page.locator('#scenario-summary')).toHaveAttribute('data-visible-actor-roots', '1');
        await expect(page.locator('#scenario-summary')).toHaveAttribute('data-actor-count', '1');
      }
    }
    // Capture at 8 fps to keep software-WebGL CI runs within the job budget.
    // FFmpeg converts the finished 60-second preview to 12 fps for playback.
    for (let localFrame = 0; localFrame < 80; localFrame += 1) {
      const time = localFrame / 8;
      const timelineState = await page.evaluate((value) => {
        const input = document.querySelector('#timeline-scrubber');
        if (!input) {
          return {
            error: 'Timeline scrubber disappeared during frame capture',
            url: location.href,
            title: document.title,
            bodyText: document.body.innerText.slice(0, 1200)
          };
        }
        input.value = String(value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return { value: input.value, max: input.max };
      }, time);
      expect(timelineState.error, JSON.stringify(timelineState)).toBeUndefined();
      const dataUrl = await page.locator('#viewport canvas').evaluate((canvas) => canvas.toDataURL('image/jpeg', 0.68));
      const encoded = dataUrl.slice(dataUrl.indexOf(',') + 1);
      fs.writeFileSync(path.join(outputDir, `one-minute-frame-${String(frameIndex).padStart(4, '0')}.jpg`), Buffer.from(encoded, 'base64'));
      frameIndex += 1;
    }
  }

  expect(frameIndex).toBe(480);
  const frames = path.join(outputDir, 'one-minute-frame-%04d.jpg');
  const video = path.join(outputDir, 'milo-one-minute-adventure.mp4');
  execFileSync('ffmpeg', [
    '-y', '-framerate', '8', '-i', frames,
    '-vf', 'scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720', '-r', '12',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    video
  ]);
  const stats = fs.statSync(video);
  expect(stats.size).toBeGreaterThan(100000);
  const probe = execFileSync('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_name,width,height,r_frame_rate,nb_frames',
    '-select_streams', 'v:0',
    '-of', 'json', video
  ], { encoding: 'utf8' });
  const metadata = JSON.parse(probe);
  const stream = metadata.streams?.[0];
  const duration = Number(metadata.format?.duration);
  expect(duration).toBeGreaterThanOrEqual(59.5);
  expect(duration).toBeLessThanOrEqual(60.5);
  expect(stream?.codec_name).toBe('h264');
  expect(stream?.width).toBe(1280);
  expect(stream?.height).toBe(720);
  expect(stream?.r_frame_rate).toBe('12/1');
  expect(Number(stream?.nb_frames)).toBeGreaterThanOrEqual(718);
});
