import * as THREE from 'three';
import { createStudioRuntime } from './core/createStudioRuntime.js';
import { createStageController } from './scene/StageController.js';
import { createCharacterManager } from './characters/CharacterManager.js';
import { buildPhotoCharacter, renderPhotoFaceCrop, validatePhotoCharacterPackage } from './characters/PhotoCharacterBuilder.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createHistoryStack } from './core/HistoryStack.js';
import { solveWalkLegPose, getWalkRootAdvance } from './animation/proceduralGait.js';
import { solveWalkBodyPose } from './animation/walkBody.js';
import { solveUpperBodyPose } from './animation/upperBodyGait.js';
import { solveFullBodyWalkPose } from './animation/fullBodyGait.js';
import { transitionPhotoHandPose } from './animation/photoHandPoses.js';
import { transitionPhotoHandGrip } from './animation/photoHandPoses.js';
import { pickEditablePivot } from './characters/viewportRigPicking.js';
import { attachPhotoHandObject, releasePhotoHandObject } from './animation/photoHandObjectGrip.js';
import { solveHeadExpression } from './animation/headExpression.js';
import { parseScenario, compileScenario, compileScenarioTracks } from './animation/scenarioDirector.js';
import { createScenarioActorInstances, applyScenarioActorTrack, applyScenarioActorAnimation, applyScenarioActorFace, disposeScenarioActorInstances } from './animation/scenarioActorRuntime.js';
import { loadScenarioActorAsset } from './animation/scenarioActorAssetLoader.js';
import { compileScenarioCameraShots, applyScenarioCamera } from './animation/scenarioCameraDirector.js';
import { RUN_PHASE_RATE, JUMP_DURATION, solveJumpPose, solveRunDynamics } from './animation/locomotion.js';
import './styles.css';

const captureMode = new URLSearchParams(window.location.search).has('capture');
const viewport = document.querySelector('#viewport');
const statusMessage = document.querySelector('#status-message');
const loadingLabel = document.querySelector('#loading-label');
const {
  scene, camera, renderer, controls,
  keyLight, rimLight, fillLight, floor, grid
} = createStudioRuntime(viewport);
const propTransformControls = new TransformControls(camera, renderer.domElement);
propTransformControls.setMode('translate');
propTransformControls.setSpace('world');
const propTransformHelper = propTransformControls.getHelper();
scene.add(propTransformHelper);
propTransformHelper.visible = false;
propTransformControls.addEventListener('dragging-changed', event => {
  controls.enabled = !event.value;
  if (event.value) {
    checkpointHistory();
    isPlaying = false;
    document.querySelector('#play-toggle').textContent = '▶';
  }
});
propTransformControls.addEventListener('objectChange', () => {
  syncPhotoScenePropControls();
  if (activeTransformTarget === 'joint' && selectedJoint) showJoint(selectedJoint, false);
});
propTransformControls.addEventListener('mouseUp', () => {
  syncPhotoScenePropControls();
  if (activeTransformTarget === 'joint' && selectedJoint) showJoint(selectedJoint, false);
  if (autoKeyEnabled) recordKeyframeAtCurrentTime();
});
const characterRoot = new THREE.Group();
characterRoot.name = 'Procedural_Character_Root';
scene.add(characterRoot);
const animatedParts = {};
const characterManager = createCharacterManager({
  scene,
  proceduralRoot: characterRoot,
  setStatus: message => setStatus(message),
  onCharacterLoaded: ({ fileName, boneCount, clipCount, mappingSummary, gaitEnabled, gaitMissing }) => {
    history.clear();
    updateHistoryControls();
    keyframes = [];
    renderKeyframeMarkers();
    timelineTime = 0;
    updateTimelineUI();
    refreshRigTree();
    document.querySelector('#model-source').textContent = fileName.length > 18 ? fileName.slice(0, 15) + '…' : fileName;
    document.querySelector('#clip-count').textContent = String(clipCount);
    document.querySelector('#rig-info').textContent = (mappingSummary || (boneCount ? `${boneCount} bones` : 'No skeletal bones')) + (gaitEnabled ? ' · walk overlay ready' : (boneCount > 0 && gaitMissing?.length ? ' · walk needs core leg bones' : ''));
    document.querySelector('#fur-palette').disabled = true;
    document.querySelector('#fur-roughness').disabled = true;
    document.querySelector('.inspector-title b').textContent = fileName.replace(/\\.(glb|gltf)$/i, '');
    document.querySelector('.avatar').textContent = '3D';
    syncRootControls();
  }
});
const stageController = createStageController({
  scene, camera, renderer, keyLight, rimLight, fillLight, floor, grid,
  characterRoot, isImportedModel: () => characterManager.isImported,
  setStatus: message => setStatus(message)
});
let selectedJoint = null;
let activeTransformTarget = null;
let currentAction = 'idle';
let currentExpression = 'neutral';
let isPlaying = true;
let elapsed = 0;
let walkCameraOffsetZ = 0;
let quality = 'balanced';
let timelineTime = 0;
const timelineDuration = 10;
let keyframes = [];
let autoKeyEnabled = false;
let mediaRecorder = null;
let recordedChunks = [];
let activeScenario = null;
let scenarioCaptionBeat = null;
let scenarioFaceBeat = null;
let scenarioActorInstances = [];
let scenarioActorTracks = [];
let scenarioCameraShots = [];
const scenarioActorAssets = new Map();
const scenarioActorAssetFiles = new Map();
const scenarioActorAssetRequirements = new Map();
let scenarioSourceRoot = null;
let scenarioSourceWasVisible = true;
function disposeScenarioActorAsset(root) {
  if (!root) return;
  root.traverse(node => {
    if (!node.isMesh) return;
    node.geometry?.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.filter(Boolean).forEach(material => {
      for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
      material.dispose();
    });
  });
}
function pruneScenarioActorAssets(actorNames) {
  const active = new Set(actorNames);
  const removed = [...scenarioActorAssets.keys()].filter(actor => !active.has(actor));
  if (removed.length) clearScenarioActors();
  for (const actor of removed) {
    disposeScenarioActorAsset(scenarioActorAssets.get(actor));
    scenarioActorAssets.delete(actor);
    scenarioActorAssetFiles.delete(actor);
    scenarioActorAssetRequirements.delete(actor);
  }
}
function clearScenarioActors() {
  if (scenarioSourceRoot) scenarioSourceRoot.visible = scenarioSourceWasVisible;
  disposeScenarioActorInstances(scene, scenarioActorInstances);
  // Also sweep orphaned scenario roots. A previous interrupted generation or
  // restored project must never leave untracked clones visible in the scene.
  scene.children
    .filter(child => child.name?.startsWith('Scenario_Actor_'))
    .forEach(child => scene.remove(child));
  scenarioActorInstances = [];
  scenarioActorTracks = [];
  scenarioSourceRoot = null;
  characterManager.setSkeletonVisible(document.querySelector('#show-skeleton').checked);
}
function updateScenarioCameraAt(time) {
  const enabled = document.querySelector('#scenario-camera-director')?.checked;
  if (!activeScenario || !enabled || !scenarioCameraShots.length) return;
  const pose = applyScenarioCamera(camera, controls, scenarioCameraShots, time);
  const summary = document.querySelector('#scenario-summary');
  if (pose && summary) {
    summary.dataset.cameraShot = pose.type;
    summary.dataset.cameraSubject = pose.subject || '';
  }
}
const history = createHistoryStack({ limit: 80 });
let restoringHistory = false;

function captureEditorState() {
  const nodes = rigNodes();
  return {
    rigNames: nodes.map(node => node.name || ''),
    pose: nodes.map(node => [node.rotation.x, node.rotation.y, node.rotation.z]),
    root: readRootTransform(),
    keyframes: keyframes.map(frame => ({
      time: frame.time,
      interpolation: frame.interpolation || 'linear',
      pose: nodes.map(node => frame.pose[node.uuid] || [node.rotation.x, node.rotation.y, node.rotation.z]),
      root: frame.root || readRootTransform(),
      props: frame.props || {}
    })),
    timelineTime,
    props: typeof capturePhotoScenePropPose === 'function' ? capturePhotoScenePropPose() : {}
  };
}
function restoreEditorState(state) {
  if (!state || restoringHistory) return;
  const nodes = rigNodes();
  if (state.rigNames.length !== nodes.length || state.rigNames.some((name, index) => name !== (nodes[index].name || ''))) {
    setStatus('Undo history belongs to a different character');
    return;
  }
  restoringHistory = true;
  try {
    nodes.forEach((node, index) => {
      const rotation = state.pose[index];
      if (rotation?.length === 3 && rotation.every(Number.isFinite)) node.rotation.set(...rotation);
    });
    const root = actorRoot();
    root.position.set(
      characterManager.basePosition.x + state.root.position[0],
      characterManager.basePosition.y + state.root.position[1],
      characterManager.basePosition.z + state.root.position[2]
    );
    root.rotation.y = characterManager.baseYaw + state.root.yaw;
    keyframes = state.keyframes.map(frame => {
      const pose = {};
      nodes.forEach((node, index) => { pose[node.uuid] = frame.pose[index]; });
      return { time: frame.time, pose, root: frame.root, props: frame.props || {}, interpolation: frame.interpolation };
    });
    timelineTime = state.timelineTime;
    if (state.props) applyPhotoScenePropPose({ props: state.props }, { props: state.props }, 0);
    renderKeyframeMarkers();
    if (selectedJoint && !nodes.includes(selectedJoint)) selectedJoint = null;
    if (selectedJoint) showJoint(selectedJoint);
    syncRootControls();
    applyPoseAt(timelineTime);
    updateTimelineUI();
  } finally {
    restoringHistory = false;
  }
}
function checkpointHistory() {
  if (restoringHistory) return;
  history.push(captureEditorState());
  updateHistoryControls();
}
function updateHistoryControls() {
  document.querySelector('#undo-edit').disabled = !history.canUndo;
  document.querySelector('#redo-edit').disabled = !history.canRedo;
}
function undoEdit() {
  const state = history.undo(captureEditorState());
  if (state) { restoreEditorState(state); setStatus('Undo · previous edit restored'); }
  updateHistoryControls();
}
function redoEdit() {
  const state = history.redo(captureEditorState());
  if (state) { restoreEditorState(state); setStatus('Redo · edit restored'); }
  updateHistoryControls();
}
document.querySelector('#undo-edit').addEventListener('click', undoEdit);
document.querySelector('#redo-edit').addEventListener('click', redoEdit);
document.addEventListener('keydown', event => {
  const target = event.target;
  const typing = target instanceof HTMLElement && (target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName));
  if (typing) return;
  if (!event.ctrlKey && !event.metaKey && !event.altKey && activeTransformTarget === 'joint' && selectedJoint && event.key.toLowerCase() === 'e') {
    event.preventDefault();
    propTransformControls.setMode('rotate');
    return;
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && activeTransformTarget === 'prop' && photoSceneProps.has(selectedPhotoScenePropId)) {
    const mode = ({ w: 'translate', e: 'rotate', r: 'scale' })[event.key.toLowerCase()];
    if (mode) {
      event.preventDefault();
      setScenePropTransformMode(mode);
      return;
    }
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  if (event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) redoEdit(); else undoEdit();
  } else if (event.key.toLowerCase() === 'y') {
    event.preventDefault();
    redoEdit();
  }
});
function material(color, roughness = 0.78) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}
function ellipsoid(parent, name, color, position, scale, options = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), material(color, options.roughness ?? 0.76));
  mesh.name = name;
  mesh.position.set(...position);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function makeMilo() {
  const fur = 0xe7a66e;
  const cream = 0xffe2bd;
  const dark = 0x493849;

  // Upper body has its own pivot so torso sway never rotates planted legs.
  const torsoRig = new THREE.Group();
  torsoRig.name = 'Torso_Rig';
  torsoRig.position.set(0, 1.08, 0);
  characterRoot.add(torsoRig);
  const torso = ellipsoid(torsoRig, 'Body', fur, [0, 0, 0], [0.47, 0.62, 0.34]);
  ellipsoid(torsoRig, 'Belly', cream, [0, -0.02, 0.285], [0.31, 0.41, 0.095]);
  ellipsoid(torsoRig, 'Neck', fur, [0, 0.50, 0.015], [0.22, 0.24, 0.22]);

  const head = new THREE.Group();
  head.name = 'Head_Rig';
  head.position.set(0, 0.68, 0.015);
  torsoRig.add(head);
  ellipsoid(head, 'Head', fur, [0, 0.22, 0], [0.57, 0.53, 0.47]);
  ellipsoid(head, 'Muzzle', cream, [0, 0.02, 0.385], [0.30, 0.19, 0.18]);
  ellipsoid(head, 'Nose', 0x5c3c4a, [0, 0.08, 0.535], [0.075, 0.052, 0.045]);
  const ears = [];
  const eyes = [];
  const brows = [];
  const pupils = [];
  for (const side of [-1, 1]) {
    const ear = ellipsoid(head, 'Ear', fur, [side * 0.34, 0.76, -0.015], [0.15, 0.43, 0.125]);
    ears.push(ear);
    ear.rotation.z = side * -0.18;
    const inner = ellipsoid(head, 'InnerEar', 0xd8797f, [side * 0.34, 0.77, 0.09], [0.078, 0.31, 0.03]);
    inner.rotation.z = side * -0.18;
    const eye = ellipsoid(head, 'EyeWhite', 0xffffff, [side * 0.22, 0.29, 0.405], [0.105, 0.13, 0.075]);
    eyes.push(eye);
    const brow = ellipsoid(head, 'Eyebrow', dark, [side * 0.22, 0.48, 0.43], [0.105, 0.025, 0.025]);
    brows.push(brow);
    const pupil = ellipsoid(head, 'Pupil', dark, [side * 0.22, 0.285, 0.468], [0.052, 0.076, 0.034]);
    pupils.push(pupil);
    ellipsoid(head, 'EyeSpark', 0xffffff, [side * 0.24, 0.32, 0.495], [0.019, 0.024, 0.012]);
    ellipsoid(head, 'Cheek', 0xf2b7a0, [side * 0.31, 0.045, 0.34], [0.105, 0.065, 0.035]);
  }

  // Every limb is a parent/child pivot chain: shoulder -> elbow -> wrist,
  // and hip -> knee -> ankle. This is the first editable skeletal-style rig.
  const arms = [];
  const legs = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'Left_Shoulder' : 'Right_Shoulder';
    shoulder.position.set(side * 0.43, 0.40, 0.015);
    torsoRig.add(shoulder);
    ellipsoid(shoulder, 'UpperArm', fur, [side * 0.045, -0.19, 0], [0.145, 0.25, 0.15]);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'Left_Elbow' : 'Right_Elbow';
    elbow.position.set(side * 0.07, -0.37, 0);
    shoulder.add(elbow);
    ellipsoid(elbow, 'Forearm', fur, [side * 0.02, -0.16, 0.015], [0.125, 0.22, 0.13]);
    const hand = ellipsoid(elbow, 'Hand', cream, [side * 0.035, -0.34, 0.045], [0.14, 0.13, 0.14]);
    arms.push({ shoulder, elbow, hand });

    const hip = new THREE.Group();
    hip.name = side < 0 ? 'Left_Hip' : 'Right_Hip';
    hip.position.set(side * 0.21, 0.69, 0);
    characterRoot.add(hip);
    ellipsoid(hip, 'Thigh', fur, [0, -0.18, 0], [0.18, 0.25, 0.19]);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'Left_Knee' : 'Right_Knee';
    knee.position.set(0, -0.36, 0);
    hip.add(knee);
    ellipsoid(knee, 'Shin', fur, [0, -0.16, 0], [0.135, 0.22, 0.145]);

    const ankle = new THREE.Group();
    ankle.name = side < 0 ? 'Left_Ankle' : 'Right_Ankle';
    ankle.position.set(0, -0.32, 0.015);
    knee.add(ankle);

    // Independent toe pivot: the foot mesh rotates around its front joint
    // instead of the ankle, allowing a controlled push-off and swing tuck.
    const toe = new THREE.Group();
    toe.name = side < 0 ? 'Left_Toe' : 'Right_Toe';
    toe.position.set(0, 0, 0.34);
    ankle.add(toe);
    ellipsoid(toe, 'Foot', 0x76505a, [0, -0.015, -0.18], [0.17, 0.105, 0.28]);
    legs.push({ hip, knee, ankle, toe, upperLength: 0.36, lowerLength: 0.32 });
  }

  const mouth = ellipsoid(head, 'Mouth', 0x754a50, [0, -0.13, 0.505], [0.09, 0.035, 0.025]);
  const tail = ellipsoid(characterRoot, 'Tail', cream, [0, 0.94, -0.37], [0.22, 0.22, 0.22]);
  animatedParts.eyes = eyes;
  animatedParts.brows = brows;
  animatedParts.pupils = pupils;
  animatedParts.ears = ears;
  animatedParts.mouth = mouth;
  animatedParts.head = head;
  animatedParts.torsoRig = torsoRig;
  animatedParts.torsoRigBaseX = torsoRig.position.x;
  animatedParts.arms = arms;
  animatedParts.legs = legs;
  animatedParts.body = torso;
  animatedParts.bodyBaseScaleY = torso.scale.y;
  animatedParts.tail = tail;
}

