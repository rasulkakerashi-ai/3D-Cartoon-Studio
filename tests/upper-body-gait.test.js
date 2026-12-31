import test from 'node:test';
import assert from 'node:assert/strict';
import { solveUpperBodyPose } from '../src/animation/upperBodyGait.js';

test('opposite arms counter-swing with secondary follow-through inside joint limits', () => {
  for (let frame = 0; frame < 120; frame += 1) {
    const phase = frame / 120 * Math.PI * 2;
    const left = solveUpperBodyPose(phase, 0, true, -1);
    const right = solveUpperBodyPose(phase, Math.PI, true, 1);
    assert.ok(Math.abs(left.shoulderX + right.shoulderX) < 1e-10);
    assert.ok(Math.abs(left.shoulderTwist + right.shoulderTwist) < 1e-10);
    for (const pose of [left, right]) {
      assert.ok(Math.abs(pose.shoulderX) <= 0.386);
      assert.ok(pose.elbowX >= 0.045 && pose.elbowX <= 0.335);
      assert.ok(Math.abs(pose.shoulderZ) <= 0.127);
      assert.ok(Math.abs(pose.shoulderTwist) <= 0.035);
      assert.ok(Math.abs(pose.torsoRoll) <= 0.022);
    }
  }
});
test('idle upper body returns to neutral without accumulated rotation', () => {
  const pose = solveUpperBodyPose(2.4, 0, false, -1);
  assert.equal(pose.shoulderX, 0);
  assert.equal(pose.shoulderZ, 0.08);
  assert.equal(pose.shoulderTwist, 0);
  assert.equal(pose.elbowX, 0.04);
  assert.equal(pose.torsoRoll, 0);
});
