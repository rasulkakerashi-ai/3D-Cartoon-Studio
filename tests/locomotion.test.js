import test from 'node:test';
import assert from 'node:assert/strict';
import { JUMP_DURATION, RUN_PHASE_RATE, solveJumpPose, solveRunDynamics } from '../src/animation/locomotion.js';

test('jump follows a bounded take-off, flight and landing envelope', () => {
  let highest = 0;
  let maxFold = 0;
  for (let frame = 0; frame <= 240; frame += 1) {
    const pose = solveJumpPose(frame / 240);
    for (const value of Object.values(pose)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
    assert.ok(pose.rootY >= 0 && pose.rootY <= 0.621);
    highest = Math.max(highest, pose.rootY);
    maxFold = Math.max(maxFold, pose.kneeFold);
    assert.ok(Math.abs(pose.bodyPitch) <= 0.101);
  }
  assert.ok(highest > 0.60);
  assert.ok(maxFold > 0.75);
  assert.equal(solveJumpPose(1).rootY, 0);
  assert.equal(solveJumpPose(1).finished, true);
  assert.equal(solveJumpPose(0).finished, false);
});

test('jump clamps invalid and out-of-range progress safely', () => {
  assert.equal(solveJumpPose(-2).rootY, 0);
  assert.equal(solveJumpPose(2).finished, true);
  assert.equal(solveJumpPose(NaN).rootY, 0);
  assert.equal(JUMP_DURATION, 0.96);
});

test('run dynamics stay finite, bounded and phase-continuous', () => {
  assert.ok(RUN_PHASE_RATE > 7.2);
  for (let frame = 0; frame <= 720; frame += 1) {
    const phase = frame / 720 * Math.PI * 2;
    const pose = solveRunDynamics(phase);
    for (const value of Object.values(pose)) assert.ok(Number.isFinite(value));
    assert.ok(Math.abs(pose.supportShift) <= 0.031);
    assert.ok(Math.abs(pose.counterLean) <= 0.023);
    assert.ok(pose.legBoost >= 1 && pose.legBoost <= 1.2);
  }
  const a = solveRunDynamics(0);
  const b = solveRunDynamics(Math.PI * 2);
  for (const key of Object.keys(a)) assert.ok(Math.abs(a[key] - b[key]) < 1e-10, key);
});

test('run torso counter-rotation and jump body recoil stay bounded and phase-continuous', () => {
  for (let frame = 0; frame <= 720; frame += 1) {
    const phase = frame / 720 * Math.PI * 2;
    const run = solveRunDynamics(phase);
    assert.ok(Math.abs(run.yaw) <= 0.026);
    assert.ok(Math.abs(run.headCounterYaw) <= 0.018);
    assert.ok(Math.abs(run.headCounterRoll) <= 0.010);
  }
  for (let frame = 0; frame <= 240; frame += 1) {
    const jump = solveJumpPose(frame / 240);
    assert.ok(Math.abs(jump.bodyYaw) <= 0.024);
    assert.ok(Math.abs(jump.bodyRoll) <= 0.018);
    if (frame === 0 || frame === 240) {
      assert.ok(Math.abs(jump.bodyYaw) < 1e-12);
      assert.ok(Math.abs(jump.bodyRoll) < 1e-12);
    }
  }
});