makeMilo();

let photoCharacter = null;
const photoHeldProps = new Map();
const photoSceneProps = new Map();
let selectedPhotoScenePropId = null;
const photoHandPropLoader = new GLTFLoader();
let photoHandPropTemplate = null;
function disposePhotoPropObject(object) {
  object?.traverse(node => {
    if (!node.isMesh) return;
    node.geometry?.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.filter(Boolean).forEach(material => material.dispose());
  });
}
function clearPhotoSceneProps() {
  for (const prop of photoSceneProps.values()) {
    prop.parent?.remove(prop);
    disposePhotoPropObject(prop);
  }
  photoSceneProps.clear();
  selectedPhotoScenePropId = null;
  updatePhotoScenePropEditor();
}
function scenePropTransform(object) {
  return {
    position: object.position.toArray(),
    rotation: object.rotation.toArray().slice(0, 3),
    scale: object.scale.toArray()
  };
}
function capturePhotoScenePropPose() {
  return Object.fromEntries([...photoSceneProps].map(([id, object]) => [id, scenePropTransform(object)]));
}
function updatePhotoScenePropEditor() {
  const panel = document.querySelector('#photo-scene-prop-editor');
  const select = document.querySelector('#photo-scene-prop-select');
  if (!panel || !select) return;
  const entries = [...photoSceneProps.entries()];
  panel.hidden = entries.length === 0;
  select.replaceChildren();
  entries.forEach(([id, object], index) => {
    const option = document.createElement('option');
    option.value = id;
    option.textContent = object.name || ('Scene prop ' + (index + 1));
    select.append(option);
  });
  if (!photoSceneProps.has(selectedPhotoScenePropId)) selectedPhotoScenePropId = entries[0]?.[0] || null;
  if (selectedPhotoScenePropId) {
    select.value = selectedPhotoScenePropId;
    const selected = photoSceneProps.get(selectedPhotoScenePropId);
    if (selected) {
      propTransformControls.attach(selected);
      activeTransformTarget = 'prop';
      propTransformHelper.visible = true;
      setScenePropTransformMode('translate');
      syncScenePropTransformOptions();
    }
  } else if (selectedJoint) {
    propTransformControls.setMode('rotate');
    propTransformControls.attach(selectedJoint);
    activeTransformTarget = 'joint';
    propTransformHelper.visible = true;
  } else {
    propTransformControls.detach();
    activeTransformTarget = null;
    propTransformHelper.visible = false;
  }
  syncPhotoScenePropControls();
}
const scenePropRaycaster = new THREE.Raycaster();
const scenePropPointer = new THREE.Vector2();
let scenePropPointerDown = null;
renderer.domElement.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  scenePropPointerDown = { x: event.clientX, y: event.clientY };
});
renderer.domElement.addEventListener('pointerup', event => {
  if (!scenePropPointerDown || event.button !== 0) return;
  const start = scenePropPointerDown;
  scenePropPointerDown = null;
  if (propTransformControls.dragging || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
  const rect = renderer.domElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  scenePropPointer.set(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1
  );
  scenePropRaycaster.setFromCamera(scenePropPointer, camera);
  const hits = scenePropRaycaster.intersectObjects([...photoSceneProps.values()], true);
  if (hits.length) {
    let hit = hits[0].object;
    while (hit && ![...photoSceneProps.values()].includes(hit)) hit = hit.parent;
    if (hit) {
      const entry = [...photoSceneProps.entries()].find(([, object]) => object === hit);
      if (entry) {
        selectedPhotoScenePropId = entry[0];
        updatePhotoScenePropEditor();
        return;
      }
    }
  }

  // Photo-built characters expose rigid editable pivots. Resolve the visible
  // mesh hit to its nearest pivot so users can select body parts in the viewport.
  if (photoCharacter?.root) {
    const joint = pickEditablePivot(photoCharacter.root, scenePropRaycaster);
    if (joint) {
      showJoint(joint);
      const treeItem = document.querySelector('[data-joint="' + joint.uuid + '"]');
      treeItem?.scrollIntoView?.({ block: 'nearest' });
      setStatus('Selected ' + (joint.name || 'character joint') + ' from viewport');
    }
  }
});
function syncPhotoScenePropControls() {
  const object = photoSceneProps.get(selectedPhotoScenePropId);
  if (!object) return;
  ['x', 'y', 'z'].forEach((axis, index) => {
    const input = document.querySelector('#scene-prop-' + axis);
    if (input) input.value = String(Math.round(object.position.getComponent(index) * 1000) / 1000);
  });
  const yaw = document.querySelector('#scene-prop-yaw');
  if (yaw) yaw.value = String(Math.round(THREE.MathUtils.radToDeg(object.rotation.y) * 10) / 10);
}
function applyPhotoScenePropPose(before, after, alpha) {
  const first = before?.props || {};
  const second = after?.props || {};
  for (const [id, object] of photoSceneProps) {
    const from = first[id];
    const to = second[id];
    if (!from && !to) { object.visible = false; continue; }
    object.visible = Boolean(from) || alpha >= 1;
    const a = from || to;
    const b = to || from;
    if (!a || !b) continue;
    object.position.fromArray(a.position.map((value, index) => THREE.MathUtils.lerp(value, b.position[index], alpha)));
    object.scale.fromArray(a.scale.map((value, index) => THREE.MathUtils.lerp(value, b.scale[index], alpha)));
    const rotation = a.rotation.map((value, index) => {
      const delta = THREE.MathUtils.euclideanModulo(b.rotation[index] - value + Math.PI, Math.PI * 2) - Math.PI;
      return value + delta * alpha;
    });
    object.rotation.set(rotation[0], rotation[1], rotation[2], object.rotation.order);
  }
  syncPhotoScenePropControls();
}
async function serializePhotoSceneProps() {
  const saved = [];
  for (const [id, object] of photoSceneProps) {
    saved.push({ id, glbDataUrl: await photoPropToDataUrl(object) });
  }
  return saved;
}
async function restorePhotoSceneProps(savedProps = []) {
  clearPhotoSceneProps();
  if (!Array.isArray(savedProps) || savedProps.length > 50) throw new Error('The saved scene-prop list is invalid.');
  const restored = [];
  for (const item of savedProps) {
    if (!item || typeof item.id !== 'string' || item.id.length > 128 ||
        typeof item.glbDataUrl !== 'string' ||
        !item.glbDataUrl.startsWith('data:model/gltf-binary;base64,') ||
        item.glbDataUrl.length > 28 * 1024 * 1024 ||
        restored.some(prop => prop.id === item.id)) {
      throw new Error('A saved scene prop is invalid or too large.');
    }
    const encoded = item.glbDataUrl.slice(item.glbDataUrl.indexOf(',') + 1);
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const gltf = await photoHandPropLoader.parseAsync(bytes.buffer, '');
    if (!gltf.scene || new THREE.Box3().setFromObject(gltf.scene).isEmpty()) throw new Error('A saved scene prop has no visible geometry.');
    restored.push({ id: item.id, object: gltf.scene });
  }
  for (const { id, object } of restored) {
    object.userData.photoScenePropId = id;
    scene.add(object);
    object.traverse(node => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
    photoSceneProps.set(id, object);
  }
  selectedPhotoScenePropId = restored[0]?.id || null;
  updatePhotoScenePropEditor();
  return restored.length;
}
function clearPhotoHeldProps() {
  for (const prop of photoHeldProps.values()) {
    prop.parent?.remove(prop);
    disposePhotoPropObject(prop);
  }
  photoHeldProps.clear();
}
function clonePhotoHandPropTemplate() {
  if (!photoHandPropTemplate) throw new Error('Import a GLB prop first.');
  const clone = photoHandPropTemplate.clone(true);
  clone.traverse(node => {
    if (!node.isMesh) return;
    node.geometry = node.geometry.clone();
    node.material = Array.isArray(node.material)
      ? node.material.map(material => material.clone())
      : node.material.clone();
    node.castShadow = true;
    node.receiveShadow = true;
  });
  const bounds = new THREE.Box3().setFromObject(clone);
  if (bounds.isEmpty()) throw new Error('The imported GLB prop has no visible mesh geometry.');
  const size = bounds.getSize(new THREE.Vector3());
  const largest = Math.max(size.x, size.y, size.z);
  if (largest > 0) clone.scale.multiplyScalar(0.18 / largest);
  clone.name = 'Imported_Hand_Prop';
  return clone;
}
let activePhotoFile = null;
let photoCharacterFile = null;
const photoInput = document.querySelector('#character-photo');
const photoPreview = document.querySelector('#photo-source-preview');
const buildPhotoButton = document.querySelector('#build-photo-character');
const photoFramingControls = document.querySelector('#photo-framing-controls');
const photoFacePreviewWrap = document.querySelector('#photo-face-preview-wrap');
const photoFacePreview = document.querySelector('#photo-face-preview');
let photoPreviewBitmap = null;
let photoPreviewUrl = null;
let photoPreviewSequence = 0;
async function decodePhotoForPreview(file, url) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch { /* fall back to HTMLImageElement */ }
  }
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The selected photo could not be decoded.'));
    image.src = url;
  });
}
function updatePhotoFacePreview() {
  if (!photoPreviewBitmap) return;
  renderPhotoFaceCrop(photoPreviewBitmap, photoFacePreview, photoFraming());
  const framing = photoFraming();
  photoFacePreview.dataset.cropX = String(framing.x);
  photoFacePreview.dataset.cropY = String(framing.y);
  photoFacePreview.dataset.cropZoom = String(framing.zoom);
}
const photoFraming = () => ({
  x: Number(document.querySelector('#photo-face-x').value),
  y: Number(document.querySelector('#photo-face-y').value),
  zoom: Number(document.querySelector('#photo-face-zoom').value) / 100
});
for (const [id, output, format] of [
  ['photo-face-x', 'photo-face-x-value', value => value + '%'],
  ['photo-face-y', 'photo-face-y-value', value => value + '%'],
  ['photo-face-zoom', 'photo-face-zoom-value', value => (value / 100).toFixed(2) + '×']
]) {
  document.querySelector('#' + id).addEventListener('input', event => {
    document.querySelector('#' + output).textContent = format(event.target.value);
    updatePhotoFacePreview();
  });
}
document.querySelector('#photo-face-reset').addEventListener('click', () => {
  document.querySelector('#photo-face-x').value = '50';
  document.querySelector('#photo-face-y').value = '13';
  document.querySelector('#photo-face-zoom').value = '135';
  for (const id of ['photo-face-x', 'photo-face-y', 'photo-face-zoom']) {
    document.querySelector('#' + id).dispatchEvent(new Event('input', { bubbles: true }));
  }
});
const photoAiBridgeUrl = 'http://127.0.0.1:4174';
const photoAiGenerateButton = document.querySelector('#ai3d-generate');
const photoAiDownloadButton = document.querySelector('#ai3d-download');
const photoAiBridgeStatus = document.querySelector('#ai3d-bridge-status');
let photoAiBridgeReady = false;
let aiGeneratedBlob = null;
async function checkPhotoAiBridge() {
  try {
    const response = await fetch(photoAiBridgeUrl + '/api/health', { cache: 'no-store' });
    if (!response.ok) throw new Error('Local bridge is not responding');
    const health = await response.json();
    photoAiBridgeReady = Boolean(health.configured);
    photoAiBridgeStatus.textContent = photoAiBridgeReady
      ? 'AI bridge connected · Tripo API key ready'
      : 'Bridge is running, but TRIPO_API_KEY is missing';
    photoAiBridgeStatus.classList.toggle('ready', photoAiBridgeReady);
  } catch {
    photoAiBridgeReady = false;
    photoAiBridgeStatus.textContent = 'AI bridge offline · run start-photo-ai.bat on this PC';
    photoAiBridgeStatus.classList.remove('ready');
  }
  photoAiGenerateButton.disabled = !photoAiBridgeReady || !photoInput.files?.length;
}
checkPhotoAiBridge();
setInterval(checkPhotoAiBridge, 8000);
photoAiDownloadButton.addEventListener('click', () => {
  if (!aiGeneratedBlob) return;
  downloadFile(aiGeneratedBlob, 'photo-ai-character.glb');
});
photoAiGenerateButton.addEventListener('click', async () => {
  const file = photoInput.files?.[0];
  if (!file || !photoAiBridgeReady) return;
  photoAiGenerateButton.disabled = true;
  photoAiGenerateButton.textContent = 'Generating 3D model…';
  photoAiBridgeStatus.textContent = 'Uploading photo · generating geometry · checking and building rig…';
  try {
    let providerFile = file;
    if (file.type === 'image/webp') {
      const bitmap = await decodePhotoForPreview(file, photoPreviewUrl);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('This browser cannot convert WebP photos.');
        context.drawImage(bitmap, 0, 0);
        const pngBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!pngBlob) throw new Error('Could not convert WebP to PNG for the 3D provider.');
        providerFile = new File([pngBlob], file.name.replace(/\.webp$/i, '.png'), { type: 'image/png' });
      } finally {
        bitmap.close?.();
      }
    }
    const form = new FormData();
    form.append('image', providerFile, providerFile.name);
    form.append('kind', document.querySelector('#photo-character-kind').value);
    const response = await fetch(photoAiBridgeUrl + '/api/generate-character', { method: 'POST', body: form });
    if (!response.ok) {
      let message = 'AI 3D generation failed (' + response.status + ')';
      try { message = (await response.json()).error || message; } catch {}
      throw new Error(message);
    }
    aiGeneratedBlob = await response.blob();
    const rigged = response.headers.get('x-character-rigged') === 'true';
    const rigType = response.headers.get('x-character-rig-type') || 'none';
    const credits = response.headers.get('x-character-credits') || 'provider account';
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const modelFile = new File([aiGeneratedBlob], baseName + '-ai.glb', { type: 'model/gltf-binary' });
    await characterManager.loadFiles([modelFile]);
    photoCharacter = null;
    photoCharacterFile = null;
    document.querySelector('#save-photo-character').disabled = true;
    document.querySelector('#export-photo-character').disabled = true;
    document.querySelector('#photo-hand-pose-toolbar').hidden = true;
    document.querySelector('#photo-hand-object-controls').hidden = true;
    document.querySelector('.inspector-title small').textContent = rigged
      ? 'AI 3D character · auto-rigged ' + rigType
      : 'AI 3D character · unrigged mesh';
    photoAiDownloadButton.disabled = false;
    photoAiBridgeStatus.textContent = rigged
      ? '3D model and ' + rigType + ' rig ready · provider credits: ' + credits
      : '3D mesh ready · auto-rig was unavailable for this image';
    photoAiBridgeStatus.classList.add('ready');
    setStatus(rigged ? 'AI character imported · automatic rig ready' : 'AI character imported · mesh has no automatic rig');
  } catch (error) {
    photoAiBridgeStatus.textContent = error.message;
    photoAiBridgeStatus.classList.remove('ready');
    setStatus('AI 3D generation failed: ' + error.message);
  } finally {
    photoAiGenerateButton.textContent = '✧ Generate real 3D + auto-rig';
    photoAiGenerateButton.disabled = !photoAiBridgeReady || !photoInput.files?.length;
  }
});

