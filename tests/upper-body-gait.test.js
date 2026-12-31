import test from 'node:test';
import assert from 'node:assert/strict';
import { solveUpperBodyPose, solveRunUpperBodyPose, solveJumpUpperBodyPose } from '../src/animation/upperBodyGait.js';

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


test('run arm drive counter-swings with flexed elbows and bounded wrist lag', () => {
  for (let frame = 0; frame < 240; frame += 1) {
    const phase = frame / 240 * Math.PI * 2;
    const left = solveRunUpperBodyPose(phase, -1);
    const right = solveRunUpperBodyPose(phase, 1);
    assert.ok(Math.abs(left.shoulderX + right.shoulderX) < 1e-10);
    for (const pose of [left, right]) {
      assert.ok(Math.abs(pose.shoulderX) <= 0.465);
      assert.ok(pose.elbowX >= 0.24 && pose.elbowX <= 0.495);
      assert.ok(Math.abs(pose.wristX) <= 0.093);
      assert.ok(Math.abs(pose.shoulderZ) <= 0.11);
    }
  }
});

test('jump arms fold in flight and absorb landing with bounded follow-through', () => {
  for (let frame = 0; frame <= 96; frame += 1) {
    const t = frame / 96;
    const flight = Math.sin(Math.PI * t);
    const impact = Math.exp(-Math.pow((t - 0.86) / 0.075, 2));
    const jumpPose = { rootY: 0.62 * flight, armRaise: -0.52 * flight, landingCompression: 0.10 * impact };
    const left = solveJumpUpperBodyPose(jumpPose, t * Math.PI * 8, -1);
    const right = solveJumpUpperBodyPose(jumpPose, t * Math.PI * 8, 1);
    assert.ok(Math.abs(left.shoulderZ + right.shoulderZ) < 1e-12);
    for (const pose of [left, right]) {
      for (const value of Object.values(pose)) assert.ok(Number.isFinite(value));
      assert.ok(Math.abs(pose.shoulderX) <= 0.60);
      assert.ok(pose.elbowX >= 0.16 && pose.elbowX <= 0.70);
      assert.ok(Math.abs(pose.wristX) <= 0.09);
      assert.ok(Math.abs(pose.wristZ) <= 0.04);
    }
  }
});
