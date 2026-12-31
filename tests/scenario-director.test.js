import test from 'node:test';
import assert from 'node:assert/strict';
import { createScenarioDirector, parseScenario } from '../src/scenario/scenarioDirector.js';

test('explicit scenario directives create ordered scenes, actions and dialogue', () => {
  const scenario = parseScenario(`[SCENE: Forest]
[CHARACTER: Lina]
[ACTION: walk]
Lina walks along the path.
[EXPRESSION: curious]
[DIALOGUE: What is behind those trees?]
[ACTION: jump]
Lina jumps over a stream.`);
  assert.equal(scenario.scenes.length, 1);
  assert.equal(scenario.scenes[0].title, 'Forest');
  assert.deepEqual(scenario.beats.map(beat => beat.kind), ['action', 'dialogue', 'action']);
  assert.deepEqual(scenario.beats.map(beat => beat.action), ['walk', 'idle', 'jump']);
  assert.equal(scenario.beats[1].character, 'Lina');
  assert.equal(scenario.beats[1].expression, 'curious');
  assert.ok(scenario.beats[2].start >= scenario.beats[1].end);
});

test('screenplay character cues keep dialogue assigned to the speaking role', () => {
  const scenario = parseScenario(`EXT. GARDEN - DAY

MILO
(cheerfully)
Hello, friend. I found the way!

Milo runs toward the gate.`);
  assert.equal(scenario.beats[0].kind, 'dialogue');
  assert.equal(scenario.beats[0].character, 'MILO');
  assert.equal(scenario.beats[0].expression, 'happy');
  assert.match(scenario.beats[0].text, /Hello, friend/);
  assert.equal(scenario.beats[1].action, 'run');
  assert.equal(scenario.scenes[0].title, 'EXT. GARDEN - DAY');
});

test('Persian action and expression phrases are recognized', () => {
  const scenario = parseScenario(`[صحنه: باغ]
[شخصیت: سارا]
[کنش: راه رفتن]
سارا آرام قدم می‌زند و لبخند می‌زند.`);
  assert.equal(scenario.beats[0].action, 'walk');
  assert.equal(scenario.beats[0].expression, 'happy');
});

test('explicit durations are clamped and invalid directives are reported', () => {
  const scenario = parseScenario(`[DURATION: 90]
[ACTION: run]
Run to the door.
[DURATION: not-a-number]
[ACTION: idle]`);
  assert.equal(scenario.beats[0].duration, 30);
  assert.equal(scenario.beats[1].action, 'idle');
  assert.equal(scenario.warnings.length, 1);
});

test('scenario director advances across beat boundaries and pauses cleanly', () => {
  const scenario = parseScenario(`[DURATION: 2]
[ACTION: walk]
Walk forward.
[DURATION: 3]
[ACTION: jump]
Jump over the gap.`);
  const director = createScenarioDirector();
  director.load(scenario);
  let state = director.play();
  assert.equal(state.index, 0);
  assert.equal(state.beat.action, 'walk');
  state = director.update(1.5);
  assert.equal(state.index, 0);
  state = director.update(0.75);
  assert.equal(state.index, 1);
  assert.equal(state.beat.action, 'jump');
  const heldTime = director.time;
  assert.throws(() => director.update(-1), /finite non-negative delta/);
  assert.equal(director.time, heldTime);
  state = director.update(0.25);
  assert.equal(state.finished, false);
  state = director.update(0.25);
  assert.equal(state.finished, true);
  assert.equal(director.isPlaying, false);
});

test('empty scenarios are rejected with a useful message', () => {
  assert.throws(() => parseScenario('   '), /Write a scenario/);
});