photoInput.addEventListener('change', async () => {
  const file = photoInput.files?.[0];
  if (!file) return;
  const sequence = ++photoPreviewSequence;
  buildPhotoButton.disabled = true;
  photoAiGenerateButton.disabled = true;
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    photoInput.value = '';
    buildPhotoButton.disabled = true;
    photoAiGenerateButton.disabled = true;
    setStatus('Unsupported image. Choose a PNG, JPG or WebP photo.');
    return;
  }
  if (!file.size || file.size > 18 * 1024 * 1024) {
    activePhotoFile = null;
    photoInput.value = '';
    buildPhotoButton.disabled = true;
    photoAiGenerateButton.disabled = true;
    setStatus('Choose a non-empty photo no larger than 18 MB.');
    return;
  }
  activePhotoFile = file;
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = URL.createObjectURL(file);
  photoPreview.src = photoPreviewUrl;
  photoPreview.hidden = false;
  photoFramingControls.hidden = false;
  photoFacePreviewWrap.hidden = false;
  buildPhotoButton.disabled = true;
  photoAiGenerateButton.disabled = true;
  photoPreviewBitmap?.close?.();
  photoPreviewBitmap = null;
  try {
    const bitmap = await decodePhotoForPreview(file, photoPreviewUrl);
    if (sequence !== photoPreviewSequence) { bitmap.close?.(); return; }
    if (!bitmap.width || !bitmap.height || bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > 32_000_000) {
      bitmap.close?.();
      throw new Error('Photo dimensions exceed the safe 32-megapixel processing limit.');
    }
    photoPreviewBitmap = bitmap;
    updatePhotoFacePreview();
    buildPhotoButton.disabled = false;
    photoAiGenerateButton.disabled = !photoAiBridgeReady;
    setStatus('Photo ready · adjust the face crop, choose a style, then build');
  } catch (error) {
    if (sequence !== photoPreviewSequence) return;
    activePhotoFile = null;
    photoInput.value = '';
    photoPreview.hidden = true;
    photoFacePreviewWrap.hidden = true;
    photoFramingControls.hidden = true;
    buildPhotoButton.disabled = true;
    photoAiGenerateButton.disabled = true;
    setStatus('Could not preview photo: ' + error.message);
  }
});
function applyPhotoCharacter(next, file) {
  clearScenarioActors();
  activeScenario = null;
  scenarioCaptionBeat = null;
  activePhotoFile = file;
  photoCharacterFile = file;
  // Replace the previous character only after the new photo model is valid.
  if (characterManager.isImported) characterManager.clearImported();
  characterRoot.visible = true;
  clearPhotoHeldProps();
  characterRoot.traverse(node => {
    if (!node.isMesh) return;
    node.geometry?.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.filter(Boolean).forEach(item => {
      for (const value of Object.values(item)) if (value?.isTexture) value.dispose();
      item.dispose();
    });
  });
  characterRoot.clear();
  characterRoot.add(next.root);
  Object.keys(animatedParts).forEach(key => delete animatedParts[key]);
  Object.assign(animatedParts, next.parts);
  photoCharacter = next;
  document.querySelector('#photo-hand-pose-toolbar').hidden = next.root.userData.photoCharacter?.kind !== 'human';
  document.querySelector('#photo-hand-object-controls').hidden = next.root.userData.photoCharacter?.kind !== 'human';
  setExpression(currentExpression);
  characterRoot.position.set(0, 0, 0);
  characterRoot.rotation.set(0, 0, 0);
  keyframes = [];
  timelineTime = 0;
  history.clear();
  updateHistoryControls();
  renderKeyframeMarkers();
  updateTimelineUI();
  refreshRigTree();
  document.querySelector('#model-source').textContent = 'Photo character';
  document.querySelector('.inspector-title b').textContent = file.name.replace(/\.[^.]+$/, '');
  document.querySelector('.inspector-title small').textContent = 'Photo-assisted 3D character';
  document.querySelector('.avatar').textContent = '✦';
  document.querySelector('#rig-info').textContent = next.rig.length + ' editable pivots';
  document.querySelector('#clip-count').textContent = 'Procedural';
  document.querySelector('#fur-palette').disabled = false;
  document.querySelector('#fur-roughness').disabled = false;
  document.querySelector('#photo-character-kind').value = next.root.userData.photoCharacter.kind;
  document.querySelector('#photo-character-style').value = next.root.userData.photoCharacter.style;
  document.querySelector('#save-photo-character').disabled = false;
  document.querySelector('#export-photo-character').disabled = false;
  isPlaying = false;
  document.querySelector('#play-toggle').textContent = '▶';
  syncRootControls();
  setStatus('3D character built from photo · ' + next.rig.length + ' editable pivots');
}
const photoPackageInput = document.querySelector('#photo-character-package');
document.querySelector('#open-photo-character').addEventListener('click', () => photoPackageInput.click());
photoPackageInput.addEventListener('change', async () => {
  const packageFile = photoPackageInput.files?.[0];
  if (!packageFile) return;
  try {
    if (packageFile.size > 25 * 1024 * 1024) throw new Error('Character package is larger than 25 MB.');
    const saved = validatePhotoCharacterPackage(JSON.parse(await packageFile.text()));
    const imageBlob = await (await fetch(saved.imageDataUrl)).blob();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(imageBlob.type) || !imageBlob.size || imageBlob.size > 18 * 1024 * 1024) {
      throw new Error('The package photo is invalid or exceeds 18 MB.');
    }
    const imageFile = new File([imageBlob], saved.sourceName || 'character-reference.png', { type: imageBlob.type });
    const next = await buildPhotoCharacter({ file: imageFile, kind: saved.kind, style: saved.style, framing: saved.framing });
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = URL.createObjectURL(imageFile);
    photoPreview.src = photoPreviewUrl;
    photoPreview.hidden = false;
    photoFramingControls.hidden = false;
    const transfer = new DataTransfer();
    transfer.items.add(imageFile);
    photoInput.files = transfer.files;
    activePhotoFile = imageFile;
    photoPreviewBitmap?.close?.();
    photoPreviewBitmap = await decodePhotoForPreview(imageFile, photoPreviewUrl);
    buildPhotoButton.disabled = false;
    photoAiGenerateButton.disabled = !photoAiBridgeReady;
    if (saved.framing) {
      document.querySelector('#photo-face-x').value = String(saved.framing.x ?? 50);
      document.querySelector('#photo-face-y').value = String(saved.framing.y ?? 13);
      document.querySelector('#photo-face-zoom').value = String(Math.round((saved.framing.zoom ?? 1.35) * 100));
      for (const id of ['photo-face-x', 'photo-face-y', 'photo-face-zoom']) document.querySelector('#' + id).dispatchEvent(new Event('input', { bubbles: true }));
    }
    updatePhotoFacePreview();
    applyPhotoCharacter(next, imageFile);
    setStatus('Saved photo character restored · editable rig ready');
  } catch (error) {
    setStatus('Could not open character package: ' + error.message);
  } finally {
    photoPackageInput.value = '';
  }
});
document.querySelector('#export-photo-character').addEventListener('click', async () => {
  if (!photoCharacter) return;
  const button = document.querySelector('#export-photo-character');
  button.disabled = true;
  button.textContent = 'Exporting…';
  try {
    const exporter = new GLTFExporter();
    const glb = await exporter.parseAsync(photoCharacter.root, {
      binary: true,
      onlyVisible: true,
      trs: true
    });
    const blob = new Blob([glb], { type: 'model/gltf-binary' });
    const baseName = (photoCharacter.root.userData.photoCharacter.sourceName || 'photo-character')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9_-]+/gi, '-');
    downloadFile(blob, baseName + '-character.glb');
    setStatus('GLB exported · geometry, face texture and editable rigid-part pivots included');
  } catch (error) {
    console.error(error);
    setStatus('Could not export photo character: ' + error.message);
  } finally {
    button.textContent = 'Export GLB';
    button.disabled = !photoCharacter;
  }
});

