import test from 'node:test';
import assert from 'node:assert/strict';
import { solveHeadExpression } from '../src/animation/headExpression.js';

test('head and gaze remain subtle and bounded through a full cycle', () => {
  for (let frame = 0; frame < 2000; frame += 1) {
    const time = frame / 100;
    for (const walking of [false, true]) {
      const pose = solveHeadExpression(time, walking, time * 7.2);
      for (const key of ['pitch', 'yaw', 'roll', 'gazeX', 'gazeY']) assert.ok(Number.isFinite(pose[key]));
      assert.ok(Math.abs(pose.pitch) <= 0.019);
      assert.ok(Math.abs(pose.yaw) <= 0.048);
      assert.ok(Math.abs(pose.roll) <= 0.015);
      assert.ok(Math.abs(pose.gazeX) <= 0.019);
      assert.ok(Math.abs(pose.gazeY) <= 0.010);
      assert.ok(pose.blink >= 0 && pose.blink <= 1);
    }
  }
});
test('blink closes briefly and returns to fully open', () => {
  assert.ok(solveHeadExpression(3.78, false).blink > 0.99);
  assert.equal(solveHeadExpression(0, false).blink, 0);
  assert.equal(solveHeadExpression(1, false).blink, 0);
});
