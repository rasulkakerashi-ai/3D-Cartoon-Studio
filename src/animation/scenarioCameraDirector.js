import * as THREE from 'three';
import { getScenarioActorPlacement } from './scenarioDirector.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = value => value * value * (3 - 2 * value);

function actorX(actor, actors, spacing) {
  if (!actor || !actors.includes(actor)) return 0;
  return getScenarioActorPlacement(actors, actor, spacing).position[0];
}

function shot(time, type, subject, x, centerX = x) {
  const profiles = {
    'wide': { position: [centerX, 3.25, 8.8], target: [centerX, 1.25, 0] },
    'medium': { position: [x + 2.2, 2.85, 6.4], target: [x, 1.35, 0] },
    'speaker-close': { position: [x + 0.45, 2.15, 4.05], target: [x, 1.58, 0] },
    'reaction': { position: [x - 0.35, 2.05, 3.8], target: [x, 1.55, 0] }
  };
  const profile = profiles[type] || profiles.medium;
  return { time, type, subject, position: profile.position, target: profile.target };
}

/**
 * Build deterministic camera beats from scenario dialogue and interaction cues.
 * Shot times are part of the scenario timeline, so scrubbing and playback agree.
 */
export function compileScenarioCameraShots(scenario, actorNames = scenario?.actors || [], spacing = 2.4) {
  if (!scenario?.beats?.length) return [];
  const actors = [...new Set((actorNames || []).filter(Boolean))];
  const shots = [];
  for (const beat of scenario.beats) {
    const owner = beat.actor || beat.speaker || actors[0] || '';
    const ownerX = actorX(owner, actors, spacing);
    const targetX = actorX(beat.target, actors, spacing);
    const span = Math.max(0.15, beat.end - beat.start);
    if (beat.dialogue && beat.target && owner !== beat.target) {
      const centerX = (ownerX + targetX) / 2;
      shots.push(shot(beat.start, 'wide', owner + '+' + beat.target, ownerX, centerX));
      shots.push(shot(beat.start + span * 0.22, 'speaker-close', owner, ownerX));
      shots.push(shot(beat.start + span * 0.72, 'reaction', beat.target, targetX));
    } else if (beat.dialogue) {
      shots.push(shot(beat.start, 'medium', owner, ownerX));
      shots.push(shot(beat.start + span * 0.24, 'speaker-close', owner, ownerX));
    } else if (beat.target && owner !== beat.target) {
      shots.push(shot(beat.start, 'wide', owner + '+' + beat.target, ownerX, (ownerX + targetX) / 2));
      shots.push(shot(beat.start + span * 0.68, 'reaction', beat.target, targetX));
    } else {
      shots.push(shot(beat.start, 'medium', owner, ownerX));
    }
  }
  shots.sort((a, b) => a.time - b.time);
  const unique = [];
  for (const item of shots) {
    if (unique.length && Math.abs(unique[unique.length - 1].time - item.time) < 0.001) unique[unique.length - 1] = item;
    else unique.push(item);
  }
  if (unique[0]?.time > 0) unique.unshift({ ...unique[0], time: 0 });
  return unique;
}

/** Evaluate a camera pose at an absolute timeline time without playback state. */
export function evaluateScenarioCamera(shots, time) {
  if (!Array.isArray(shots) || !shots.length) return null;
  const before = [...shots].reverse().find(item => item.time <= time) || shots[0];
  const after = shots.find(item => item.time > time) || before;
  if (before === after) return { ...before, position: [...before.position], target: [...before.target] };
  const span = after.time - before.time;
  const alpha = span > 0 ? smooth(clamp((time - before.time) / span, 0, 1)) : 0;
  return {
    ...before,
    position: before.position.map((value, index) => THREE.MathUtils.lerp(value, after.position[index], alpha)),
    target: before.target.map((value, index) => THREE.MathUtils.lerp(value, after.target[index], alpha))
  };
}

/** Apply an evaluated shot to the Three.js camera and OrbitControls target. */
export function applyScenarioCamera(camera, controls, shots, time) {
  const pose = evaluateScenarioCamera(shots, time);
  if (!pose || !camera || !controls) return null;
  camera.position.set(...pose.position);
  controls.target.set(...pose.target);
  return pose;
}
