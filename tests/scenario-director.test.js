import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { parseScenario, compileScenario, compileScenarioTracks, getScenarioActorPlacement } from '../src/animation/scenarioDirector.js';
import { createScenarioActorInstances, applyScenarioActorTrack, applyScenarioActorAnimation, applyScenarioActorFace, applyScenarioActorGaze, disposeScenarioActorInstances, sampleActorBlink } from '../src/animation/scenarioActorRuntime.js';
import { loadScenarioActorAsset } from '../src/animation/scenarioActorAssetLoader.js';
import { compileScenarioCameraShots, evaluateScenarioCamera } from '../src/animation/scenarioCameraDirector.js';

test('parses Persian and English scene beats with inferred actions and dialogue', () => {
  const scene = parseScenario('0-3 | walk | Narrator: Milo enters the room\n3-6 | wave | Milo: Hello!\n6-10 | jump');
  assert.equal(scene.beats.length, 3);
  assert.deepEqual(scene.beats.map(beat => beat.action), ['walk', 'wave', 'jump']);
  assert.equal(scene.beats[1].speaker, 'Milo');
  assert.equal(scene.beats[1].dialogue, 'Hello!');
  const emotional = parseScenario('0-2 | walk | Milo smiles and waves\n2-4 | talk | Milo: I am sad today\n4-6 | jump | Milo is surprised');
  assert.deepEqual(emotional.beats.map(beat => beat.emotion), ['happy', 'sad', 'surprised']);
  const persian = parseScenario('خرگوش وارد می‌شود و راه می‌رود؛ سپس دست تکان می‌دهد؛ بعد می‌پرد');
  assert.equal(persian.beats.length, 3);
  assert.deepEqual(persian.beats.map(beat => beat.action), ['walk', 'wave', 'jump']);
  const prose = parseScenario('Milo enters the room. Then he waves. After that he jumps.');
  assert.deepEqual(prose.beats.map(beat => beat.action), ['enter', 'wave', 'jump']);
});

test('accepts timestamped beats and creates full-body keyframes', () => {
  const nodes = ['Left_Hip','Right_Hip','Left_Knee','Right_Knee','Left_Shoulder','Right_Shoulder','Head_Rig'].map((name, i) => ({ name, uuid: String(i) }));
  const base = Object.fromEntries(nodes.map(node => [node.uuid, [0,0,0]]));
  const scenario = parseScenario('0-4 | walk\n4-7 | jump\n7-10 | talk | Milo: We did it!', 10);
  const frames = compileScenario(scenario, nodes, base, { position: [0,0,0], yaw: 0 });
  assert.ok(frames.length >= 20);
  assert.equal(frames[0].time, 0);
  assert.equal(frames.at(-1).time, 10);
  assert.ok(frames.every(frame => nodes.every(node => Array.isArray(frame.pose[node.uuid]))));
  assert.ok(frames.some(frame => frame.pose['0'][0] !== 0));
  const walkEnd = frames.find(frame => Math.abs(frame.time - 4) < 0.001);
  const talkStart = frames.find(frame => Math.abs(frame.time - 7) < 0.001);
  assert.equal(walkEnd.root.position[2], talkStart.root.position[2]);
});

test('rejects empty scripts and missing characters', () => {
  assert.throws(() => parseScenario('  '), /Write a short scene/);
  const scenario = parseScenario('0-10 | walk');
  assert.throws(() => compileScenario(scenario, [], {}, { position:[0,0,0], yaw:0 }), /Load a character/);
});

test('assigns character roles and interaction targets in structured dialogue beats', () => {
  const scene = parseScenario([
    '0-3 | Milo | walk | enters the room',
    '3-6 | Milo | wave | Milo: Hello, Nina! I am happy to see you.',
    '6-9 | Nina | talk | Nina: Come to me, Milo!'
  ].join(String.fromCharCode(10)));
  assert.deepEqual(scene.actors, ['Milo', 'Nina']);
  assert.equal(scene.beats[0].actor, 'Milo');
  assert.equal(scene.beats[1].speaker, 'Milo');
  assert.equal(scene.beats[1].target, 'Nina');
  assert.equal(scene.beats[1].stageDirection, 'face-and-address');
  assert.equal(scene.beats[2].actor, 'Nina');
  assert.equal(scene.beats[2].target, 'Milo');
  assert.equal(scene.interactions.length, 2);
});