document.querySelector('#save-photo-character').addEventListener('click', async () => {
  if (!photoCharacter || !photoCharacterFile) return;
  const meta = photoCharacter.root.userData.photoCharacter;
  let packageData;
  try {
    packageData = {
      format: '3d-cartoon-studio-character',
      version: 2,
      sourceName: meta.sourceName,
      kind: meta.kind,
      style: meta.style,
      imageDataUrl: await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not package the original reference photo.'));
        reader.readAsDataURL(photoCharacterFile);
      }),
      framing: meta.faceCrop || photoFraming()
    };
  } catch (error) {
    setStatus('Could not save character package: ' + error.message);
    return;
  }
  const safeName = (meta.sourceName || 'photo-character').replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-');
  downloadFile(new Blob([JSON.stringify(packageData)], { type: 'application/json' }), safeName + '.3dcs-character.json');
  setStatus('Reusable character package saved · photo and build settings included');
});
buildPhotoButton.addEventListener('click', async () => {
  const file = photoInput.files?.[0];
  if (!file) return;
  buildPhotoButton.disabled = true;
  buildPhotoButton.textContent = 'Building…';
  try {
    const next = await buildPhotoCharacter({
      file,
      kind: document.querySelector('#photo-character-kind').value,
      style: document.querySelector('#photo-character-style').value,
      framing: photoFraming()
    });
    applyPhotoCharacter(next, file);
  } catch (error) {
    console.error(error);
    setStatus('Photo character build failed: ' + error.message);
  } finally {
    buildPhotoButton.disabled = !activePhotoFile || !photoPreviewBitmap;
    buildPhotoButton.textContent = '✦ Build 3D character';
  }
});

const jointControls = {
  x: document.querySelector('#joint-x'),
  y: document.querySelector('#joint-y'),
  z: document.querySelector('#joint-z')
};
const jointOutputs = {
  x: document.querySelector('#joint-x-value'),
  y: document.querySelector('#joint-y-value'),
  z: document.querySelector('#joint-z-value')
};
function rigNodes() {
  const nodes = [];
  if (characterManager.isImported && characterManager.object) {
    characterManager.object.traverse(node => { if (node.isBone) nodes.push(node); });
    return nodes;
  }
  characterRoot.traverse(node => {
    if (node.isGroup && (node.userData.isEditablePivot || /Torso_Rig|Head_Rig|Left_Shoulder|Right_Shoulder|Left_Elbow|Right_Elbow|Left_Hip|Right_Hip|Left_Knee|Right_Knee|Left_Ankle|Right_Ankle|Left_Toe|Right_Toe/.test(node.name))) nodes.push(node);
  });
  return nodes;
}
function jointRotationLimit(node, axis) {
  const name = (node?.name || '').toLowerCase();
  if (name.includes('finger') || name.includes('thumb')) return axis === 'x' ? [-15, 110] : [-75, 75];
  if (name.includes('toe') || name.includes('ankle')) return axis === 'x' ? [-55, 55] : [-45, 45];
  if (name.includes('knee') || name.includes('elbow')) return axis === 'x' ? [-10, 125] : [-45, 45];
  return [-90, 90];
}
function showJoint(node, attachTransform = true) {
  selectedJoint = node;
  document.querySelector('#joint-name').textContent = node.name || 'Unnamed joint';
  ['x', 'y', 'z'].forEach(axis => {
    const [min, max] = jointRotationLimit(node, axis);
    jointControls[axis].min = String(min);
    jointControls[axis].max = String(max);
    const degrees = THREE.MathUtils.radToDeg(node.rotation[axis]);
    jointControls[axis].value = String(Math.round(THREE.MathUtils.clamp(degrees, min, max)));
    jointOutputs[axis].textContent = `${Math.round(degrees)}°`;
  });
  document.querySelectorAll('[data-joint]').forEach(button => button.classList.toggle('selected', button.dataset.joint === node.uuid));
  const treeItem = document.querySelector('[data-joint="' + node.uuid + '"]');
  treeItem?.scrollIntoView?.({ block: 'nearest' });
  if (attachTransform) {
    propTransformControls.setMode('rotate');
    propTransformControls.attach(node);
    activeTransformTarget = 'joint';
    propTransformHelper.visible = true;
    syncJointTransformOptions();
  }
}
function refreshRigTree() {
  const tree = document.querySelector('#rig-tree');
  const nodes = rigNodes();
  tree.replaceChildren();
  document.querySelector('#rig-kind').textContent = characterManager.isImported ? 'SKELETAL BONES' : 'PROCEDURAL PIVOTS';
  nodes.forEach((node, index) => {
    if (!node.userData.editorBaseRotation) node.userData.editorBaseRotation = node.rotation.clone();
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rig-node';
    button.dataset.joint = node.uuid;
    button.setAttribute('role', 'treeitem');
    button.style.setProperty('--depth', String(Math.min(nodeDepth(node), 4)));
    const glyph = document.createElement('span');
    glyph.className = 'rig-node-glyph';
    glyph.textContent = characterManager.isImported ? '◇' : '⌁';
    const name = document.createElement('span');
    name.textContent = node.name || `Joint ${index + 1}`;
    button.append(glyph, name);
    button.addEventListener('click', () => showJoint(node));
    tree.append(button);
  });
  if (nodes.length) showJoint(nodes[0], !captureMode);
  else {
    document.querySelector('#joint-name').textContent = 'No joints found';
    selectedJoint = null;
  }
}
function nodeDepth(node) {
  let depth = 0;
  for (let parent = node.parent; parent && parent !== characterRoot && parent !== characterManager.object; parent = parent.parent) depth += 1;
  return depth;
}
function resetSelectedJoint() {
  if (!selectedJoint) return;
  checkpointHistory();
  const base = selectedJoint.userData.editorBaseRotation;
  if (base) selectedJoint.rotation.copy(base);
  else selectedJoint.rotation.set(0, 0, 0);
  showJoint(selectedJoint);
  if (autoKeyEnabled) recordKeyframeAtCurrentTime();
}
function mirrorSelectedJointPose() {
  if (!selectedJoint) return;
  const name = selectedJoint.name || '';
  const oppositeName = name.includes('Left_') ? name.replace('Left_', 'Right_') : name.includes('Right_') ? name.replace('Right_', 'Left_') : null;
  if (!oppositeName) {
    setStatus('This joint has no named opposite-side partner');
    return;
  }
  const counterpart = rigNodes().find(node => node.name === oppositeName);
  if (!counterpart) {
    setStatus('Opposite joint not found: ' + oppositeName);
    return;
  }
  checkpointHistory();
  const jointName = selectedJoint.name || '';
  const isFingerBase = /_(Little|Ring|Middle|Index)_Finger_Base$/.test(jointName);
  const isFingerTip = /_(Little|Ring|Middle|Index)_Finger_Tip$/.test(jointName);
  const mirrored = isFingerBase
    ? [selectedJoint.rotation.x, -selectedJoint.rotation.y, selectedJoint.rotation.z]
    : isFingerTip
      ? [selectedJoint.rotation.x, selectedJoint.rotation.y, selectedJoint.rotation.z]
      : [selectedJoint.rotation.x, -selectedJoint.rotation.y, -selectedJoint.rotation.z];
  counterpart.rotation.set(...mirrored, counterpart.rotation.order);
  showJoint(counterpart);
  if (autoKeyEnabled) recordKeyframeAtCurrentTime();
  setStatus('Mirrored pose to ' + oppositeName);
}
Object.entries(jointControls).forEach(([axis, input]) => {
  input.addEventListener('input', () => {
    if (!selectedJoint) return;
    isPlaying = false;
    document.querySelector('#play-toggle').textContent = '▶';
    checkpointHistory();
    const [min, max] = jointRotationLimit(selectedJoint, axis);
    const degrees = THREE.MathUtils.clamp(Number(input.value), min, max);
    selectedJoint.rotation[axis] = THREE.MathUtils.degToRad(degrees);
    input.value = String(Math.round(degrees));
    jointOutputs[axis].textContent = `${Math.round(degrees)}°`;
    if (autoKeyEnabled) recordKeyframeAtCurrentTime();
  });
});
document.querySelector('#reset-joint').addEventListener('click', resetSelectedJoint);
document.querySelector('#mirror-joint').addEventListener('click', mirrorSelectedJointPose);
let jointSnapEnabled = false;
let jointLocalSpace = true;
function syncJointTransformOptions() {
  propTransformControls.setMode('rotate');
  propTransformControls.setRotationSnap(jointSnapEnabled ? THREE.MathUtils.degToRad(5) : null);
  propTransformControls.setSpace(jointLocalSpace ? 'local' : 'world');
  const snap = document.querySelector('#joint-snap');
  const space = document.querySelector('#joint-space');
  snap.classList.toggle('active', jointSnapEnabled);
  snap.textContent = jointSnapEnabled ? '5° snap on' : '5° snap off';
  snap.setAttribute('aria-pressed', String(jointSnapEnabled));
  space.textContent = jointLocalSpace ? 'Local axes' : 'World axes';
  space.setAttribute('aria-pressed', String(jointLocalSpace));
}
document.querySelector('#joint-snap').addEventListener('click', () => {
  jointSnapEnabled = !jointSnapEnabled;
  syncJointTransformOptions();
});
document.querySelector('#joint-space').addEventListener('click', () => {
  jointLocalSpace = !jointLocalSpace;
  syncJointTransformOptions();
});
syncJointTransformOptions();

document.querySelectorAll('[data-hand-pose]').forEach(button => {
  button.addEventListener('click', async () => {
    if (!photoCharacter || photoCharacter.root.userData.photoCharacter?.kind !== 'human') return;
    const targetCharacter = photoCharacter;
    const poseName = button.dataset.handPose;
    checkpointHistory();
    isPlaying = false;
    document.querySelector('#play-toggle').textContent = '▶';
    const changed = await transitionPhotoHandPose(targetCharacter.root, poseName, 'both', 190);
    if (!changed || photoCharacter !== targetCharacter) return;
    document.querySelectorAll('[data-hand-pose]').forEach(item => item.classList.toggle('active', item === button));
    const firstFinger = targetCharacter.root.getObjectByName('Right_Index_Finger_Base');
    if (firstFinger) showJoint(firstFinger);
    if (autoKeyEnabled) recordKeyframeAtCurrentTime();
    setStatus(`Hand pose: ${poseName} · ${changed} editable finger joints updated`);
  });
});

