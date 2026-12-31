import * as THREE from 'three';
import { clone as cloneSkinnedObject } from 'three/addons/utils/SkeletonUtils.js';
import { getScenarioActorPlacement } from './scenarioDirector.js';
import { sampleDialogueViseme } from './dialogueViseme.js';

const PROCEDURAL_RIG_NAME = /Torso_Rig|Head_Rig|Left_Shoulder|Right_Shoulder|Left_Elbow|Right_Elbow|Left_Hip|Right_Hip|Left_Knee|Right_Knee|Left_Ankle|Right_Ankle|Left_Toe|Right_Toe/;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function collectRigNodes(root) {
  const nodes = [];
  root.traverse(node => {
    if (node.isBone || PROCEDURAL_RIG_NAME.test(node.name || '')) nodes.push(node);
  });
  return nodes;
}

/**
 * Create independent scene instances from the currently loaded character.
 * cloneObject should use SkeletonUtils.clone for imported skinned meshes.
 * Geometry/material assets remain shared; transforms and skeleton bones do not.
 */
export function createScenarioActorInstances({
  scene,
  sourceRoot,
  actorRoots = {},
  actorNames,
  cloneObject = root => cloneSkinnedObject(root),
  spacing = 2.4
}) {
  if (!scene?.add || !sourceRoot?.clone) throw new Error('A scene and source character are required.');
  const names = [...new Set((actorNames || []).map(name => String(name || '').trim()).filter(Boolean))];
  if (!names.length) throw new Error('At least one named actor is required.');
  const instances = [];
  try {
    names.forEach(actor => {
      const placement = getScenarioActorPlacement(names, actor, spacing);
      const actorSource = actorRoots instanceof Map ? (actorRoots.get(actor) || sourceRoot) : (actorRoots?.[actor] || sourceRoot);
      if (!actorSource) throw new Error('No source character is available for actor: ' + actor);
      const animatedRoot = cloneObject(actorSource);
      if (!animatedRoot) throw new Error('Could not clone actor: ' + actor);
      const root = new THREE.Group();
      root.name = 'Scenario_Actor_' + actor.replace(/[^A-Za-z0-9_-]/g, '_');
      root.add(animatedRoot);
      const basePosition = root.position.clone();
      const baseYaw = root.rotation.y;
      root.position.x += placement.position[0];
      root.position.z += placement.position[2];
      root.rotation.y += placement.yaw;
      const nodes = collectRigNodes(animatedRoot);
      if (!nodes.length) throw new Error('Actor rig has no editable joints: ' + actor);
      const basePose = Object.fromEntries(nodes.map(node => [
        node.uuid,
        [node.rotation.x, node.rotation.y, node.rotation.z]
      ]));
      const animationMixer = actorSource.animations?.length ? new THREE.AnimationMixer(animatedRoot) : null;
      const face = { mouth: null, eyes: [], brows: [], head: null };
      root.traverse(node => {
        if (node.name === 'Mouth') face.mouth = node;
        else if (node.name === 'EyeWhite') face.eyes.push(node);
        else if (node.name === 'Eyebrow') face.brows.push(node);
        else if (node.name === 'Head_Rig' || node.name === 'Head') face.head = node;
      });
      if (face.mouth) face.mouth.userData.baseScale = face.mouth.scale.toArray();
      face.eyes.forEach(eye => { eye.userData.baseScale = eye.scale.toArray(); });
      face.brows.forEach(brow => { brow.userData.baseRotationZ = brow.rotation.z; });
      if (face.head) face.head.userData.baseRotation = face.head.rotation.toArray();
      scene.add(root);
      instances.push({ actor, root, animatedRoot, nodes, basePose, basePosition, baseYaw, placement, face, sourceRoot: actorSource, animationMixer, animationClips: actorSource.animations || [], activeAnimationClip: null, clipDrivenNodes: new Set() });
    });
    return instances;
  } catch (error) {
    disposeScenarioActorInstances(scene, instances);
    throw error;
  }
}