test('compiles separate actor tracks and gives addressed characters reaction beats', () => {
  const scenario = parseScenario([
    '0-3 | Milo | walk | enters the room',
    '3-6 | Milo | wave | Milo: Hello, Nina!',
    '6-9 | Nina | talk | Nina: Come to me, Milo!'
  ].join(String.fromCharCode(10)));
  const makeRig = actor => {
    const nodes = ['Head_Rig', 'Torso_Rig', 'Left_Shoulder', 'Right_Shoulder'].map((name, i) => ({ name, uuid: actor + '-' + i }));
    const basePose = Object.fromEntries(nodes.map(node => [node.uuid, [0, 0, 0]]));
    return { actor, nodes, basePose, baseRoot: { position: [0, 0, 0], yaw: 0 } };
  };
  assert.equal(scenario.beats[0].dialogue, '');
  assert.equal(scenario.beats[0].description, 'enters the room');
  const tracks = compileScenarioTracks(scenario, [makeRig('Milo'), makeRig('Nina')]);
  assert.deepEqual(tracks.map(track => track.actor), ['Milo', 'Nina']);
  assert.deepEqual(tracks.map(track => track.beatCount), [3, 2]);
  assert.deepEqual(tracks.map(track => track.dialogueBeats), [1, 1]);
  assert.ok(tracks.every(track => track.frames.length > 1));
  const listenerTrack = tracks.find(track => track.actor === 'Nina');
  const listenerReaction = listenerTrack.frames.find(frame => Math.abs(frame.time - 4.5) < 0.001);
  const listenerRig = makeRig('Nina');
  const listenerHead = listenerRig.nodes.find(node => node.name === 'Head_Rig');
  const listenerTorso = listenerRig.nodes.find(node => node.name === 'Torso_Rig');
  const listenerShoulder = listenerRig.nodes.find(node => node.name === 'Left_Shoulder');
  assert.ok(Math.abs(listenerReaction.pose[listenerHead.uuid][1]) > 0.2, 'listener turns head toward the speaker');
  assert.ok(Math.abs(listenerReaction.pose[listenerTorso.uuid][1]) > 0.03, 'listener subtly turns the torso');
  assert.ok(Math.abs(listenerReaction.pose[listenerShoulder.uuid][2]) > 0.015, 'listener opens the shoulder in an attentive response');
  assert.equal(getScenarioActorPlacement(scenario.actors, 'Milo').position[0], -1.2);
  assert.equal(getScenarioActorPlacement(scenario.actors, 'Nina').position[0], 1.2);
  assert.ok(getScenarioActorPlacement(scenario.actors, 'Milo').yaw > 0);
  assert.ok(getScenarioActorPlacement(scenario.actors, 'Nina').yaw < 0);
});

test('scenario camera director creates wide, speaker and listener reaction shots with smooth scrubbing', () => {
  const scenario = parseScenario([
    '0-3 | Milo | walk | enters the room',
    '3-6 | Milo | wave | Milo: Hello, Nina!',
    '6-10 | Nina | talk | Nina: Hello, Milo!'
  ].join(String.fromCharCode(10)));
  const shots = compileScenarioCameraShots(scenario, scenario.actors);
  assert.ok(shots.some(item => item.type === 'wide' && item.subject === 'Milo+Nina'));
  assert.ok(shots.some(item => item.type === 'speaker-close' && item.subject === 'Milo'));
  assert.ok(shots.some(item => item.type === 'reaction' && item.subject === 'Nina'));
  const speaker = evaluateScenarioCamera(shots, 3.8);
  const listener = evaluateScenarioCamera(shots, 5.3);
  assert.equal(speaker.type, 'speaker-close');
  assert.equal(speaker.subject, 'Milo');
  assert.equal(listener.type, 'reaction');
  assert.equal(listener.subject, 'Nina');
  assert.notDeepEqual(speaker.position, listener.position);
  const halfway = evaluateScenarioCamera(shots, 4.4);
  assert.ok(halfway.position.every(Number.isFinite));
});