const handSideSelect = document.querySelector('#photo-hand-side');
const photoHandPropInput = document.querySelector('#photo-hand-prop-file');
const photoHandPropStatus = document.querySelector('#photo-hand-prop-status');
document.querySelector('#photo-scene-prop-select').addEventListener('change', event => {
  selectedPhotoScenePropId = event.target.value;
  const selected = photoSceneProps.get(selectedPhotoScenePropId);
  if (selected) {
    propTransformControls.attach(selected);
    activeTransformTarget = 'prop';
    propTransformHelper.visible = true;
    setScenePropTransformMode('translate');
    syncScenePropTransformOptions();
  }
  syncPhotoScenePropControls();
});
const scenePropModeButtons = {
  translate: document.querySelector('#scene-prop-move'),
  rotate: document.querySelector('#scene-prop-rotate'),
  scale: document.querySelector('#scene-prop-scale')
};
function setScenePropTransformMode(mode) {
  if (!Object.hasOwn(scenePropModeButtons, mode)) return;
  propTransformControls.setMode(mode);
  Object.entries(scenePropModeButtons).forEach(([candidate, control]) => {
    const active = candidate === mode;
    control.classList.toggle('active', active);
    control.setAttribute('aria-pressed', String(active));
  });
}
Object.entries(scenePropModeButtons).forEach(([mode, button]) => {
  button.addEventListener('click', () => setScenePropTransformMode(mode));
});
let scenePropSnapEnabled = false;
let scenePropLocalSpace = false;
const snapButton = document.querySelector('#scene-prop-snap');
const spaceButton = document.querySelector('#scene-prop-space');
function syncScenePropTransformOptions() {
  propTransformControls.setTranslationSnap(scenePropSnapEnabled ? 0.1 : null);
  propTransformControls.setRotationSnap(scenePropSnapEnabled ? THREE.MathUtils.degToRad(15) : null);
  propTransformControls.setScaleSnap(scenePropSnapEnabled ? 0.1 : null);
  propTransformControls.setSpace(scenePropLocalSpace ? 'local' : 'world');
  snapButton.classList.toggle('active', scenePropSnapEnabled);
  snapButton.textContent = scenePropSnapEnabled ? 'Snap on' : 'Snap off';
  snapButton.setAttribute('aria-pressed', String(scenePropSnapEnabled));
  spaceButton.textContent = scenePropLocalSpace ? 'Local axes' : 'World axes';
  spaceButton.setAttribute('aria-pressed', String(scenePropLocalSpace));
}
snapButton.addEventListener('click', () => {
  scenePropSnapEnabled = !scenePropSnapEnabled;
  syncScenePropTransformOptions();
});
spaceButton.addEventListener('click', () => {
  scenePropLocalSpace = !scenePropLocalSpace;
  syncScenePropTransformOptions();
});
syncScenePropTransformOptions();
function updateSelectedPhotoScenePropFromControls() {
  const object = photoSceneProps.get(selectedPhotoScenePropId);
  if (!object) return;
  ['x', 'y', 'z'].forEach((axis, index) => {
    const value = Number(document.querySelector('#scene-prop-' + axis).value);
    if (Number.isFinite(value)) object.position.setComponent(index, value);
  });
  const yaw = Number(document.querySelector('#scene-prop-yaw').value);
  if (Number.isFinite(yaw)) object.rotation.y = THREE.MathUtils.degToRad(yaw);
  if (autoKeyEnabled) recordKeyframeAtCurrentTime();
}
['x', 'y', 'z', 'yaw'].forEach(axis => {
  document.querySelector('#scene-prop-' + axis).addEventListener('change', () => {
    checkpointHistory();
    updateSelectedPhotoScenePropFromControls();
  });
});
document.querySelector('#remove-scene-prop').addEventListener('click', () => {
  const object = photoSceneProps.get(selectedPhotoScenePropId);
  if (!object) return;
  checkpointHistory();
  object.parent?.remove(object);
  disposePhotoPropObject(object);
  photoSceneProps.delete(selectedPhotoScenePropId);
  selectedPhotoScenePropId = null;
  updatePhotoScenePropEditor();
  setStatus('Released scene prop removed');
});
document.querySelector('#import-photo-hand-prop').addEventListener('click', () => photoHandPropInput.click());
photoHandPropInput.addEventListener('change', async () => {
  const file = photoHandPropInput.files?.[0];
  if (!file) return;
  if (!file.name.toLowerCase().endsWith('.glb')) {
    setStatus('Custom hand props currently accept binary .glb files');
    photoHandPropInput.value = '';
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    setStatus('Hand prop is larger than 20 MB; choose a lighter GLB');
    photoHandPropInput.value = '';
    return;
  }
  try {
    const gltf = await photoHandPropLoader.parseAsync(await file.arrayBuffer(), '');
    const nextTemplate = gltf.scene;
    if (!nextTemplate) throw new Error('The GLB file does not contain a scene.');
    const bounds = new THREE.Box3().setFromObject(nextTemplate);
    if (bounds.isEmpty()) throw new Error('The GLB file contains no visible mesh geometry.');
    if (photoHandPropTemplate) disposePhotoPropObject(photoHandPropTemplate);
    photoHandPropTemplate = nextTemplate;
    photoHandPropStatus.textContent = file.name + ' · ready to hold';
    setStatus('Custom prop loaded · select a hand and press Hold imported');
  } catch (error) {
    console.error(error);
    setStatus('Could not load hand prop: ' + error.message);
  } finally {
    photoHandPropInput.value = '';
  }
});
document.querySelectorAll('[data-hold-prop]').forEach(button => {
  button.addEventListener('click', async () => {
    if (!photoCharacter || photoCharacter.root.userData.photoCharacter?.kind !== 'human') return;
    const targetCharacter = photoCharacter;
    const side = handSideSelect.value;
    const oldProp = photoHeldProps.get(side);
    if (oldProp) {
      oldProp.parent?.remove(oldProp);
      disposePhotoPropObject(oldProp);
      photoHeldProps.delete(side);
    }
    let prop;
    if (button.dataset.holdProp === 'custom') {
      try { prop = clonePhotoHandPropTemplate(); }
      catch (error) { setStatus(error.message); return; }
    } else {
      const geometry = button.dataset.holdProp === 'ball'
        ? new THREE.SphereGeometry(0.075, 20, 14)
        : new THREE.BoxGeometry(0.12, 0.12, 0.12);
      const material = new THREE.MeshStandardMaterial({
        color: button.dataset.holdProp === 'ball' ? 0xf0b85b : 0x78a9e8,
        roughness: 0.58,
        metalness: 0.04
      });
      prop = new THREE.Mesh(geometry, material);
      prop.name = button.dataset.holdProp === 'ball' ? 'Held_Test_Ball' : 'Held_Test_Cube';
    }
    prop.castShadow = true;
    prop.receiveShadow = true;
    scene.add(prop);
    try {
      const wrist = attachPhotoHandObject(targetCharacter.root, prop, side, { centerAt: [0, -0.12, 0.14] });
      prop.rotation.set(0, 0, 0);
      photoHeldProps.set(side, prop);
      checkpointHistory();
      isPlaying = false;
      document.querySelector('#play-toggle').textContent = '▶';
      const result = await transitionPhotoHandGrip(targetCharacter.root, prop, side, 210);
      if (photoCharacter !== targetCharacter) return;
      document.querySelectorAll('[data-hold-prop]').forEach(item => item.classList.toggle('active', item === button));
      const indexFinger = targetCharacter.root.getObjectByName((side === 'left' ? 'Left' : 'Right') + '_Index_Finger_Base');
      if (indexFinger) showJoint(indexFinger);
      if (autoKeyEnabled) recordKeyframeAtCurrentTime();
      if (button.dataset.holdProp === 'custom') photoHandPropStatus.textContent = 'Custom prop held in ' + side + ' hand';
      setStatus(`Held ${button.dataset.holdProp} in ${side} hand · prop follows wrist · ${result.changed} finger joints adjusted`);
    } catch (error) {
      prop.parent?.remove(prop);
      prop.geometry.dispose();
      prop.material.dispose();
      photoHeldProps.delete(side);
      setStatus('Could not hold prop: ' + error.message);
    }
  });
});
document.querySelector('#release-held-prop').addEventListener('click', async () => {
  if (!photoCharacter) return;
  const targetCharacter = photoCharacter;
  const side = handSideSelect.value;
  const prop = photoHeldProps.get(side);
  if (!prop) {
    setStatus(`No prop is held in the ${side} hand`);
    return;
  }
  releasePhotoHandObject(prop, scene);
  photoHeldProps.delete(side);
  const scenePropId = THREE.MathUtils.generateUUID();
  prop.userData.photoScenePropId = scenePropId;
  prop.name = prop.name || 'Released ' + side + ' hand prop';
  photoSceneProps.set(scenePropId, prop);
  selectedPhotoScenePropId = scenePropId;
  updatePhotoScenePropEditor();
  await transitionPhotoHandPose(targetCharacter.root, 'open', side, 180);
  if (photoCharacter !== targetCharacter) return;
  if (autoKeyEnabled) recordKeyframeAtCurrentTime();
  else recordPhotoScenePropKeyframeAtCurrentTime();
  setStatus(`Released prop from ${side} hand · select it below, adjust position, then add timeline keys`);
});

const timelineScrubber = document.querySelector('#timeline-scrubber');
const keyframeMarkers = document.querySelector('#keyframe-markers');
const keyframeCount = document.querySelector('#keyframe-count');
const addKeyframeButton = document.querySelector('#add-keyframe');
const deleteKeyframeButton = document.querySelector('#delete-keyframe');
const rootControls = {
  x: document.querySelector('#root-x'),
  z: document.querySelector('#root-z'),
  yaw: document.querySelector('#root-yaw')
};
const rootOutputs = {
  x: document.querySelector('#root-x-value'),
  z: document.querySelector('#root-z-value'),
  yaw: document.querySelector('#root-yaw-value')
};
function actorRoot() { return characterManager.root; }
function readRootTransform() {
  const root = actorRoot();
  return { position: [root.position.x - characterManager.basePosition.x, root.position.y - characterManager.basePosition.y, root.position.z - characterManager.basePosition.z], yaw: root.rotation.y - characterManager.baseYaw };
}
function syncRootControls() {
  const root = actorRoot();
  rootControls.x.value = String(Math.round((root.position.x - characterManager.basePosition.x) * 100) / 100);
  rootControls.z.value = String(Math.round((root.position.z - characterManager.basePosition.z) * 100) / 100);
  rootControls.yaw.value = String(Math.round(THREE.MathUtils.radToDeg(root.rotation.y - characterManager.baseYaw)));
  rootOutputs.x.textContent = Number(rootControls.x.value).toFixed(2);
  rootOutputs.z.textContent = Number(rootControls.z.value).toFixed(2);
  rootOutputs.yaw.textContent = rootControls.yaw.value + '°';
}
Object.entries(rootControls).forEach(([axis, input]) => {
  input.addEventListener('input', () => {
    checkpointHistory();
    isPlaying = false;
    document.querySelector('#play-toggle').textContent = '▶';
    if (axis === 'x' || axis === 'z') actorRoot().position[axis] = characterManager.basePosition[axis] + Number(input.value);
    else actorRoot().rotation.y = characterManager.baseYaw + THREE.MathUtils.degToRad(Number(input.value));
    resetWalkRootMotion();
    syncRootControls();
    if (autoKeyEnabled) recordKeyframeAtCurrentTime();
  });
});
document.querySelector('#reset-root').addEventListener('click', () => {
  checkpointHistory();
  actorRoot().position.copy(characterManager.basePosition);
  actorRoot().rotation.y = characterManager.baseYaw;
  resetWalkRootMotion();
  syncRootControls();
  if (autoKeyEnabled) recordKeyframeAtCurrentTime();
  setStatus('Character root transform reset');
});
syncRootControls();