/** Apply one actor's independently compiled pose track at an absolute time. */
export function applyScenarioActorTrack(instance, frames, time) {
  if (!instance?.root || !Array.isArray(frames) || !frames.length) return false;
  const before = [...frames].reverse().find(frame => frame.time <= time) || frames[0];
  const after = frames.find(frame => frame.time >= time) || frames[frames.length - 1];
  const span = after.time - before.time;
  let alpha = span > 0 ? THREE.MathUtils.clamp((time - before.time) / span, 0, 1) : 0;
  switch (before.interpolation || 'linear') {
    case 'smooth': alpha = alpha * alpha * (3 - 2 * alpha); break;
    case 'ease-in': alpha *= alpha; break;
    case 'ease-out': alpha = 1 - (1 - alpha) * (1 - alpha); break;
    case 'hold': alpha = 0; break;
    default: break;
  }
  for (const node of instance.nodes) {
    if (instance.clipDrivenNodes?.has(node)) continue;
    const start = before.pose[node.uuid];
    const end = after.pose[node.uuid];
    if (!start && !end) continue;
    const a = start || end;
    const b = end || start;
    const rotation = a.map((value, axis) => {
      const delta = THREE.MathUtils.euclideanModulo(b[axis] - value + Math.PI, Math.PI * 2) - Math.PI;
      return value + delta * alpha;
    });
    node.rotation.set(rotation[0], rotation[1], rotation[2], node.rotation.order);
  }
  if (before.root && after.root) {
    const start = before.root;
    const end = after.root;
    const localX = THREE.MathUtils.lerp(start.position[0], end.position[0], alpha);
    const localY = THREE.MathUtils.lerp(start.position[1], end.position[1], alpha);
    const localZ = THREE.MathUtils.lerp(start.position[2], end.position[2], alpha);
    const cos = Math.cos(instance.placement.yaw);
    const sin = Math.sin(instance.placement.yaw);
    instance.root.position.set(
      instance.basePosition.x + instance.placement.position[0] + localX * cos + localZ * sin,
      instance.basePosition.y + localY,
      instance.basePosition.z + instance.placement.position[2] - localX * sin + localZ * cos
    );
    const yawDelta = THREE.MathUtils.euclideanModulo(end.yaw - start.yaw + Math.PI, Math.PI * 2) - Math.PI;
    instance.root.rotation.y = instance.baseYaw + instance.placement.yaw + start.yaw + yawDelta * alpha;
  }
  return true;
}

/**
 * Evaluate a matching imported GLB clip at an absolute scenario time.
 * Nodes animated by the clip are excluded from procedural joint writes for
 * this frame, preventing two animation systems from fighting over rotations.
 */
function findScenarioClip(instance, action) {
  const aliases = {
    walk: ['walk', 'walking'], run: ['run', 'running'], jump: ['jump', 'jumping'],
    wave: ['wave', 'waving'], talk: ['talk', 'talking', 'speak', 'speaking'],
    dance: ['dance', 'dancing'], turn: ['turn', 'turning'], sit: ['sit', 'sitting'],
    idle: ['idle', 'stand', 'standing'], look: ['look', 'looking', 'idle'],
    enter: ['enter', 'entering', 'walk', 'walking'],
    exit: ['exit', 'exiting', 'leave', 'leaving', 'walk', 'walking']
  };
  const wanted = aliases[action] || [action || 'idle'];
  return instance.animationClips.find(item =>
    wanted.some(name => new RegExp('(^|[^a-z])' + name + '([^a-z]|$)', 'i').test(item.name || ''))
  ) || null;
}

/**
 * Evaluate imported GLB animation clips at an absolute scenario time.
 * Optional previous-beat data enables a deterministic pose crossfade: both
 * clips are re-evaluated from their absolute local times on every scrub, and
 * their weights are derived from the current beat's timeline position.
 */