test('scenario actor placement rejects unknown roles and invalid spacing', () => {
  assert.throws(() => getScenarioActorPlacement(['Milo'], 'Nina'), /not part/);
  assert.throws(() => getScenarioActorPlacement(['Milo'], 'Milo', 0), /positive/);
});


test('scenario actor runtime creates independent character rigs and applies separate tracks', () => {
  const scene = new THREE.Scene();
  const source = new THREE.Group();
  source.name = 'Source';
  const joint = new THREE.Object3D();
  joint.name = 'Head_Rig';
  source.add(joint);
  const actors = createScenarioActorInstances({ scene, sourceRoot: source, actorNames: ['Milo', 'Nina'] });
  assert.equal(actors.length, 2);
  assert.equal(scene.children.length, 2);
  assert.notEqual(actors[0].root, actors[1].root);
  assert.notEqual(actors[0].nodes[0], actors[1].nodes[0]);
  assert.notEqual(actors[0].nodes[0].uuid, actors[1].nodes[0].uuid);
  assert.ok(actors[0].root.position.x < 0);
  assert.ok(actors[1].root.position.x > 0);
  const first = actors[0];
  const frames = [
    { time: 0, pose: { [first.nodes[0].uuid]: [0, 0, 0] }, root: { position: [0, 0, 0], yaw: 0 }, interpolation: 'linear' },
    { time: 2, pose: { [first.nodes[0].uuid]: [1, 0, 0] }, root: { position: [0, 0, 2], yaw: 0.5 }, interpolation: 'linear' }
  ];
  assert.equal(applyScenarioActorTrack(first, frames, 1), true);
  assert.ok(Math.abs(first.nodes[0].rotation.x - 0.5) < 1e-8);
  assert.ok(Math.abs(first.root.position.x - (-0.2)) < 1e-8);
  assert.ok(Math.abs(first.root.position.z) < 1e-8);
  assert.ok(Math.abs(actors[1].nodes[0].rotation.x) < 1e-10);
  disposeScenarioActorInstances(scene, actors);
  assert.equal(scene.children.length, 0);
});

test('imported GLB clips drive their named joints on the scenario timeline', () => {
  const scene = new THREE.Scene();
  const source = new THREE.Group();
  const head = new THREE.Object3D();
  head.name = 'Head_Rig';
  source.add(head);
  source.animations = [
    new THREE.AnimationClip('Waving', 1, [
      new THREE.NumberKeyframeTrack('Head_Rig.rotation[x]', [0, 1], [0, 1])
    ]),
    new THREE.AnimationClip('Walking', 1, [
      new THREE.NumberKeyframeTrack('Head_Rig.rotation[x]', [0, 1], [0, 0.8])
    ])
  ];
  const [instance] = createScenarioActorInstances({ scene, sourceRoot: source, actorNames: ['Milo'] });
  assert.equal(applyScenarioActorAnimation(instance, 'wave', 0.5, 0), true);
  assert.ok(Math.abs(instance.nodes[0].rotation.x - 0.5) < 1e-5);
  assert.ok(instance.clipDrivenNodes.has(instance.nodes[0]));
  const frames = [
    { time: 0, pose: { [instance.nodes[0].uuid]: [2, 0, 0] }, root: { position: [0, 0, 0], yaw: 0 } },
    { time: 1, pose: { [instance.nodes[0].uuid]: [2, 0, 0] }, root: { position: [0, 0, 0], yaw: 0 } }
  ];
  applyScenarioActorTrack(instance, frames, 0.5);
  assert.ok(Math.abs(instance.nodes[0].rotation.x - 0.5) < 1e-5);
  assert.equal(applyScenarioActorAnimation(instance, 'walk', 0.5, 0), true);
  assert.ok(Math.abs(instance.nodes[0].rotation.x - 0.4) < 1e-5);
  assert.equal(applyScenarioActorAnimation(instance, 'run', 0.5, 0), false);
  assert.equal(instance.clipDrivenNodes.size, 0);
  disposeScenarioActorInstances(scene, [instance]);
});