function capturePose() {
  const pose = {};
  rigNodes().forEach(node => { pose[node.uuid] = [node.rotation.x, node.rotation.y, node.rotation.z]; });
  return pose;
}
function selectedKeyframe() {
  return keyframes.find(frame => Math.abs(frame.time - timelineTime) < 0.025) || null;
}
function updateDeleteKeyframeState() {
  deleteKeyframeButton.disabled = !selectedKeyframe();
}
function updateInterpolationControl() {
  const control = document.querySelector('#interpolation-mode');
  const frame = selectedKeyframe();
  control.disabled = !frame;
  control.value = frame?.interpolation || 'linear';
}
function updateTimelineUI() {
  timelineScrubber.value = String(timelineTime);
  document.querySelector('#timecode').textContent = new Date(timelineTime * 1000).toISOString().slice(11, 19);
  document.querySelector('#playhead').style.left = ((timelineTime / timelineDuration) * 100) + '%';
  updateDeleteKeyframeState();
  updateInterpolationControl();
}
function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function photoPropToDataUrl(prop) {
  const exporter = new GLTFExporter();
  const binary = await exporter.parseAsync(prop, { binary: true });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not package a held prop.'));
    reader.readAsDataURL(new Blob([binary], { type: 'model/gltf-binary' }));
  });
}
async function serializePhotoHeldProps() {
  const saved = [];
  for (const [side, prop] of [...photoHeldProps.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    saved.push({ side, glbDataUrl: await photoPropToDataUrl(prop) });
  }
  return saved;
}
async function restorePhotoHeldProps(savedProps = []) {
  clearPhotoHeldProps();
  if (!Array.isArray(savedProps) || savedProps.length > 2) throw new Error('The saved hand-prop list is invalid.');
  if (!savedProps.length) return 0;
  if (!photoCharacter || photoCharacter.root.userData.photoCharacter?.kind !== 'human') {
    throw new Error('Load the matching photo-built human character before restoring its held props.');
  }
  const restored = [];
  for (const item of savedProps) {
    if (!item || !['left', 'right'].includes(item.side) ||
        typeof item.glbDataUrl !== 'string' ||
        !item.glbDataUrl.startsWith('data:model/gltf-binary;base64,') ||
        item.glbDataUrl.length > 28 * 1024 * 1024 ||
        restored.some(prop => prop.side === item.side)) {
      throw new Error('A saved hand prop is invalid or too large.');
    }
    const encoded = item.glbDataUrl.slice(item.glbDataUrl.indexOf(',') + 1);
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
    const gltf = await photoHandPropLoader.parseAsync(bytes.buffer, '');
    if (!gltf.scene || new THREE.Box3().setFromObject(gltf.scene).isEmpty()) {
      throw new Error('A saved hand prop contains no visible geometry.');
    }
    restored.push({ side: item.side, object: gltf.scene });
  }
  for (const { side, object } of restored) {
    const wrist = photoCharacter.root.getObjectByName(side === 'left' ? 'Left_Wrist' : 'Right_Wrist');
    if (!wrist) throw new Error('The matching character wrist is missing.');
    wrist.add(object);
    object.userData.photoHandGripSide = side;
    object.traverse(node => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
    photoHeldProps.set(side, object);
  }
  return restored.length;
}
async function saveProject() {
  const nodes = rigNodes();
  let photoHandProps;
  try {
    photoHandProps = await serializePhotoHeldProps();
  } catch (error) {
    setStatus('Could not save held props: ' + error.message);
    return;
  }
  const project = {
    format: '3d-cartoon-studio-project',
    version: 1,
    savedAt: new Date().toISOString(),
    duration: timelineDuration,
    rigNames: nodes.map(node => node.name || ''),
    keyframes: keyframes.map(frame => ({
      time: frame.time,
      interpolation: frame.interpolation || 'linear',
      pose: nodes.map(node => frame.pose[node.uuid] || [node.rotation.x, node.rotation.y, node.rotation.z]),
      root: frame.root || readRootTransform(),
      props: frame.props || {}
    })),
    timelineTime,
    camera: { position: camera.position.toArray(), target: controls.target.toArray() },
    quality,
    action: currentAction,
    expression: document.querySelector('[data-expression].active')?.dataset.expression || 'neutral',
    autoKeyEnabled,
    stage: stageController.getState(),
    characterSource: document.querySelector('#model-source').textContent,
    scenario: activeScenario,
    scenarioCameraDirector: document.querySelector('#scenario-camera-director').checked,
    scenarioActorAssets: Object.fromEntries(scenarioActorAssetFiles),
    photoHandProps,
    photoSceneProps: await serializePhotoSceneProps()
  };
  downloadFile(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }), 'cartoon-studio-project.json');
  setStatus('Project saved · ' + keyframes.length + ' keyframes');
}
async function loadProject(project) {
  if (!project || project.format !== '3d-cartoon-studio-project' || project.version !== 1) {
    throw new Error('Unsupported or invalid project file');
  }
  const nodes = rigNodes();
  const savedNames = project.rigNames || [];
  const currentNames = nodes.map(node => node.name || '');
  if (savedNames.length !== currentNames.length || savedNames.some((name, index) => name !== currentNames[index])) {
    throw new Error('The project rig does not match the currently loaded character');
  }
  const restored = (project.keyframes || []).map(frame => {
    if (!Number.isFinite(frame.time) || !Array.isArray(frame.pose) || frame.pose.length !== nodes.length) {
      throw new Error('A keyframe in this project is malformed');
    }
    const pose = {};
    nodes.forEach((node, index) => {
      const rotation = frame.pose[index];
      if (!Array.isArray(rotation) || rotation.length !== 3 || !rotation.every(Number.isFinite)) {
        throw new Error('A keyframe contains invalid joint rotation data');
      }
      pose[node.uuid] = rotation;
    });
    const interpolation = ['linear', 'smooth', 'ease-in', 'ease-out', 'hold'].includes(frame.interpolation) ? frame.interpolation : 'linear';
    const root = frame.root && Array.isArray(frame.root.position) && frame.root.position.length === 3 && frame.root.position.every(Number.isFinite) && Number.isFinite(frame.root.yaw) ? { position: frame.root.position, yaw: frame.root.yaw } : readRootTransform();
    const props = frame.props && typeof frame.props === 'object' ? frame.props : {};
    return { time: THREE.MathUtils.clamp(frame.time, 0, timelineDuration), pose, root, props, interpolation };
  }).sort((a, b) => a.time - b.time);
  clearScenarioActors();
  keyframes = restored;
  const restoredSceneProps = await restorePhotoSceneProps(project.photoSceneProps || []);
  timelineTime = THREE.MathUtils.clamp(Number(project.timelineTime) || 0, 0, timelineDuration);
  renderKeyframeMarkers();
  if (project.camera?.position?.length === 3 && project.camera?.target?.length === 3) {
    camera.position.fromArray(project.camera.position);
    controls.target.fromArray(project.camera.target);
    controls.update();
  }
  if (['low', 'balanced', 'high'].includes(project.quality)) setQuality(project.quality);
  if (['idle', 'walk'].includes(project.action)) {
    currentAction = project.action;
    document.querySelectorAll('[data-action]').forEach(button => button.classList.toggle('active', button.dataset.action === currentAction));
  }
  if (Object.hasOwn(expressions, project.expression)) setExpression(project.expression);
  if (project.stage && typeof project.stage === 'object') stageController.applyState(project.stage);
  activeScenario = project.scenario?.beats?.length ? project.scenario : null;
  if (typeof project.scenarioCameraDirector === 'boolean') document.querySelector('#scenario-camera-director').checked = project.scenarioCameraDirector;
  scenarioCameraShots = activeScenario ? compileScenarioCameraShots(activeScenario, activeScenario.actors || []) : [];
  for (const [actor, root] of scenarioActorAssets) {
    if (project.scenarioActorAssets?.[actor] !== scenarioActorAssetFiles.get(actor)) {
      disposeScenarioActorAsset(root);
      scenarioActorAssets.delete(actor);
      scenarioActorAssetFiles.delete(actor);
    }
  }
  scenarioActorAssetRequirements.clear();
  for (const [actor, fileName] of Object.entries(project.scenarioActorAssets || {})) {
    if (typeof fileName === 'string' && fileName) scenarioActorAssetRequirements.set(actor, fileName);
  }
  if (activeScenario) {
    document.querySelector('#scenario-script').value = activeScenario.source || '';
    document.querySelector('#scenario-summary').textContent = activeScenario.beats.length + ' scene beats restored · ' + (activeScenario.actors?.length || 0) + ' character roles';
  } else {
    document.querySelector('#scenario-summary').textContent = 'No scenario loaded';
    document.querySelector('#scenario-script').value = '';
  }
  renderScenarioActorAssetInputs();
  scenarioCaptionBeat = null;
  autoKeyEnabled = Boolean(project.autoKeyEnabled);
  document.querySelector('#auto-key').checked = autoKeyEnabled;
  isPlaying = false;
  document.querySelector('#play-toggle').textContent = '▶';
  applyPoseAt(timelineTime);
  let restoredPhotoProps = 0;
  if (Array.isArray(project.photoHandProps) && project.photoHandProps.length) {
    restoredPhotoProps = await restorePhotoHeldProps(project.photoHandProps);
  } else {
    clearPhotoHeldProps();
  }
  updateTimelineUI();
  if (activeScenario?.actors?.length > 1) {
    const missingRoleAssets = [...scenarioActorAssetRequirements].filter(([actor]) => !scenarioActorAssets.has(actor));
    if (missingRoleAssets.length) {
      setStatus('Project opened · reselect custom GLB models for: ' + missingRoleAssets.map(([actor]) => actor).join(', ') + ' · then generate scenario');
      return;
    }
    const restoredTime = timelineTime;
    document.querySelector('#scenario-generate').click();
    if (scenarioActorInstances.length) {
      timelineTime = restoredTime;
      isPlaying = false;
      document.querySelector('#play-toggle').textContent = '▶';
      applyPoseAt(timelineTime);
      updateTimelineUI();
      setStatus('Project opened · ' + scenarioActorInstances.length + ' independent scenario characters restored');
      return;
    }
    isPlaying = false;
    document.querySelector('#play-toggle').textContent = '▶';
    setStatus('Project opened · multi-character scene needs scenario regeneration');
    return;
  }
  setStatus('Project opened · ' + keyframes.length + ' keyframes' + (restoredPhotoProps ? ' · ' + restoredPhotoProps + ' held prop(s) restored' : '') + (restoredSceneProps ? ' · ' + restoredSceneProps + ' scene prop(s) restored' : ''));
}
document.querySelector('#save-project').addEventListener('click', saveProject);
document.querySelector('#open-project').addEventListener('click', () => document.querySelector('#project-file').click());
document.querySelector('#project-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    await loadProject(JSON.parse(await file.text()));
  } catch (error) {
    console.error(error);
    setStatus('Could not open project: ' + error.message);
  } finally {
    event.target.value = '';
  }
});
function stopVideoRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
  isPlaying = false;
  document.querySelector('#play-toggle').textContent = '▶';
  document.querySelector('#record-video').textContent = 'Record video';
}
document.querySelector('#record-video').addEventListener('click', () => {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    stopVideoRecording();
    return;
  }
  if (!renderer.domElement.captureStream || typeof MediaRecorder === 'undefined') {
    setStatus('Video recording is not supported by this browser');
    return;
  }
  const stream = renderer.domElement.captureStream(30);
  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => MediaRecorder.isTypeSupported(type));
  if (!mimeType) {
    stream.getTracks().forEach(track => track.stop());
    setStatus('No supported WebM video encoder was found');
    return;
  }
  recordedChunks = [];
  try {
    mediaRecorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 });
    mediaRecorder.addEventListener('dataavailable', event => {
      if (event.data && event.data.size) recordedChunks.push(event.data);
    });
    mediaRecorder.addEventListener('stop', () => {
      const video = new Blob(recordedChunks, { type: mimeType });
      stream.getTracks().forEach(track => track.stop());
      if (video.size) {
        downloadFile(video, 'cartoon-studio-animation.webm');
        setStatus('Animation video exported · ' + (video.size / 1048576).toFixed(2) + ' MB');
      } else {
        setStatus('Video export failed · no frames were captured');
      }
      mediaRecorder = null;
      document.querySelector('#record-video').textContent = 'Record video';
    });
    mediaRecorder.start(100);
    isPlaying = true;
    document.querySelector('#play-toggle').textContent = 'Ⅱ';
    document.querySelector('#record-video').textContent = 'Stop recording';
    setStatus('Recording animation · WebM · 30 FPS');
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    mediaRecorder = null;
    setStatus('Could not start video recording: ' + error.message);
  }
});
document.querySelector('#snapshot-render').addEventListener('click', () => {
  renderer.domElement.toBlob(blob => {
    if (!blob) { setStatus('Snapshot failed · browser could not encode the viewport'); return; }
    downloadFile(blob, 'cartoon-studio-render.png');
    setStatus('Viewport snapshot saved as PNG');
  }, 'image/png');
});
function renderKeyframeMarkers() {
  keyframeMarkers.replaceChildren();
  keyframes.forEach((frame, index) => {
    const marker = document.createElement('button');
    marker.type = 'button';
    marker.className = 'keyframe-marker key-' + (frame.interpolation || 'linear');
    marker.style.left = ((frame.time / timelineDuration) * 100) + '%';
    marker.title = 'Keyframe ' + (index + 1) + ' · ' + frame.time.toFixed(2) + 's';
    marker.setAttribute('aria-label', marker.title);
    marker.addEventListener('click', event => {
      event.stopPropagation();
      isPlaying = false;
      timelineTime = frame.time;
      document.querySelector('#play-toggle').textContent = '▶';
      applyPoseAt(timelineTime);
      updateTimelineUI();
      setStatus('Selected keyframe at ' + timelineTime.toFixed(2) + 's');
    });
    keyframeMarkers.append(marker);
  });
  keyframeCount.textContent = keyframes.length + (keyframes.length === 1 ? ' key' : ' keys');
  updateDeleteKeyframeState();
}
function recordKeyframeAtCurrentTime() {
  const time = Math.round(timelineTime * 100) / 100;
  const existing = keyframes.find(frame => Math.abs(frame.time - time) < 0.025);
  const frame = { time, pose: capturePose(), root: readRootTransform(), props: capturePhotoScenePropPose(), interpolation: existing?.interpolation || 'linear' };
  if (existing) Object.assign(existing, frame); else keyframes.push(frame);
  keyframes.sort((a, b) => a.time - b.time);
  renderKeyframeMarkers();
  updateTimelineUI();
  return frame;
}
function recordPhotoScenePropKeyframeAtCurrentTime() {
  const time = Math.round(timelineTime * 100) / 100;
  const existing = keyframes.find(frame => Math.abs(frame.time - time) < 0.025);
  if (existing) existing.props = capturePhotoScenePropPose();
  else keyframes.push({
    time,
    pose: capturePose(),
    root: readRootTransform(),
    props: capturePhotoScenePropPose(),
    interpolation: 'linear'
  });
  keyframes.sort((left, right) => left.time - right.time);
  renderKeyframeMarkers();
  updateTimelineUI();
}
function addKeyframe() {
  checkpointHistory();
  const frame = recordKeyframeAtCurrentTime();
  setStatus('Pose recorded at ' + frame.time.toFixed(2) + 's · ' + Object.keys(frame.pose).length + ' joints');
}
function deleteKeyframe() {
  const index = keyframes.findIndex(frame => Math.abs(frame.time - timelineTime) < 0.025);
  if (index < 0) return;
  checkpointHistory();
  keyframes.splice(index, 1);
  renderKeyframeMarkers();
  setStatus('Keyframe removed');
}
function applyPoseAt(time) {
  if (!keyframes.length) return;
  const nodes = rigNodes();
  const before = [...keyframes].reverse().find(frame => frame.time <= time) || keyframes[0];
  const after = keyframes.find(frame => frame.time >= time) || keyframes[keyframes.length - 1];
  const span = after.time - before.time;
  let alpha = span > 0 ? THREE.MathUtils.clamp((time - before.time) / span, 0, 1) : 0;
  switch (before.interpolation || 'linear') {
    case 'smooth': alpha = alpha * alpha * (3 - 2 * alpha); break;
    case 'ease-in': alpha = alpha * alpha; break;
    case 'ease-out': alpha = 1 - (1 - alpha) * (1 - alpha); break;
    case 'hold': alpha = 0; break;
    default: break;
  }
  applyPhotoScenePropPose(before, after, alpha);
  nodes.forEach(node => {
    const from = before.pose[node.uuid];
    const to = after.pose[node.uuid];
    if (!from && !to) return;
    const start = from || to;
    const end = to || from;
    const rotation = start.map((value, axis) => {
      const delta = THREE.MathUtils.euclideanModulo(end[axis] - value + Math.PI, Math.PI * 2) - Math.PI;
      return value + delta * alpha;
    });
    node.rotation.set(rotation[0], rotation[1], rotation[2], node.rotation.order);
  });
  if (before.root && after.root) {
    const start = before.root;
    const end = after.root;
    const root = actorRoot();
    root.position.x = characterManager.basePosition.x + THREE.MathUtils.lerp(start.position[0], end.position[0], alpha);
    root.position.y = characterManager.basePosition.y + THREE.MathUtils.lerp(start.position[1], end.position[1], alpha);
    root.position.z = characterManager.basePosition.z + THREE.MathUtils.lerp(start.position[2], end.position[2], alpha);
    const yawDelta = THREE.MathUtils.euclideanModulo(end.yaw - start.yaw + Math.PI, Math.PI * 2) - Math.PI;
    root.rotation.y = characterManager.baseYaw + start.yaw + yawDelta * alpha;
    syncRootControls();
  }
  if (selectedJoint) showJoint(selectedJoint, false);
  scenarioActorInstances.forEach(instance => {
    const track = scenarioActorTracks.find(item => item.actor === instance.actor);
    const ownBeat = activeScenario?.beats.find(item =>
      time >= item.start && time <= item.end && item.actor === instance.actor
    );
    const addressedBeat = activeScenario?.beats.find(item =>
      time >= item.start && time <= item.end && item.target === instance.actor
    );
    const beat = ownBeat || addressedBeat;
    const transitionStart = beat?.start ?? time;
    const previousBeat = activeScenario?.beats
      .filter(item => item.actor === instance.actor && item !== beat && item.end <= transitionStart)
      .sort((a, b) => b.end - a.end)[0];
    applyScenarioActorAnimation(
      instance,
      ownBeat ? beat?.action : (addressedBeat ? 'look' : 'idle'),
      time,
      beat?.start || 0,
      previousBeat?.action || null,
      previousBeat?.start || 0,
      0.32,
      previousBeat?.end ?? null
    );
    if (track?.frames.length) applyScenarioActorTrack(instance, track.frames, time);
    applyScenarioActorFace(instance, beat?.emotion || 'neutral', Boolean(ownBeat?.dialogue), time);
  });
  const activeClipInstances = scenarioActorInstances.filter(instance => instance.activeAnimationClip);
  const scenarioSummary = document.querySelector('#scenario-summary');
  if (scenarioSummary) {
    scenarioSummary.dataset.activeImportedClips = String(activeClipInstances.reduce(
      (count, instance) => count + (instance.activeAnimationClips?.length || (instance.activeAnimationClip ? 1 : 0)), 0
    ));
    scenarioSummary.dataset.activeImportedClipActors = activeClipInstances
      .map(instance => instance.actor + ':' + (instance.activeAnimationClips?.map(clip => clip.name).join('+') || instance.activeAnimationClip.name))
      .join(',');
  }
}
document.querySelector('#auto-key').addEventListener('change', event => {
  autoKeyEnabled = event.target.checked;
  setStatus(autoKeyEnabled ? 'Auto Key enabled · joint edits are recorded at the playhead' : 'Auto Key disabled');
});
addKeyframeButton.addEventListener('click', addKeyframe);
function updateScenarioCaption(time) {
  const caption = document.querySelector('#scenario-caption');
  if (!caption || !activeScenario) {
    if (caption) caption.hidden = true;
    scenarioCaptionBeat = null;
    scenarioFaceBeat = null;
    return;
  }
  const beat = activeScenario.beats.find(item => time >= item.start && time <= item.end);
  if (scenarioFaceBeat !== beat) {
    setExpression(beat?.emotion || 'neutral', { silent: true });
    scenarioFaceBeat = beat || null;
  }
  scenarioActorInstances.forEach(instance => {
    const actorBeat = activeScenario.beats.find(item =>
      time >= item.start && time <= item.end &&
      (item.actor === instance.actor || item.target === instance.actor)
    );
    const speaking = Boolean(actorBeat?.actor === instance.actor && actorBeat?.dialogue);
    applyScenarioActorFace(instance, actorBeat?.emotion || 'neutral', speaking, time);
  });
  if (!beat?.dialogue) {
    caption.hidden = true;
    scenarioCaptionBeat = null;
    return;
  }
  if (scenarioCaptionBeat !== beat) {
    caption.replaceChildren();
    if (beat.speaker) {
      const speaker = document.createElement('strong');
      speaker.textContent = beat.speaker;
      caption.append(speaker);
    }
    caption.append(document.createTextNode(beat.dialogue));
    scenarioCaptionBeat = beat;
  }
  caption.hidden = false;
}
function renderScenarioActorAssetInputs() {
  const list = document.querySelector('#scenario-actor-assets-list');
  const source = document.querySelector('#scenario-script').value;
  let actors = [];
  try {
    actors = parseScenario(source, timelineDuration).actors;
  } catch {
    list.replaceChildren();
    return;
  }
  list.replaceChildren();
  actors.forEach((actor, index) => {
    const row = document.createElement('div');
    row.className = 'scenario-actor-row';
    const label = document.createElement('label');
    label.htmlFor = 'scenario-actor-asset-' + index;
    label.textContent = actor;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.glb,model/gltf-binary';
    input.id = label.htmlFor;
    input.dataset.scenarioActor = actor;
    const note = document.createElement('small');
    const loadedName = scenarioActorAssetFiles.get(actor);
    const requiredName = scenarioActorAssetRequirements.get(actor);
    note.textContent = loadedName ? 'Custom model · ' + loadedName : requiredName ? 'Re-select required model · ' + requiredName : 'Using current character · optional custom GLB';
    if (loadedName) note.classList.add('ready');
    row.append(label, input, note);
    list.append(row);
  });
}
document.querySelector('#scenario-script').addEventListener('input', renderScenarioActorAssetInputs);
document.querySelector('#scenario-actor-assets-list').addEventListener('change', async event => {
  const input = event.target;
  const actor = input.dataset.scenarioActor;
  const file = input.files?.[0];
  if (!actor || !file) return;
  const row = input.closest('.scenario-actor-row');
  const note = row?.querySelector('small');
  if (note) note.textContent = 'Loading and validating ' + file.name + '…';
  input.disabled = true;
  try {
    const loaded = await loadScenarioActorAsset(file);
    clearScenarioActors();
    const previousRoot = scenarioActorAssets.get(actor);
    scenarioActorAssets.set(actor, loaded.root);
    scenarioActorAssetFiles.set(actor, loaded.fileName);
    if (previousRoot && previousRoot !== loaded.root) disposeScenarioActorAsset(previousRoot);
    scenarioActorAssetRequirements.delete(actor);
    if (note) {
      note.textContent = 'Custom model ready · ' + loaded.fileName + ' · ' + loaded.clipCount + ' animation clip' + (loaded.clipCount === 1 ? '' : 's');
      note.classList.add('ready');
    }
    setStatus(actor + ' character loaded · ' + loaded.fileName + (loaded.clipCount ? ' · ' + loaded.clipCount + ' imported animation clips' : ' · procedural animation fallback'));
  } catch (error) {
    scenarioActorAssets.delete(actor);
    scenarioActorAssetFiles.delete(actor);
    if (note) {
      note.textContent = error.message + ' · using current character';
      note.classList.remove('ready');
    }
    setStatus('Could not load ' + actor + ' model: ' + error.message);
  } finally {
    input.disabled = false;
  }
});
renderScenarioActorAssetInputs();