export function applyScenarioActorAnimation(
  instance, action, time, beatStart = 0, previousAction = null, previousBeatStart = 0, transitionDuration = 0.32
) {
  if (!instance?.animationMixer || !instance.animationClips?.length) return false;
  const currentClip = findScenarioClip(instance, action);
  if (!currentClip) {
    instance.animationMixer.stopAllAction();
    instance.activeAnimationClip = null;
    instance.activeAnimationClips = [];
    instance.clipDrivenNodes.clear();
    return false;
  }

  const previousClip = previousAction ? findScenarioClip(instance, previousAction) : null;
  const loopTime = (clip, value) => clip.duration > 0
    ? ((Math.max(0, value) % clip.duration) + clip.duration) % clip.duration
    : 0;
  const rawProgress = previousClip && previousClip !== currentClip && transitionDuration > 0
    ? THREE.MathUtils.clamp((time - beatStart) / transitionDuration, 0, 1)
    : 1;
  const blend = rawProgress * rawProgress * (3 - 2 * rawProgress);
  const states = previousClip && previousClip !== currentClip && blend < 1
    ? [
        {
          clip: previousClip,
          localTime: loopTime(previousClip, beatStart - previousBeatStart),
          weight: 1 - blend
        },
        { clip: currentClip, localTime: loopTime(currentClip, time - beatStart), weight: blend }
      ]
    : [{ clip: currentClip, localTime: loopTime(currentClip, time - beatStart), weight: 1 }];

  // Rebuild action state from the absolute timeline on every evaluation. This
  // avoids accumulated fade/update state when users drag the playhead backward.
  instance.animationMixer.stopAllAction();
  instance.animationMixer.setTime(0);
  instance.clipDrivenNodes.clear();
  for (const state of states) {
    const clipAction = instance.animationMixer.clipAction(state.clip);
    clipAction.reset();
    clipAction.setLoop(THREE.LoopRepeat, Infinity);
    clipAction.setEffectiveWeight(state.weight);
    clipAction.play();
    clipAction.time = state.localTime;
    for (const track of state.clip.tracks) {
      const targetName = track.name.split('.')[0];
      const node = targetName ? instance.animatedRoot.getObjectByName(targetName) : null;
      if (node) instance.clipDrivenNodes.add(node);
    }
  }
  instance.animationMixer.update(0);
  instance.activeAnimationClip = currentClip;
  instance.activeAnimationClips = states.map(state => state.clip);
  return true;
}

/**
 * Deterministic blink envelope derived from absolute timeline time and actor
 * identity. This keeps preview playback and timeline scrubbing in sync.
 */
export function sampleActorBlink(time = 0, actor = '') {
  const safeTime = Math.max(0, Number.isFinite(Number(time)) ? Number(time) : 0);
  let hash = 0;
  for (const character of String(actor)) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  const period = 3.15 + (hash % 1000) / 1000 * 0.9;
  const offset = (hash % 997) / 997 * period;
  const phase = (safeTime + offset) % period;
  const duration = 0.17;
  if (phase >= duration) return 0;
  return Math.sin(Math.PI * phase / duration) ** 2;
}

const ACTOR_EXPRESSIONS = {
  neutral: { mouth: [1, 1, 1], eyeY: 1, brow: 0, headTilt: 0 },
  happy: { mouth: [1.18, 1.65, 1.12], eyeY: 0.9, brow: -0.09, headTilt: -0.035 },
  sad: { mouth: [0.96, 0.78, 1], eyeY: 0.88, brow: 0.18, headTilt: 0.09 },
  angry: { mouth: [1.08, 1.22, 1.04], eyeY: 0.78, brow: -0.24, headTilt: -0.045 },
  surprised: { mouth: [0.82, 2.05, 1.08], eyeY: 1.22, brow: 0.22, headTilt: 0.025 },
  curious: { mouth: [0.9, 1.2, 1], eyeY: 1.12, brow: 0.13, headTilt: 0.11 }
};

/**
 * Apply deterministic, timeline-based facial acting. Imported clips retain
 * ownership of any face/head nodes they animate; procedural expression and
 * speech motion only touch unclaimed controls.
 */