test('imported GLB clips crossfade deterministically between scenario beats', () => {
  const scene = new THREE.Scene();
  const source = new THREE.Group();
  const head = new THREE.Object3D();
  head.name = 'Head_Rig';
  source.add(head);
  source.animations = [
    new THREE.AnimationClip('Walking', 1, [
      new THREE.NumberKeyframeTrack('Head_Rig.rotation[x]', [0, 1], [0, 1])
    ]),
    new THREE.AnimationClip('Waving', 1, [
      new THREE.NumberKeyframeTrack('Head_Rig.rotation[x]', [0, 1], [0, 0.8])
    ])
  ];
  const [instance] = createScenarioActorInstances({ scene, sourceRoot: source, actorNames: ['Milo'] });
  assert.equal(applyScenarioActorAnimation(instance, 'wave', 0.6, 0.5, 'walk', 0), true);
  const blendedPose = instance.nodes[0].rotation.x;
  assert.ok(blendedPose > 0.3 && blendedPose < 0.5, 'transition pose combines the outgoing and incoming clips');
  assert.equal(instance.activeAnimationClips.length, 2, 'both clips remain active during the blend');
  assert.equal(applyScenarioActorAnimation(instance, 'wave', 0.6, 0.5, 'walk', 0), true);
  assert.ok(Math.abs(instance.nodes[0].rotation.x - blendedPose) < 1e-6, 'same absolute time produces the same blended pose');
  assert.equal(applyScenarioActorAnimation(instance, 'wave', 0.9, 0.5, 'walk', 0), true);
  assert.equal(instance.activeAnimationClips.length, 1, 'outgoing clip is removed after the transition');
  assert.ok(Math.abs(instance.nodes[0].rotation.x - 0.32) < 1e-5, 'incoming clip continues at its own beat-local time');
  applyScenarioActorAnimation(instance, 'wave', 0.6, 0.5, 'walk', 0);
  assert.ok(Math.abs(instance.nodes[0].rotation.x - blendedPose) < 1e-6, 'scrubbing backward reconstructs the original blend');
  applyScenarioActorAnimation(instance, 'wave', 2.7, 0.5);
  assert.ok(Math.abs(instance.nodes[0].rotation.x - 0.16) < 1e-5, 'long beats wrap the imported clip to its local loop time');
  disposeScenarioActorInstances(scene, [instance]);
});