document.querySelector('#scenario-generate').addEventListener('click', () => {
  const button = document.querySelector('#scenario-generate');
  const summary = document.querySelector('#scenario-summary');
  try {
    const source = document.querySelector('#scenario-script').value;
    const parsed = parseScenario(source, timelineDuration);
    const missingRoleAssets = [...scenarioActorAssetRequirements].filter(([actor]) => parsed.actors.includes(actor) && !scenarioActorAssets.has(actor));
    if (missingRoleAssets.length) throw new Error('Re-select the saved GLB character models for: ' + missingRoleAssets.map(([actor]) => actor).join(', '));
    pruneScenarioActorAssets(parsed.actors);
    clearScenarioActors();
    const nodes = rigNodes();
    let frames;
    if (parsed.actors.length > 1) {
      const sourceRoot = characterManager.root;
      const instances = createScenarioActorInstances({
        scene,
        sourceRoot,
        actorRoots: scenarioActorAssets,
        actorNames: parsed.actors
      });
      try {
        const tracks = compileScenarioTracks(parsed, instances.map(instance => ({
          actor: instance.actor,
          nodes: instance.nodes,
          basePose: instance.basePose,
          baseRoot: { position: [0, 0, 0], yaw: 0 }
        })));
        if (tracks.some(track => !track.frames.length)) throw new Error('Every scenario role needs an animatable action or interaction.');
        scenarioActorInstances = instances;
        scenarioActorTracks = tracks;
        scenarioSourceRoot = sourceRoot;
        scenarioSourceWasVisible = sourceRoot.visible;
        sourceRoot.visible = false;
        characterManager.setSkeletonVisible(false);
        frames = tracks[0].frames;
      } catch (error) {
        disposeScenarioActorInstances(scene, instances);
        throw error;
      }
    } else {
      frames = compileScenario(parsed, nodes, capturePose(), readRootTransform());
    }
    checkpointHistory();
    activeScenario = parsed;
    scenarioCameraShots = compileScenarioCameraShots(parsed, parsed.actors);
    scenarioCaptionBeat = null;
    keyframes = frames;
    timelineTime = 0;
    currentAction = 'idle';
    elapsed = 0;
    isPlaying = true;
    document.querySelector('#play-toggle').textContent = 'Ⅱ';
    renderKeyframeMarkers();
    applyPoseAt(0);
    updateTimelineUI();
    summary.dataset.actorCount = String(parsed.actors.length);
    summary.dataset.actorTracks = String(scenarioActorTracks.length);
    // Expose the actual visible top-level character roots so browser capture
    // tests can catch stale clones that a parsed role count would miss.
    summary.dataset.visibleActorRoots = String(scene.children.filter(child =>
      child.visible && (child === characterManager.root || child.name.startsWith('Scenario_Actor_'))
    ).length);
    const customRoleCount = scenarioActorInstances.filter(instance => scenarioActorAssets.has(instance.actor)).length;
    const importedClipCount = scenarioActorInstances.reduce((count, instance) => count + (instance.animationClips?.length || 0), 0);
    summary.textContent = parsed.beats.length + ' scene beats · ' + (parsed.actors.length ? parsed.actors.length + ' roles (' + parsed.actors.join(', ') + ') · ' : '') + frames.length + ' generated poses · ' + parsed.interactions.length + ' interaction cues · ' + (scenarioActorInstances.length ? 'independent character tracks active' : 'single character track') + ' · ' + customRoleCount + ' custom role model' + (customRoleCount === 1 ? '' : 's') + ' · ' + importedClipCount + ' imported animation clip' + (importedClipCount === 1 ? '' : 's') + ' · dialogue captions synchronized';
    setStatus('Scenario converted to animation · ' + parsed.beats.length + ' beats / ' + frames.length + ' poses' + (scenarioActorInstances.length ? ' · ' + scenarioActorInstances.length + ' independent characters' : ''));
  } catch (error) {
    summary.textContent = error.message;
    setStatus('Scenario generation failed: ' + error.message);
  } finally {
    button.disabled = false;
  }
});

deleteKeyframeButton.addEventListener('click', deleteKeyframe);
document.querySelector('#interpolation-mode').addEventListener('change', event => {
  const frame = selectedKeyframe();
  if (!frame) return;
  checkpointHistory();
  frame.interpolation = event.target.value;
  renderKeyframeMarkers();
  updateTimelineUI();
  setStatus('Keyframe interpolation: ' + event.target.options[event.target.selectedIndex].text);
});
timelineScrubber.addEventListener('input', () => {
  isPlaying = false;
  document.querySelector('#play-toggle').textContent = '▶';
  timelineTime = Number(timelineScrubber.value);
  applyPoseAt(timelineTime);
  updateScenarioCaption(timelineTime);
  updateScenarioCameraAt(timelineTime);
  updateTimelineUI();
});
renderKeyframeMarkers();
updateTimelineUI();
document.querySelector('#show-skeleton').addEventListener('change', event => {
  characterManager.setSkeletonVisible(event.target.checked && !scenarioActorInstances.length);
  setStatus(event.target.checked ? 'Skeleton overlay enabled' : 'Skeleton overlay hidden');
});

refreshRigTree();

stageController.bindControls();
stageController.setEnvironment('studio');

const expressions = {
  neutral: { mouth: [1, 1, 1], eyeY: 1, browY: 0, ear: 0 },
  happy: { mouth: [1.28, 2, 1.2], eyeY: 0.88, browY: -0.08, ear: -0.10 },
  curious: { mouth: [0.61, 2.14, 1.2], eyeY: 1.16, browY: 0.13, ear: 0.13 },
  sad: { mouth: [0.94, 0.71, 1], eyeY: 0.9, browY: 0.20, ear: 0.18 },
  angry: { mouth: [1.12, 1.25, 1.05], eyeY: 0.78, browY: -0.28, ear: -0.12 },
  surprised: { mouth: [0.78, 2.45, 1.1], eyeY: 1.28, browY: 0.25, ear: 0.20 }
};
function setExpression(name, { silent = false } = {}) {
  currentExpression = expressions[name] ? name : 'neutral';
  const expression = expressions[currentExpression];
  if (animatedParts.mouth) {
    animatedParts.mouth.userData.baseScale ??= animatedParts.mouth.scale.toArray();
    animatedParts.mouth.scale.set(
      animatedParts.mouth.userData.baseScale[0] * expression.mouth[0],
      animatedParts.mouth.userData.baseScale[1] * expression.mouth[1],
      animatedParts.mouth.userData.baseScale[2] * expression.mouth[2]
    );
  }
  animatedParts.eyes?.forEach(eye => {
    eye.userData.openScaleY ??= eye.scale.y;
    eye.scale.y = eye.userData.openScaleY * expression.eyeY;
  });
  animatedParts.brows?.forEach((brow, index) => {
    brow.userData.baseRotationZ ??= brow.rotation.z;
    brow.rotation.z = brow.userData.baseRotationZ + (index === 0 ? 1 : -1) * expression.browY;
  });
  animatedParts.ears?.forEach((ear, index) => {
    ear.userData.baseRotationZ ??= ear.rotation.z;
    ear.rotation.z = ear.userData.baseRotationZ + (index === 0 ? 1 : -1) * expression.ear;
  });
  document.querySelectorAll('[data-expression]').forEach(button =>
    button.classList.toggle('active', button.dataset.expression === currentExpression)
  );
  if (!silent) setStatus(`Character expression: ${currentExpression}`);
}
document.querySelectorAll('[data-expression]').forEach(button =>
  button.addEventListener('click', () => setExpression(button.dataset.expression))
);

