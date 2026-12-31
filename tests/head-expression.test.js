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

test('running head counter-rotates against torso and jump landing stabilizes gaze', () => {
  for (let frame = 0; frame < 360; frame += 1) {
    const phase = frame / 360 * Math.PI * 2;
    const run = solveHeadExpression(frame / 30, true, phase, null, true);
    for (const key of ['pitch', 'yaw', 'roll', 'gazeX', 'gazeY']) assert.ok(Number.isFinite(run[key]));
    assert.ok(Math.abs(run.pitch) <= 0.030);
    assert.ok(Math.abs(run.yaw) <= 0.048);
    assert.ok(Math.abs(run.roll) <= 0.015);
  }
  for (let frame = 0; frame <= 96; frame += 1) {
    const t = frame / 96;
    const flight = Math.sin(Math.PI * t);
    const impact = Math.exp(-Math.pow((t - 0.86) / 0.075, 2));
    const jump = { rootY: 0.62 * flight, bodyPitch: -0.10 + 0.055 * t,
      bodyYaw: 0.02 * flight, bodyRoll: 0.015 * flight,
      landingCompression: 0.10 * impact };
    const head = solveHeadExpression(t, false, t * Math.PI * 4, jump, false);
    for (const key of ['pitch', 'yaw', 'roll', 'gazeX', 'gazeY']) assert.ok(Number.isFinite(head[key]));
    assert.ok(Math.abs(head.pitch) <= 0.07);
    assert.ok(Math.abs(head.yaw) <= 0.05);
    assert.ok(Math.abs(head.roll) <= 0.022);
  }
});