test('actor facial acting follows absolute timeline time and never overwrites clip-owned face nodes', () => {
  const scene = new THREE.Scene();
  const source = new THREE.Group();
  const head = new THREE.Object3D();
  head.name = 'Head_Rig';
  const mouth = new THREE.Object3D();
  mouth.name = 'Mouth';
  const eye = new THREE.Object3D();
  eye.name = 'EyeWhite';
  const brow = new THREE.Object3D();
  brow.name = 'Eyebrow';
  head.add(mouth, eye, brow);
  source.add(head);
  source.animations = [new THREE.AnimationClip('Talking', 1, [
    new THREE.NumberKeyframeTrack('Mouth.scale[y]', [0, 1], [1, 1.4])
  ])];
  const [instance] = createScenarioActorInstances({ scene, sourceRoot: source, actorNames: ['Nina'] });
  assert.equal(applyScenarioActorAnimation(instance, 'talk', 0.5, 0), true);
  const clipMouthScale = instance.face.mouth.scale.y;
  applyScenarioActorFace(instance, 'happy', true, 0.5);
  assert.equal(instance.face.mouth.scale.y, clipMouthScale, 'GLB mouth animation must retain ownership');
  assert.ok(instance.face.eyes[0].scale.y < 1, 'happy expression narrows the eyes slightly');
  assert.notEqual(instance.face.brows[0].rotation.z, 0, 'expression moves brows');
  assert.notEqual(instance.face.head.rotation.z, 0, 'expression adds a restrained head tilt');

  const blinkPeriod = 3.15 + (() => {
    let hash = 0;
    for (const character of 'Nina') hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    return (hash % 1000) / 1000 * 0.9;
  })();
  let blinkOffsetHash = 0;
  for (const character of 'Nina') blinkOffsetHash = (blinkOffsetHash * 31 + character.charCodeAt(0)) >>> 0;
  const blinkOffset = (blinkOffsetHash % 997) / 997 * blinkPeriod;
  const blinkTime = blinkPeriod - blinkOffset + 0.085;
  assert.ok(sampleActorBlink(blinkTime, 'Nina') > 0.99, 'blink reaches a full close at its deterministic peak');
  assert.equal(sampleActorBlink(blinkTime, 'Nina'), sampleActorBlink(blinkTime, 'Nina'), 'same timeline time gives same blink');
  assert.notEqual(sampleActorBlink(blinkTime, 'Nina'), sampleActorBlink(blinkTime, 'Milo'), 'actors receive staggered blink timing');
  applyScenarioActorFace(instance, 'neutral', false, blinkTime);
  assert.ok(instance.face.eyes[0].scale.y < 0.1, 'eyes close briefly at the blink peak');
  applyScenarioActorFace(instance, 'neutral', false, blinkTime + 0.3);
  assert.equal(instance.face.eyes[0].scale.y, 1, 'eyes reopen after the blink');

  assert.equal(applyScenarioActorAnimation(instance, 'run', 0.5, 0), false);
  applyScenarioActorFace(instance, 'sad', true, 0.5);
  const firstPulse = instance.face.mouth.scale.y;
  applyScenarioActorFace(instance, 'sad', true, 0.5);
  assert.equal(instance.face.mouth.scale.y, firstPulse, 'scrubbing to the same time is deterministic');
  applyScenarioActorFace(instance, 'neutral', false, 0.5);
  assert.equal(instance.face.mouth.scale.y, 1, 'mouth returns to its neutral baseline when dialogue ends');
  disposeScenarioActorInstances(scene, [instance]);
});

test('dialogue actors turn their gaze toward the addressed character without overriding imported head clips', () => {
  const scene = new THREE.Scene();
  const source = new THREE.Group();
  const head = new THREE.Object3D();
  head.name = 'Head_Rig';
  source.add(head);
  const actors = createScenarioActorInstances({ scene, sourceRoot: source, actorNames: ['Milo', 'Nina'] });
  const [speaker, listener] = actors;
  listener.root.position.set(3, 0, 0);
  assert.equal(applyScenarioActorGaze(speaker, listener, 0.85), true);
  assert.ok(Math.abs(speaker.face.head.rotation.y) > 0.05, 'speaker turns toward listener');
  const facingRotation = speaker.face.head.rotation.y;
  assert.equal(applyScenarioActorGaze(speaker, listener, 0.85), true);
  assert.equal(speaker.face.head.rotation.y, facingRotation, 'gaze is stable across repeated timeline updates');
  speaker.clipDrivenNodes = new Set([speaker.face.head]);
  const clipRotation = speaker.face.head.rotation.y;
  assert.equal(applyScenarioActorGaze(speaker, listener, 1), false);
  assert.equal(speaker.face.head.rotation.y, clipRotation, 'imported head animation retains ownership');
  assert.equal(applyScenarioActorGaze(listener, null), false);
  disposeScenarioActorInstances(scene, actors);
});

