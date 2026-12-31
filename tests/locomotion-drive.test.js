import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceLocomotionDrive, createLocomotionDrive, LOCOMOTION_RUN_RATE, LOCOMOTION_WALK_RATE } from '../src/animation/locomotionDrive.js';

test('walk and run accelerate smoothly without a phase discontinuity', () => {
  let state = createLocomotionDrive();
  const rates = [];
  for (let frame = 0; frame < 120; frame += 1) {
    state = advanceLocomotionDrive(state, 1 / 60, frame < 35 ? 'walk' : 'run');
    rates.push(state.phaseRate);
    assert.ok(state.phaseRate >= 0 && state.phaseRate <= LOCOMOTION_RUN_RATE);
    assert.ok(state.runBlend >= 0 && state.runBlend <= 1);
  }
  assert.ok(rates[5] < LOCOMOTION_WALK_RATE);
  assert.ok(rates[34] > LOCOMOTION_WALK_RATE * 0.9);
  assert.ok(rates[36] < LOCOMOTION_RUN_RATE);
  assert.ok(state.phaseRate > LOCOMOTION_RUN_RATE * 0.95);
  assert.ok(state.runBlend > 0.95);
});

test('stopping decelerates and fades the run pose instead of snapping', () => {
  let state = createLocomotionDrive();
  for (let frame = 0; frame < 180; frame += 1) state = advanceLocomotionDrive(state, 1 / 60, 'run');
  const before = state;
  state = advanceLocomotionDrive(state, 1 / 60, 'idle');
  assert.ok(state.phaseRate < before.phaseRate);
  assert.ok(state.phaseRate > 0);
  assert.ok(state.runBlend < before.runBlend);
  for (let frame = 0; frame < 240; frame += 1) state = advanceLocomotionDrive(state, 1 / 60, 'idle');
  assert.equal(state.phaseRate, 0);
  assert.ok(state.runBlend < 0.01);
});

test('drive is deterministic across equivalent frame partitions and validates input', () => {
  let a = createLocomotionDrive();
  let b = createLocomotionDrive();
  for (let frame = 0; frame < 60; frame += 1) a = advanceLocomotionDrive(a, 1 / 60, 'walk');
  for (let frame = 0; frame < 30; frame += 1) b = advanceLocomotionDrive(b, 1 / 30, 'walk');
  assert.ok(Math.abs(a.phaseRate - b.phaseRate) < 0.02);
  assert.ok(Math.abs(a.runBlend - b.runBlend) < 1e-10);
  assert.throws(() => advanceLocomotionDrive(a, -0.1, 'run'), RangeError);
  assert.equal(LOCOMOTION_WALK_RATE, 7.2);
});
