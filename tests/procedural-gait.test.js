import test from 'node:test';
import assert from 'node:assert/strict';
import { solveWalkLegPose, getWalkRootAdvance, WALK_STRIDE_DISTANCE_PER_CYCLE } from '../src/animation/proceduralGait.js';

test('scaled character legs keep the planted sole on the ground through stance', () => {
  for (const legScale of [0.94, 1, 1.02]) {
    const hipHeight = 0.69 - 0.64 * (1 - legScale);
    const soleOffsetY = -0.12 * legScale;
    const upperLength = 0.34 * legScale;
    const lowerLength = 0.30 * legScale;
    for (let frame = 0; frame <= 20; frame += 1) {
      const phase = frame / 20 * Math.PI * 2 * 0.62;
      const pose = solveWalkLegPose(phase, 0, upperLength, lowerLength, 0, hipHeight, soleOffsetY);
      assert.ok(Math.abs(pose.plantedFootY) < 1e-10, 'stance sole should remain at ground height');
      assert.ok(Number.isFinite(pose.hip) && Number.isFinite(pose.knee));
    }
  }
});

test('walk gait returns finite, reachable joint rotations for human and animal leg proportions', () => {
  for (const [upper, lower] of [[0.34, 0.30], [0.36, 0.32]]) {
    for (let frame = 0; frame < 120; frame += 1) {
      const pose = solveWalkLegPose(frame / 120 * Math.PI * 2, 0, upper, lower);
      for (const key of ['hip', 'knee', 'ankle', 'toe', 'strideZ', 'lift']) assert.ok(Number.isFinite(pose[key]));
      assert.ok(pose.lift >= 0 && pose.lift <= 0.14);
      assert.ok(pose.knee >= 0 && pose.knee <= Math.PI);
    }
  }
});
test('opposite legs alternate stance and swing', () => {
  const left = solveWalkLegPose(0.8, 0, 0.34, 0.30);
  const right = solveWalkLegPose(0.8, Math.PI, 0.34, 0.30);
  assert.notEqual(left.planted, right.planted);
  assert.notEqual(left.strideZ, right.strideZ);
});
test('gait wraps cleanly at a complete cycle', () => {
  const start = solveWalkLegPose(0, 0, 0.34, 0.30);
  const end = solveWalkLegPose(Math.PI * 2, 0, 0.34, 0.30);
  for (const key of ['hip', 'knee', 'ankle', 'strideZ', 'lift']) assert.ok(Math.abs(start[key] - end[key]) < 1e-10);
});


test('stance feet compensate for root bounce and stay at a fixed world-space height', () => {
  const groundTarget = 0;
  for (const bodyOffset of [-0.025, -0.01, 0, 0.01, 0.025]) {
    for (const phase of [0, 0.4, 1.2, 2.8]) {
      const pose = solveWalkLegPose(phase, 0, 0.34, 0.30, bodyOffset);
      if (pose.planted) {
        assert.ok(Math.abs(pose.plantedFootY - groundTarget) < 1e-12);
        assert.ok(Math.abs(bodyOffset + 0.69 + pose.targetY - 0.12 - groundTarget) < 1e-12);
      }
    }
  }
});

test('swing foot lift remains above the planted-foot target while root bounce is compensated', () => {
  const bodyOffset = 0.02;
  const swing = solveWalkLegPose(Math.PI * 1.7, 0, 0.34, 0.30, bodyOffset);
  assert.equal(swing.planted, false);
  assert.ok(swing.plantedFootY > 0);
});


test('stance sole stays on the stage floor across the full supported bounce range', () => {
  for (const bodyOffset of [-0.04, -0.025, 0, 0.025, 0.04]) {
    for (let frame = 0; frame < 100; frame += 1) {
      const phase = frame / 100 * Math.PI * 2;
      const pose = solveWalkLegPose(phase, 0, 0.36, 0.32, bodyOffset);
      if (pose.planted) assert.ok(Math.abs(pose.plantedFootY) < 1e-12);
    }
  }
});


test('planted foot remains locked in world space while the root advances', () => {
  const cycleCount = 3;
  const samplesPerCycle = 600;
  for (const offset of [0, Math.PI]) {
    let previous = null;
    for (let frame = 0; frame <= cycleCount * samplesPerCycle; frame += 1) {
      const globalCycle = frame / samplesPerCycle;
      const phase = globalCycle * Math.PI * 2;
      const pose = solveWalkLegPose(phase, offset, 0.36, 0.32);
      const worldZ = globalCycle * WALK_STRIDE_DISTANCE_PER_CYCLE + pose.strideZ;
      if (pose.planted && previous?.planted) {
        assert.ok(Math.abs(worldZ - previous.worldZ) < 1e-9, `world foot drifted by ${worldZ - previous.worldZ}`);
      }
      previous = { planted: pose.planted, worldZ };
    }
  }
});

test('root advance matches the stance foot local-space travel exactly', () => {
  const duration = 0.37;
  const phaseRate = 7.2;
  const advance = getWalkRootAdvance(duration, phaseRate);
  assert.ok(Math.abs(advance - duration * phaseRate / (Math.PI * 2) * (0.34 / 0.62)) < 1e-12);
  assert.ok(advance > 0);
  assert.throws(() => getWalkRootAdvance(-1), RangeError);
});

test('foot depth is continuous at the swing-to-stance boundary', () => {
  const boundary = Math.PI * 2 * 0.62;
  const before = solveWalkLegPose(boundary - 1e-8, 0, 0.36, 0.32);
  const after = solveWalkLegPose(boundary + 1e-8, 0, 0.36, 0.32);
  assert.ok(Math.abs(before.strideZ - after.strideZ) < 1e-6);
  assert.equal(before.planted, true);
  assert.equal(after.planted, false);
});

test('toe push-off is smooth and returns to neutral at the next planted step', () => {
  const stanceEnd = Math.PI * 2 * 0.62;
  const before = solveWalkLegPose(stanceEnd - 1e-8, 0, 0.36, 0.32);
  const after = solveWalkLegPose(stanceEnd + 1e-8, 0, 0.36, 0.32);
  assert.ok(before.toe < -0.2);
  assert.ok(Math.abs(before.toe - after.toe) < 1e-5);
  const landingBefore = solveWalkLegPose(Math.PI * 2 - 1e-8, 0, 0.36, 0.32);
  const landingAfter = solveWalkLegPose(Math.PI * 2 + 1e-8, 0, 0.36, 0.32);
  assert.ok(Math.abs(landingBefore.toe - landingAfter.toe) < 1e-5);
  assert.ok(Math.abs(landingAfter.toe) < 1e-8);
});

test('toe roll stays within a controlled anatomical range across the full cycle', () => {
  for (let frame = 0; frame < 500; frame += 1) {
    const pose = solveWalkLegPose(frame / 500 * Math.PI * 2, 0, 0.36, 0.32);
    assert.ok(pose.toe >= -0.221 && pose.toe <= 0.141);
    assert.ok(Number.isFinite(pose.toe));
  }
});