test('scenario roles can use different source character assets', () => {
  const scene = new THREE.Scene();
  const defaultSource = new THREE.Group();
  const miloSource = new THREE.Group();
  const ninaSource = new THREE.Group();
  const miloJoint = new THREE.Group();
  const ninaJoint = new THREE.Group();
  miloJoint.name = 'Head_Rig';
  ninaJoint.name = 'Head_Rig';
  miloSource.name = 'MiloModel';
  ninaSource.name = 'NinaModel';
  miloSource.add(miloJoint);
  ninaSource.add(ninaJoint);
  const actors = createScenarioActorInstances({
    scene,
    sourceRoot: defaultSource,
    actorRoots: new Map([['Milo', miloSource], ['Nina', ninaSource]]),
    actorNames: ['Milo', 'Nina']
  });
  assert.equal(actors[0].sourceRoot, miloSource);
  assert.equal(actors[1].sourceRoot, ninaSource);
  assert.notEqual(actors[0].root.name, actors[1].root.name);
  assert.notEqual(actors[0].nodes[0].uuid, actors[1].nodes[0].uuid);
  disposeScenarioActorInstances(scene, actors);
});

test('scenario actor asset loader accepts a valid portable GLB and normalizes its size', async () => {
  const positions = Buffer.from(new Float32Array([
    -0.5, 0, 0,
    0.5, 0, 0,
    0, 1, 0
  ]).buffer);
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'RoleMesh', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: positions.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length }],
    accessors: [{
      bufferView: 0,
      componentType: 5126,
      count: 3,
      type: 'VEC3',
      min: [-0.5, 0, 0],
      max: [0.5, 1, 0]
    }]
  };
  let jsonChunk = Buffer.from(JSON.stringify(json));
  const jsonPadding = (4 - jsonChunk.length % 4) % 4;
  jsonChunk = Buffer.concat([jsonChunk, Buffer.alloc(jsonPadding, 0x20)]);
  const binPadding = (4 - positions.length % 4) % 4;
  const binChunk = Buffer.concat([positions, Buffer.alloc(binPadding)]);
  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const glb = new Blob([header, jsonHeader, jsonChunk, binHeader, binChunk], { type: 'model/gltf-binary' });
  Object.defineProperty(glb, 'name', { value: 'nina.glb' });
  const loaded = await loadScenarioActorAsset(glb);
  assert.equal(loaded.fileName, 'nina.glb');
  assert.equal(loaded.root.name, 'nina');
  const bounds = new THREE.Box3().setFromObject(loaded.root);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(Math.abs(Math.max(size.x, size.y, size.z) - 2.45) < 1e-5);
  await assert.rejects(() => loadScenarioActorAsset({ name: 'model.gltf', arrayBuffer: async () => new ArrayBuffer(0) }), /\.glb/);
});


test('dialogue acting alternates shoulder emphasis and elbow flex between both arms', () => {
  const nodes = ['Left_Shoulder', 'Right_Shoulder', 'Left_Elbow', 'Right_Elbow']
    .map((name, index) => ({ name, uuid: 'gesture-' + index }));
  const basePose = Object.fromEntries(nodes.map(node => [node.uuid, [0, 0, 0]]));
  const scene = parseScenario('0-4 | talk | Milo: We should go now!', 4);
  const frames = compileScenario(scene, nodes, basePose, { position: [0, 0, 0], yaw: 0 });
  const leftEmphasis = frames.find(frame => Math.abs(frame.time - 0.5) < 0.001);
  const rightEmphasis = frames.find(frame => Math.abs(frame.time - 1.5) < 0.001);
  assert.ok(leftEmphasis && rightEmphasis);
  const leftShoulder = nodes[0].uuid;
  const rightShoulder = nodes[1].uuid;
  const leftElbow = nodes[2].uuid;
  const rightElbow = nodes[3].uuid;
  assert.ok(Math.abs(leftEmphasis.pose[leftShoulder][2]) > Math.abs(leftEmphasis.pose[rightShoulder][2]));
  assert.ok(Math.abs(rightEmphasis.pose[rightShoulder][2]) > Math.abs(rightEmphasis.pose[leftShoulder][2]));
  assert.ok(leftEmphasis.pose[leftElbow][0] < leftEmphasis.pose[rightElbow][0]);
  assert.ok(rightEmphasis.pose[rightElbow][0] < rightEmphasis.pose[leftElbow][0]);
});