export function applyScenarioActorFace(instance, emotion = 'neutral', speaking = false, time = 0, dialogue = '', start = 0, end = 1) {
  if (!instance?.face) return false;
  const expression = ACTOR_EXPRESSIONS[emotion] || ACTOR_EXPRESSIONS.neutral;
  const driven = instance.clipDrivenNodes || new Set();
  const mouth = instance.face.mouth;
  if (mouth && !driven.has(mouth)) {
    mouth.userData.baseScale ??= mouth.scale.toArray();
    const viseme = speaking ? sampleDialogueViseme(dialogue, time, start, end) : { open: 1, width: 1 };
    mouth.scale.set(
      mouth.userData.baseScale[0] * expression.mouth[0] * viseme.width,
      mouth.userData.baseScale[1] * expression.mouth[1] * viseme.open,
      mouth.userData.baseScale[2] * expression.mouth[2]
    );
  }
  instance.face.eyes.forEach(eye => {
    if (driven.has(eye)) return;
    eye.userData.baseScale ??= eye.scale.toArray();
    const blink = sampleActorBlink(time, instance.actor);
    eye.scale.set(
      eye.userData.baseScale[0],
      eye.userData.baseScale[1] * expression.eyeY * (1 - 0.94 * blink),
      eye.userData.baseScale[2]
    );
  });
  instance.face.brows.forEach((brow, index) => {
    if (driven.has(brow)) return;
    brow.userData.baseRotationZ ??= brow.rotation.z;
    brow.rotation.z = brow.userData.baseRotationZ + (index === 0 ? 1 : -1) * expression.brow;
  });
  const head = instance.face.head;
  if (head && !driven.has(head)) {
    head.userData.baseRotation ??= head.rotation.toArray();
    const nod = speaking ? Math.sin(Math.max(0, time) * 6.2) * 0.025 : 0;
    head.rotation.set(
      head.userData.baseRotation[0] + nod,
      head.userData.baseRotation[1],
      head.userData.baseRotation[2] + expression.headTilt,
      head.rotation.order
    );
  }
  return true;
}

/**
 * Aim an actor's procedural head toward another actor during dialogue.
 * Uses absolute world positions and clamps motion to a subtle, readable range.
 * Imported animation clips keep ownership of any head bone they drive.
 */
export function applyScenarioActorGaze(instance, targetInstance, strength = 1) {
  const head = instance?.face?.head;
  if (!head || !targetInstance?.root || !instance?.root) return false;
  const driven = instance.clipDrivenNodes || new Set();
  if (driven.has(head)) return false;
  head.userData.baseRotation ??= head.rotation.toArray();
  const targetWorld = targetInstance.root.getWorldPosition(new THREE.Vector3());
  targetWorld.y += 1.35;
  const targetLocal = head.parent ? head.parent.worldToLocal(targetWorld.clone()) : targetWorld;
  const dx = targetLocal.x - head.position.x;
  const dy = targetLocal.y - head.position.y;
  const dz = targetLocal.z - head.position.z;
  const horizontal = Math.max(0.001, Math.hypot(dx, dz));
  const amount = clamp(Number(strength) || 0, 0, 1);
  const yaw = clamp(Math.atan2(-dx, -dz), -0.38, 0.38) * amount;
  const pitch = clamp(Math.atan2(dy, horizontal), -0.22, 0.22) * amount;
  head.rotation.set(head.userData.baseRotation[0] + pitch, head.userData.baseRotation[1] + yaw, head.userData.baseRotation[2], head.rotation.order);
  return true;
}

/** Remove actor instances without disposing shared geometry/material resources. */
export function disposeScenarioActorInstances(scene, instances = []) {
  for (const instance of instances) {
    if (instance?.animationMixer) {
      instance.animationMixer.stopAllAction();
      instance.animationMixer.uncacheRoot(instance.animatedRoot);
    }
    if (instance?.root?.parent === scene) scene.remove(instance.root);
    else if (instance?.root) scene.remove(instance.root);
  }
}
