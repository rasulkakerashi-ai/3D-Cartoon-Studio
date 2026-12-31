import test from 'node:test';
import assert from 'node:assert/strict';
import { solveWalkBodyPose } from '../src/animation/walkBody.js';

test('walking body carriage, bounce, sway and compression remain subtle and bounded', () => {
  for (let frame = 0; frame < 240; frame += 1) {
    const pose = solveWalkBodyPose(frame / 240 * Math.PI * 2, true);
    for (const value of Object.values(pose)) assert.ok(Number.isFinite(value));
    assert.ok(pose.bob >= 0 && pose.bob <= 0.024);
    assert.ok(Math.abs(pose.yaw) <= 0.018);
    assert.ok(Math.abs(pose.roll) <= 0.014);
    assert.ok(pose.pitch >= 0.023 && pose.pitch <= 0.041);
    assert.ok(pose.compression >= -0.006 && pose.compression <= 0);
  }
});

test('body motion repeats twice per full stride and wraps continuously', () => {
  const start = solveWalkBodyPose(0, true);
  const half = solveWalkBodyPose(Math.PI, true);
  const end = solveWalkBodyPose(Math.PI * 2, true);
  assert.ok(Math.abs(start.bob - half.bob) < 1e-10);
  assert.ok(Math.abs(start.bob - end.bob) < 1e-10);
  assert.ok(Math.abs(start.roll - half.roll) < 1e-10);
  assert.ok(Math.abs(start.yaw - end.yaw) < 1e-10);
  assert.ok(Math.abs(start.pitch - end.pitch) < 1e-10);
});

test('idle body stays neutral without accumulated offsets', () => {
  assert.deepEqual(solveWalkBodyPose(2.4, false), { bob: 0, yaw: 0, roll: 0, pitch: 0, compression: 0 });
});
