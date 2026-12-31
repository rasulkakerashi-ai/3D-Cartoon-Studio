import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleDialogueViseme } from '../src/animation/dialogueViseme.js';
import { inferScenarioDuration, parseScenario } from '../src/animation/scenarioDirector.js';

test('infers long-form durations from seconds and minute-second screenplay ranges', () => {
  assert.equal(inferScenarioDuration('0-12 | walk\n12-90 | talk'), 90);
  assert.equal(inferScenarioDuration('0:00-2:30 | walk\n2:30-10:00 | talk'), 600);
  assert.equal(inferScenarioDuration('Milo waves and smiles.', 18), 18);
  const parsed = parseScenario('0-60 | Milo | walk | enters\n60-600 | Milo | talk | Milo: Hello!', inferScenarioDuration('0-60 | walk\n60-600 | talk'));
  assert.equal(parsed.duration, 600);
  assert.equal(parsed.beats.at(-1).end, 600);
});

test('viseme sampler creates closed, open and narrow mouth poses deterministically', () => {
  const closed = sampleDialogueViseme('mmm', 0.2, 0, 1);
  const open = sampleDialogueViseme('aaa', 0.2, 0, 1);
  const narrow = sampleDialogueViseme('iii', 0.2, 0, 1);
  assert.ok(closed.open < narrow.open);
  assert.ok(narrow.open < open.open);
  assert.ok(open.width > narrow.width);
  assert.deepEqual(sampleDialogueViseme('Hello', 0.35, 0, 1), sampleDialogueViseme('Hello', 0.35, 0, 1));
});

test('viseme sampler supports Persian dialogue and clamps timeline boundaries', () => {
  const persian = sampleDialogueViseme('سلام امید', 0.5, 0, 1);
  const before = sampleDialogueViseme('سلام', -2, 0, 1);
  const after = sampleDialogueViseme('سلام', 9, 0, 1);
  for (const shape of [persian, before, after]) {
    assert.ok(shape.open >= 0.1 && shape.open <= 1.4);
    assert.ok(shape.width >= 0.75 && shape.width <= 1.25);
  }
  assert.notDeepEqual(before, after);
});