function resize() {
  const width = Math.max(1, viewport.clientWidth);
  const height = Math.max(1, viewport.clientHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}
new ResizeObserver(resize).observe(viewport);
resize();

function setStatus(message) { statusMessage.textContent = message; }
function setQuality(next) {
  quality = next;
  const settings = { low: [1, false, 16], balanced: [1.5, true, 24], high: [2, true, 32] }[next];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings[0]));
  renderer.shadowMap.enabled = settings[1];
  renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
  renderer.domElement.style.imageRendering = 'auto';
  document.querySelector('#quality-label').textContent = next.toUpperCase();
  document.querySelectorAll('[data-quality]').forEach(button => button.classList.toggle('chosen', button.dataset.quality === next));
  setStatus(`Render quality: ${next}`);
}
document.querySelectorAll('[data-quality]').forEach(button => button.addEventListener('click', () => setQuality(button.dataset.quality)));
let actionStartedAt = 0;
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
  const nextAction = button.dataset.action;
  if (['walk', 'run'].includes(currentAction) && !['walk', 'run'].includes(nextAction)) resetWalkRootMotion();
  if (nextAction === 'walk' || nextAction === 'run') resetWalkRootMotion();
  currentAction = nextAction;
  actionStartedAt = elapsed;
  document.querySelectorAll('[data-action]').forEach(item => item.classList.toggle('active', item === button));
  setStatus('Preview action: ' + currentAction);
}));
const cameraViews = {
  perspective: new THREE.Vector3(4.4, 3.1, 6.8),
  front: new THREE.Vector3(0, 2.45, 8.2),
  side: new THREE.Vector3(8.2, 2.45, 0),
  back: new THREE.Vector3(0, 2.45, -8.2)
};
function setCameraView(view) {
  const position = cameraViews[view] || cameraViews.perspective;
  camera.position.copy(position);
  camera.position.z += walkCameraOffsetZ;
  controls.target.set(0, 1.25, walkCameraOffsetZ);
  const directorToggle = document.querySelector('#scenario-camera-director');
  if (directorToggle) directorToggle.checked = false;
  controls.update();
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  setStatus(`Camera view: ${view}`);
}
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setCameraView(button.dataset.view)));
document.querySelector('#reset-camera').addEventListener('click', () => setCameraView('perspective'));
document.querySelector('#scenario-camera-director').addEventListener('change', event => {
  if (event.target.checked) updateScenarioCameraAt(timelineTime);
  else setStatus('Director camera paused · manual camera control enabled');
});
controls.addEventListener('start', () => {
  const directorToggle = document.querySelector('#scenario-camera-director');
  if (activeScenario && directorToggle?.checked) {
    directorToggle.checked = false;
    setStatus('Director camera paused · manual camera control enabled');
  }
});
document.querySelector('#play-toggle').addEventListener('click', event => {
  isPlaying = !isPlaying;
  event.currentTarget.textContent = isPlaying ? 'Ⅱ' : '▶';
  if (isPlaying && timelineTime >= timelineDuration) timelineTime = 0;
});
function resetWalkRootMotion() {
  if (!walkCameraOffsetZ) return;
  characterRoot.position.z -= walkCameraOffsetZ;
  camera.position.z -= walkCameraOffsetZ;
  controls.target.z -= walkCameraOffsetZ;
  walkCameraOffsetZ = 0;
  controls.update();
}
document.querySelector('#stop-button').addEventListener('click', () => {
  isPlaying = false;
  elapsed = 0;
  resetWalkRootMotion();
  timelineTime = 0;
  applyPoseAt(timelineTime);
  updateScenarioCameraAt(timelineTime);
  updateTimelineUI();
  characterManager.restart();
  document.querySelector('#play-toggle').textContent = '▶';
});

document.querySelector('#import-model').addEventListener('click', () => document.querySelector('#model-file').click());
document.querySelector('#clip-select').addEventListener('change', event => {
  const clip = characterManager.playClip(Number(event.target.value));
  if (!clip) return;
  isPlaying = true;
  document.querySelector('#play-toggle').textContent = 'Ⅱ';
  setStatus(`Playing clip: ${clip.name || 'Animation'}`);
});

document.querySelector('#model-file').addEventListener('change', async event => {
  const selectedFiles = Array.from(event.target.files || []);
  if (!selectedFiles.length) return;
  try {
    await characterManager.loadFiles(selectedFiles);
    clearPhotoHeldProps();
    photoCharacter = null;
    photoCharacterFile = null;
    document.querySelector('#save-photo-character').disabled = true;
    document.querySelector('#export-photo-character').disabled = true;
    clearScenarioActors();
    activeScenario = null;
    scenarioCaptionBeat = null;
    setStatus(`Imported ${characterManager.fileName} · ${characterManager.boneCount} bones · ${characterManager.clips.length} animation clip(s)`);
  } catch (error) {
    console.error(error);
    setStatus('Could not load this model: ' + error.message);
  } finally {
    event.target.value = '';
  }
});

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  if (isPlaying) {
    elapsed += delta;
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      timelineTime = Math.min(timelineDuration, timelineTime + delta);
      applyPoseAt(timelineTime);
      updateTimelineUI();
    } else {
      timelineTime = (timelineTime + delta) % timelineDuration;
      if (keyframes.length) applyPoseAt(timelineTime);
      updateTimelineUI();
    }
  }
  const jumpProgress = currentAction === 'jump' ? (elapsed - actionStartedAt) / JUMP_DURATION : 0;
  const jumpPose = currentAction === 'jump' ? solveJumpPose(jumpProgress) : null;
  if (jumpPose && jumpPose.finished) {
    currentAction = 'idle';
    document.querySelectorAll('[data-action]').forEach(item => item.classList.toggle('active', item.dataset.action === 'idle'));
  }
  if (characterManager.isImported && isPlaying) {
    const overlayWalking = ['walk', 'run'].includes(currentAction) && !keyframes.length;
    const phaseRate = currentAction === 'run' ? RUN_PHASE_RATE : 7.2;
    const gaitResult = characterManager.update(delta, { phase: elapsed * phaseRate, walking: overlayWalking, jumpPose });
    if (characterManager.object) characterManager.object.position.y = characterManager.basePosition.y + (jumpPose ? jumpPose.rootY : 0);
    if (overlayWalking && !gaitResult.enabled && elapsed < 0.1) setStatus('Imported walk unavailable · core leg bones are missing or could not be calibrated');
  }
  if (keyframes.length && isPlaying) applyPoseAt(timelineTime);
  const speakingBeat = activeScenario?.beats.find(item =>
    timelineTime >= item.start && timelineTime <= item.end && item.dialogue
  );
  updateScenarioCaption(timelineTime);
  if (animatedParts.mouth) {
    animatedParts.mouth.userData.baseScale ??= animatedParts.mouth.scale.toArray();
    const expressionMouth = (expressions[currentExpression] || expressions.neutral).mouth;
    const speechPulse = speakingBeat ? 1 + Math.abs(Math.sin(elapsed * 13.5)) * 0.2 : 1;
    animatedParts.mouth.scale.set(
      animatedParts.mouth.userData.baseScale[0] * expressionMouth[0],
      animatedParts.mouth.userData.baseScale[1] * expressionMouth[1] * speechPulse,
      animatedParts.mouth.userData.baseScale[2] * expressionMouth[2]
    );
  }
  if (!characterManager.isImported && isPlaying && !keyframes.length) {
    const walking = currentAction === 'walk' || currentAction === 'run';
    const running = currentAction === 'run';
    const phaseRate = running ? RUN_PHASE_RATE : 7.2;
    const phase = elapsed * phaseRate;
    const runPose = running ? solveRunDynamics(phase) : null;
    if (walking) {
      const advance = getWalkRootAdvance(delta, phaseRate) * (running ? 1.16 : 1);
      characterRoot.position.z += advance;
      camera.position.z += advance;
      controls.target.z += advance;
      walkCameraOffsetZ += advance;
    }
    const breath = isPlaying ? Math.sin(elapsed * 1.8) : 0;
    const bodyPose = solveWalkBodyPose(phase, walking);
    const jump = currentAction === 'jump' ? jumpPose : null;
    characterRoot.position.y = jump ? jump.rootY : (walking ? (running ? runPose.bob : bodyPose.bob) : breath * 0.008);
    // Keep the root (and therefore planted feet) free of decorative yaw.
    // Express the same subtle weight shift through the upper-body pivot.
    characterRoot.rotation.y = 0;
    const idleSway = Math.sin(elapsed * 0.65) * 0.018;
    if (animatedParts.torsoRig) {
      animatedParts.torsoRig.rotation.x = jump ? jump.bodyPitch : (walking ? (running ? runPose.pitch : bodyPose.pitch) : 0);
      animatedParts.torsoRig.rotation.y = walking ? bodyPose.yaw : idleSway;
      animatedParts.torsoRig.rotation.z = jump ? jump.bodyRoll : (walking ? (running ? runPose.roll + runPose.counterLean : bodyPose.roll + bodyPose.counterLean) : 0);
      animatedParts.torsoRig.position.x = animatedParts.torsoRigBaseX + (jump ? 0 : (walking ? (running ? runPose.supportShift : bodyPose.lateralShift) : 0));
      animatedParts.torsoRig.scale.y = 1 + (jump ? jump.landingCompression : (walking ? bodyPose.compression : breath * 0.012));
      animatedParts.body.scale.y = animatedParts.bodyBaseScaleY;
    } else if (animatedParts.body) {
      // Photo-built rigs expose a body mesh rather than Milo's torso pivot.
      // Keep their existing rig valid and apply a conservative local fallback.
      animatedParts.body.rotation.y = walking ? bodyPose.yaw : idleSway;
      animatedParts.body.rotation.z = walking ? bodyPose.roll : 0;
      animatedParts.body.scale.y = animatedParts.bodyBaseScaleY * (1 + (walking ? bodyPose.compression : breath * 0.012));
    }
    const headPose = solveHeadExpression(elapsed, walking, phase);
    const fullBodyCenter = solveFullBodyWalkPose(phase, walking, 1);
    animatedParts.head.rotation.x = headPose.pitch;
    animatedParts.head.rotation.y = headPose.yaw + fullBodyCenter.headCounterYaw;
    animatedParts.head.rotation.z = headPose.roll + fullBodyCenter.headCounterRoll;
    animatedParts.eyes.forEach(eye => {
      eye.userData.openScaleY ??= eye.scale.y;
      const expressionEyeY = (expressions[currentExpression] || expressions.neutral).eyeY;
      eye.scale.y = eye.userData.openScaleY * expressionEyeY * (1 - headPose.blink * 0.92);
    });
    animatedParts.pupils?.forEach(pupil => {
      pupil.position.x = (pupil.userData.baseX ??= pupil.position.x) + headPose.gazeX;
      pupil.position.y = (pupil.userData.baseY ??= pupil.position.y) + headPose.gazeY;
    });
    animatedParts.brows?.forEach((brow, index) => {
      const side = index === 0 ? -1 : 1;
      brow.rotation.z = side * (0.012 + headPose.blink * 0.025);
    });
    if (animatedParts.tail) {
      animatedParts.tail.rotation.x = walking ? Math.sin(phase * 2) * 0.16 : Math.sin(elapsed * 1.7) * 0.08;
      animatedParts.tail.rotation.z = fullBodyCenter.tailSway;
      animatedParts.tail.rotation.y = fullBodyCenter.tailLift;
    }

    animatedParts.legs.forEach((leg, index) => {
      const offset = index === 0 ? 0 : Math.PI;
      const pose = solveWalkLegPose(phase, offset, leg.upperLength, leg.lowerLength, bodyPose.bob);
      const fullBody = solveFullBodyWalkPose(phase, walking, index === 0 ? -1 : 1);
      leg.hip.rotation.x = jump ? jump.hipFold : (walking ? pose.hip * (running ? runPose.legBoost : 1) : 0);
      leg.hip.rotation.y = fullBody.hipTwist;
      leg.hip.rotation.z = fullBody.hipAbduction;
      leg.knee.rotation.x = jump ? jump.kneeFold : (walking ? pose.knee * (running ? runPose.legBoost : 1) : 0);
      leg.knee.rotation.y = fullBody.kneeTwist;
      leg.ankle.rotation.x = jump ? jump.ankleFold : (walking ? pose.ankle : 0);
      leg.ankle.rotation.z = fullBody.ankleRoll;
      if (leg.toe) {
        leg.toe.rotation.x = walking ? pose.toe : 0;
        leg.toe.rotation.z = fullBody.toeSplay;
      }
    });
    animatedParts.arms.forEach((arm, index) => {
      const offset = index === 0 ? Math.PI : 0;
      const sideSign = index === 0 ? -1 : 1;
      const pose = solveUpperBodyPose(phase, offset, walking, sideSign);
      arm.shoulder.rotation.x = jump ? jump.armRaise : pose.shoulderX * (running ? runPose.armBoost : 1);
      arm.shoulder.rotation.y = walking ? bodyPose.yaw * 0.35 + pose.shoulderTwist : idleSway * 0.35;
      arm.shoulder.rotation.z = pose.shoulderZ;
      arm.elbow.rotation.x = jump ? -0.16 : pose.elbowX;
      arm.elbow.rotation.z = fullBodyCenter.elbowOut * sideSign;
      if (arm.hand) {
        arm.hand.rotation.x = fullBodyCenter.wristFollow * sideSign;
        arm.hand.rotation.z = -fullBodyCenter.wristFollow * 0.22;
      }
    });
  }
  if (keyframes.length && isPlaying) applyPoseAt(timelineTime);
  updateScenarioCameraAt(timelineTime);
  controls.update();
  renderer.render(scene, camera);
  updateTimelineUI();
  if (mediaRecorder && mediaRecorder.state === 'recording' && timelineTime >= timelineDuration) {
    stopVideoRecording();
  }
}
animate();
loadingLabel?.remove();
setStatus('3D viewport initialized · Milo ready');
