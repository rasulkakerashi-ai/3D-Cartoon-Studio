import test from 'node:test';
import assert from 'node:assert/strict';
import { solveFullBodyWalkPose } from '../src/animation/fullBodyGait.js';

test('full-body secondary articulation stays finite and anatomically bounded', () => {
  for (let frame = 0; frame < 720; frame += 1) {
    const phase = frame / 720 * Math.PI * 2;
    for (const side of [-1, 1]) {
      const pose = solveFullBodyWalkPose(phase, true, side);
      for (const value of Object.values(pose)) assert.ok(Number.isFinite(value));
      assert.ok(Math.abs(pose.hipAbduction) <= 0.018);
      assert.ok(Math.abs(pose.hipTwist) <= 0.012);
      assert.ok(Math.abs(pose.kneeTwist) <= 0.018);
      assert.ok(Math.abs(pose.ankleRoll) <= 0.014);
      assert.ok(Math.abs(pose.wristFollow) <= 0.125);
      assert.ok(Math.abs(pose.elbowOut) <= 0.024);
      assert.ok(Math.abs(pose.tailSway) <= 0.11);
    }
  }
});

test('left and right limb offsets mirror while head and tail remain centered', () => {
  for (let frame = 0; frame < 120; frame += 1) {
    const phase = frame / 120 * Math.PI * 2;
    const left = solveFullBodyWalkPose(phase, true, -1);
    const right = solveFullBodyWalkPose(phase, true, 1);
    for (const key of ['hipAbduction', 'ankleRoll', 'toeSplay', 'elbowOut']) {
      assert.ok(Math.abs(left[key] + right[key]) < 1e-12, key);
    }
    for (const key of ['hipTwist', 'headCounterYaw', 'headCounterRoll', 'tailSway', 'tailLift']) {
      assert.ok(Math.abs(left[key] - right[key]) < 1e-12, key);
    }
  }
});

test('idle and stopped state return exact neutral offsets', () => {
  const neutral = solveFullBodyWalkPose(2.4, false, -1);
  assert.deepEqual(neutral, {
    hipAbduction: 0, hipTwist: 0, kneeTwist: 0, ankleRoll: 0,
    toeSplay: 0, wristFollow: 0, elbowOut: 0, headCounterYaw: 0,
    headCounterRoll: 0, tailSway: 0, tailLift: 0
  });
});
