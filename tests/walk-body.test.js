import test from 'node:test';
import assert from 'node:assert/strict';
import { solveWalkBodyPose } from '../src/animation/walkBody.js';

test('walking body carriage and support transfer remain bounded', () => {
  for (let frame = 0; frame < 480; frame += 1) {
    const pose = solveWalkBodyPose(frame / 480 * Math.PI * 2, true);
    for (const value of Object.values(pose)) assert.ok(Number.isFinite(value));
    assert.ok(pose.bob >= 0 && pose.bob <= 0.024);
    assert.ok(Math.abs(pose.yaw) <= 0.018);
    assert.ok(Math.abs(pose.roll) <= 0.014);
    assert.ok(pose.pitch >= 0.023 && pose.pitch <= 0.041);
    assert.ok(pose.compression >= -0.006 && pose.compression <= 0);
    assert.ok(Math.abs(pose.lateralShift) <= 0.025);
    assert.ok(Math.abs(pose.counterLean) <= 0.018);
    assert.ok(Math.abs(pose.support) <= 1);
  }
});

test('pelvis shifts toward the alternating planted foot with continuous phase wrap', () => {
  const leftSupport = solveWalkBodyPose(0, true);
  const rightSupport = solveWalkBodyPose(Math.PI, true);
  const wrap = solveWalkBodyPose(Math.PI * 2, true);
  assert.ok(leftSupport.lateralShift < 0);
  assert.ok(rightSupport.lateralShift > 0);
  assert.ok(Math.abs(leftSupport.lateralShift + rightSupport.lateralShift) < 1e-10);
  assert.ok(Math.abs(leftSupport.lateralShift - wrap.lateralShift) < 1e-10);
  assert.ok(Math.abs(leftSupport.counterLean - wrap.counterLean) < 1e-10);
});

test('idle body stays neutral without accumulated offsets', () => {
  assert.deepEqual(solveWalkBodyPose(2.4, false), {
    bob: 0, yaw: 0, roll: 0, pitch: 0, compression: 0,
    lateralShift: 0, counterLean: 0, support: 0
  });
});
