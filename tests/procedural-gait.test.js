import test from 'node:test';
import assert from 'node:assert/strict';
import { solveWalkLegPose } from '../src/animation/proceduralGait.js';

test('walk gait returns finite, reachable joint rotations for human and animal leg proportions', () => {
  for (const [upper, lower] of [[0.34, 0.30], [0.36, 0.32]]) {
    for (let frame = 0; frame < 120; frame += 1) {
      const pose = solveWalkLegPose(frame / 120 * Math.PI * 2, 0, upper, lower);
      for (const key of ['hip', 'knee', 'ankle', 'strideZ', 'lift']) assert.ok(Number.isFinite(pose[key]));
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
