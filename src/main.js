import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import './styles.css';

const viewport = document.querySelector('#viewport');
const statusMessage = document.querySelector('#status-message');
const loadingLabel = document.querySelector('#loading-label');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2232);
scene.fog = new THREE.Fog(0x1b2232, 10, 24);

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
camera.position.set(4.4, 3.1, 6.8);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
viewport.prepend(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.25, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 3;
controls.maxDistance = 11;
controls.maxPolarAngle = Math.PI * 0.49;

const keyLight = new THREE.DirectionalLight(0xffe1c2, 3.1);
keyLight.position.set(-4, 7, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -5;
keyLight.shadow.camera.right = 5;
keyLight.shadow.camera.top = 6;
keyLight.shadow.camera.bottom = -4;
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x8e9dff, 2.2);
rimLight.position.set(4, 4, -4);
scene.add(rimLight);

const fillLight = new THREE.HemisphereLight(0xc9d8ff, 0x59465b, 2.0);
const stagePresets = {
  studio: { background: 0x1b2232, fog: 0x1b2232, floor: 0x343b50, key: 0xffe1c2, fill: 0xc9d8ff, keyPower: 3.1, fillPower: 2.0 },
  sunset: { background: 0x39263a, fog: 0x39263a, floor: 0x594052, key: 0xffa66f, fill: 0xffc7a1, keyPower: 3.6, fillPower: 1.35 },
  night: { background: 0x090f22, fog: 0x090f22, floor: 0x202a43, key: 0x9bb7ff, fill: 0x7188d8, keyPower: 1.8, fillPower: 0.8 }
};
let activeEnvironment = 'studio';
let furPalette = 'honey';
let furRoughness = 0.78;
function setEnvironment(name) {
  const preset = stagePresets[name] || stagePresets.studio;
  activeEnvironment = name in stagePresets ? name : 'studio';
  scene.background.setHex(preset.background);
  scene.fog.color.setHex(preset.fog);
  floor.material.color.setHex(preset.floor);
  keyLight.color.setHex(preset.key);
  fillLight.color.setHex(preset.fill);
  keyLight.intensity = preset.keyPower;
  fillLight.intensity = preset.fillPower;
  document.querySelector('#key-intensity').value = String(preset.keyPower);
  document.querySelector('#fill-intensity').value = String(preset.fillPower);
  document.querySelector('#key-intensity-value').textContent = preset.keyPower.toFixed(1);
  document.querySelector('#fill-intensity-value').textContent = preset.fillPower.toFixed(1);
  document.querySelector('#environment-preset').value = activeEnvironment;
  setStatus('Environment: ' + activeEnvironment);
}
scene.add(fillLight);

const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.MeshStandardMaterial({ color: 0x343b50, roughness: 0.88 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.035;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(18, 36, 0x59617a, 0x3e465d);
grid.position.y = -0.025;
grid.material.transparent = true;
grid.material.opacity = 0.28;
scene.add(grid);

const characterRoot = new THREE.Group();
scene.add(characterRoot);
const animatedParts = {};
let mixer = null;
let importedModel = false;
let importedClips = [];
let activeClipAction = null;
let importedObject = null;
let actorBasePosition = new THREE.Vector3();
let actorBaseYaw = 0;
let skeletonHelper = null;
let selectedJoint = null;
let currentAction = 'idle';
let isPlaying = true;
let elapsed = 0;
let quality = 'balanced';
let timelineTime = 0;
const timelineDuration = 10;
let keyframes = [];
let autoKeyEnabled = false;
let mediaRecorder = null;
let recordedChunks = [];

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

  // Torso and neck form the stable center of the character.
  const torso = ellipsoid(characterRoot, 'Body', fur, [0, 1.08, 0], [0.47, 0.62, 0.34]);
  ellipsoid(characterRoot, 'Belly', cream, [0, 1.06, 0.285], [0.31, 0.41, 0.095]);
  ellipsoid(characterRoot, 'Neck', fur, [0, 1.58, 0.015], [0.22, 0.24, 0.22]);

  const head = new THREE.Group();
  head.name = 'Head_Rig';
  head.position.set(0, 1.76, 0.015);
  characterRoot.add(head);
  ellipsoid(head, 'Head', fur, [0, 0.22, 0], [0.57, 0.53, 0.47]);
  ellipsoid(head, 'Muzzle', cream, [0, 0.02, 0.385], [0.30, 0.19, 0.18]);
  ellipsoid(head, 'Nose', 0x5c3c4a, [0, 0.08, 0.535], [0.075, 0.052, 0.045]);
  const ears = [];
  const eyes = [];
  const brows = [];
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
    ellipsoid(head, 'Pupil', dark, [side * 0.22, 0.285, 0.468], [0.052, 0.076, 0.034]);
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
    shoulder.position.set(side * 0.43, 1.48, 0.015);
    characterRoot.add(shoulder);
    ellipsoid(shoulder, 'UpperArm', fur, [side * 0.045, -0.19, 0], [0.145, 0.25, 0.15]);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'Left_Elbow' : 'Right_Elbow';
    elbow.position.set(side * 0.07, -0.37, 0);
    shoulder.add(elbow);
    ellipsoid(elbow, 'Forearm', fur, [side * 0.02, -0.16, 0.015], [0.125, 0.22, 0.13]);
    ellipsoid(elbow, 'Hand', cream, [side * 0.035, -0.34, 0.045], [0.14, 0.13, 0.14]);
    arms.push({ shoulder, elbow });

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
    ellipsoid(ankle, 'Foot', 0x76505a, [0, -0.015, 0.16], [0.17, 0.105, 0.28]);
    legs.push({ hip, knee, ankle, upperLength: 0.36, lowerLength: 0.32 });
  }

  const mouth = ellipsoid(head, 'Mouth', 0x754a50, [0, -0.13, 0.505], [0.09, 0.035, 0.025]);
  const tail = ellipsoid(characterRoot, 'Tail', cream, [0, 0.94, -0.37], [0.22, 0.22, 0.22]);
  animatedParts.eyes = eyes;
  animatedParts.brows = brows;
  animatedParts.ears = ears;
  animatedParts.mouth = mouth;
  animatedParts.head = head;
  animatedParts.arms = arms;
  animatedParts.legs = legs;
  animatedParts.body = torso;
  animatedParts.tail = tail;
}

makeMilo();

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
  if (importedModel && importedObject) {
    importedObject.traverse(node => { if (node.isBone) nodes.push(node); });
    return nodes;
  }
  characterRoot.traverse(node => {
    if (node.isGroup && /Head_Rig|Left_Shoulder|Right_Shoulder|Left_Elbow|Right_Elbow|Left_Hip|Right_Hip|Left_Knee|Right_Knee|Left_Ankle|Right_Ankle/.test(node.name)) nodes.push(node);
  });
  return nodes;
}
function showJoint(node) {
  selectedJoint = node;
  document.querySelector('#joint-name').textContent = node.name || 'Unnamed joint';
  ['x', 'y', 'z'].forEach(axis => {
    const degrees = THREE.MathUtils.radToDeg(node.rotation[axis]);
    jointControls[axis].value = String(Math.round(degrees));
    jointOutputs[axis].textContent = `${Math.round(degrees)}°`;
  });
  document.querySelectorAll('[data-joint]').forEach(button => button.classList.toggle('selected', button.dataset.joint === node.uuid));
}
function refreshRigTree() {
  const tree = document.querySelector('#rig-tree');
  const nodes = rigNodes();
  tree.replaceChildren();
  document.querySelector('#rig-kind').textContent = importedModel ? 'SKELETAL BONES' : 'PROCEDURAL PIVOTS';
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
    glyph.textContent = importedModel ? '◇' : '⌁';
    const name = document.createElement('span');
    name.textContent = node.name || `Joint ${index + 1}`;
    button.append(glyph, name);
    button.addEventListener('click', () => showJoint(node));
    tree.append(button);
  });
  if (nodes.length) showJoint(nodes[0]);
  else {
    document.querySelector('#joint-name').textContent = 'No joints found';
    selectedJoint = null;
  }
}
function nodeDepth(node) {
  let depth = 0;
  for (let parent = node.parent; parent && parent !== characterRoot && parent !== importedObject; parent = parent.parent) depth += 1;
  return depth;
}
function resetSelectedJoint() {
  if (!selectedJoint) return;
  const base = selectedJoint.userData.editorBaseRotation;
  if (base) selectedJoint.rotation.copy(base);
  else selectedJoint.rotation.set(0, 0, 0);
  showJoint(selectedJoint);
}
Object.entries(jointControls).forEach(([axis, input]) => {
  input.addEventListener('input', () => {
    if (!selectedJoint) return;
    isPlaying = false;
    document.querySelector('#play-toggle').textContent = '▶';
    selectedJoint.rotation[axis] = THREE.MathUtils.degToRad(Number(input.value));
    jointOutputs[axis].textContent = `${input.value}°`;
    if (autoKeyEnabled) recordKeyframeAtCurrentTime();
  });
});
document.querySelector('#reset-joint').addEventListener('click', resetSelectedJoint);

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
function actorRoot() { return importedObject || characterRoot; }
function readRootTransform() {
  const root = actorRoot();
  return { position: [root.position.x - actorBasePosition.x, root.position.y - actorBasePosition.y, root.position.z - actorBasePosition.z], yaw: root.rotation.y - actorBaseYaw };
}
function syncRootControls() {
  const root = actorRoot();
  rootControls.x.value = String(Math.round((root.position.x - actorBasePosition.x) * 100) / 100);
  rootControls.z.value = String(Math.round((root.position.z - actorBasePosition.z) * 100) / 100);
  rootControls.yaw.value = String(Math.round(THREE.MathUtils.radToDeg(root.rotation.y - actorBaseYaw)));
  rootOutputs.x.textContent = Number(rootControls.x.value).toFixed(2);
  rootOutputs.z.textContent = Number(rootControls.z.value).toFixed(2);
  rootOutputs.yaw.textContent = rootControls.yaw.value + '°';
}
Object.entries(rootControls).forEach(([axis, input]) => {
  input.addEventListener('input', () => {
    isPlaying = false;
    document.querySelector('#play-toggle').textContent = '▶';
    if (axis === 'x' || axis === 'z') actorRoot().position[axis] = actorBasePosition[axis] + Number(input.value);
    else actorRoot().rotation.y = actorBaseYaw + THREE.MathUtils.degToRad(Number(input.value));
    syncRootControls();
    if (autoKeyEnabled) recordKeyframeAtCurrentTime();
  });
});
document.querySelector('#reset-root').addEventListener('click', () => {
  actorRoot().position.copy(actorBasePosition);
  actorRoot().rotation.y = actorBaseYaw;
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
function saveProject() {
  const nodes = rigNodes();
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
      root: frame.root || readRootTransform()
    })),
    timelineTime,
    camera: { position: camera.position.toArray(), target: controls.target.toArray() },
    quality,
    action: currentAction,
    expression: document.querySelector('[data-expression].active')?.dataset.expression || 'neutral',
    autoKeyEnabled,
    stage: { environment: activeEnvironment, keyIntensity: keyLight.intensity, fillIntensity: fillLight.intensity, exposure: renderer.toneMappingExposure, fov: camera.fov, ground: floor.visible, grid: grid.visible, shadows: renderer.shadowMap.enabled, furPalette, furRoughness },
    characterSource: document.querySelector('#model-source').textContent
  };
  downloadFile(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }), 'cartoon-studio-project.json');
  setStatus('Project saved · ' + keyframes.length + ' keyframes');
}
function loadProject(project) {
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
    return { time: THREE.MathUtils.clamp(frame.time, 0, timelineDuration), pose, root, interpolation };
  }).sort((a, b) => a.time - b.time);
  keyframes = restored;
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
  if (project.stage && typeof project.stage === 'object') {
    const stage = project.stage;
    if (stage.environment in stagePresets) setEnvironment(stage.environment);
    if (Number.isFinite(stage.keyIntensity)) keyLight.intensity = THREE.MathUtils.clamp(stage.keyIntensity, 0, 5);
    if (Number.isFinite(stage.fillIntensity)) fillLight.intensity = THREE.MathUtils.clamp(stage.fillIntensity, 0, 4);
    if (Number.isFinite(stage.exposure)) renderer.toneMappingExposure = THREE.MathUtils.clamp(stage.exposure, 0.6, 1.8);
    if (Number.isFinite(stage.fov)) { camera.fov = THREE.MathUtils.clamp(stage.fov, 24, 60); camera.updateProjectionMatrix(); }
    floor.visible = stage.ground !== false;
    grid.visible = stage.grid !== false;
    renderer.shadowMap.enabled = stage.shadows !== false;
    keyLight.castShadow = renderer.shadowMap.enabled;
    furPalette = Object.hasOwn(furColors, stage.furPalette) ? stage.furPalette : 'honey';
    furRoughness = Number.isFinite(stage.furRoughness) ? THREE.MathUtils.clamp(stage.furRoughness, 0.2, 1) : 0.78;
    document.querySelector('#environment-preset').value = activeEnvironment;
    document.querySelector('#ground-visible').checked = floor.visible;
    document.querySelector('#grid-visible').checked = grid.visible;
    document.querySelector('#shadows-enabled').checked = renderer.shadowMap.enabled;
    document.querySelector('#fur-palette').value = furPalette;
    stageInputs.key.value = String(keyLight.intensity);
    stageInputs.fill.value = String(fillLight.intensity);
    stageInputs.exposure.value = String(renderer.toneMappingExposure);
    stageInputs.fov.value = String(camera.fov);
    stageInputs.roughness.value = String(furRoughness);
    applyFurMaterial();
    syncStageOutputs();
  }
  autoKeyEnabled = Boolean(project.autoKeyEnabled);
  document.querySelector('#auto-key').checked = autoKeyEnabled;
  isPlaying = false;
  document.querySelector('#play-toggle').textContent = '▶';
  applyPoseAt(timelineTime);
  updateTimelineUI();
  setStatus('Project opened · ' + keyframes.length + ' keyframes restored');
}
document.querySelector('#save-project').addEventListener('click', saveProject);
document.querySelector('#open-project').addEventListener('click', () => document.querySelector('#project-file').click());
document.querySelector('#project-file').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    loadProject(JSON.parse(await file.text()));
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
  const frame = { time, pose: capturePose(), root: readRootTransform(), interpolation: existing?.interpolation || 'linear' };
  if (existing) Object.assign(existing, frame); else keyframes.push(frame);
  keyframes.sort((a, b) => a.time - b.time);
  renderKeyframeMarkers();
  updateTimelineUI();
  return frame;
}
function addKeyframe() {
  const frame = recordKeyframeAtCurrentTime();
  setStatus('Pose recorded at ' + frame.time.toFixed(2) + 's · ' + Object.keys(frame.pose).length + ' joints');
}
function deleteKeyframe() {
  const index = keyframes.findIndex(frame => Math.abs(frame.time - timelineTime) < 0.025);
  if (index < 0) return;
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
    root.position.x = actorBasePosition.x + THREE.MathUtils.lerp(start.position[0], end.position[0], alpha);
    root.position.y = actorBasePosition.y + THREE.MathUtils.lerp(start.position[1], end.position[1], alpha);
    root.position.z = actorBasePosition.z + THREE.MathUtils.lerp(start.position[2], end.position[2], alpha);
    const yawDelta = THREE.MathUtils.euclideanModulo(end.yaw - start.yaw + Math.PI, Math.PI * 2) - Math.PI;
    root.rotation.y = actorBaseYaw + start.yaw + yawDelta * alpha;
    syncRootControls();
  }
  if (selectedJoint) showJoint(selectedJoint);
}
document.querySelector('#auto-key').addEventListener('change', event => {
  autoKeyEnabled = event.target.checked;
  setStatus(autoKeyEnabled ? 'Auto Key enabled · joint edits are recorded at the playhead' : 'Auto Key disabled');
});
addKeyframeButton.addEventListener('click', addKeyframe);
deleteKeyframeButton.addEventListener('click', deleteKeyframe);
document.querySelector('#interpolation-mode').addEventListener('change', event => {
  const frame = selectedKeyframe();
  if (!frame) return;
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
  updateTimelineUI();
});
renderKeyframeMarkers();
updateTimelineUI();
document.querySelector('#show-skeleton').addEventListener('change', event => {
  if (skeletonHelper) skeletonHelper.visible = event.target.checked;
  setStatus(event.target.checked ? 'Skeleton overlay enabled' : 'Skeleton overlay hidden');
});

refreshRigTree();

const stageInputs = {
  key: document.querySelector('#key-intensity'),
  fill: document.querySelector('#fill-intensity'),
  exposure: document.querySelector('#exposure'),
  fov: document.querySelector('#camera-fov'),
  roughness: document.querySelector('#fur-roughness')
};
function syncStageOutputs() {
  document.querySelector('#key-intensity-value').textContent = Number(stageInputs.key.value).toFixed(1);
  document.querySelector('#fill-intensity-value').textContent = Number(stageInputs.fill.value).toFixed(1);
  document.querySelector('#exposure-value').textContent = Number(stageInputs.exposure.value).toFixed(2);
  document.querySelector('#camera-fov-value').textContent = stageInputs.fov.value + '°';
  document.querySelector('#fur-roughness-value').textContent = Number(stageInputs.roughness.value).toFixed(2);
}
document.querySelector('#environment-preset').addEventListener('change', event => setEnvironment(event.target.value));
stageInputs.key.addEventListener('input', () => { keyLight.intensity = Number(stageInputs.key.value); syncStageOutputs(); });
stageInputs.fill.addEventListener('input', () => { fillLight.intensity = Number(stageInputs.fill.value); syncStageOutputs(); });
stageInputs.exposure.addEventListener('input', () => { renderer.toneMappingExposure = Number(stageInputs.exposure.value); syncStageOutputs(); });
stageInputs.fov.addEventListener('input', () => { camera.fov = Number(stageInputs.fov.value); camera.updateProjectionMatrix(); syncStageOutputs(); });
document.querySelector('#ground-visible').addEventListener('change', event => { floor.visible = event.target.checked; setStatus(event.target.checked ? 'Ground visible' : 'Ground hidden'); });
document.querySelector('#grid-visible').addEventListener('change', event => { grid.visible = event.target.checked; setStatus(event.target.checked ? 'Composition grid visible' : 'Composition grid hidden'); });
document.querySelector('#shadows-enabled').addEventListener('change', event => {
  renderer.shadowMap.enabled = event.target.checked;
  keyLight.castShadow = event.target.checked;
  setStatus(event.target.checked ? 'Stage shadows enabled' : 'Stage shadows disabled');
});
const furColors = {
  honey: { fur: 0xe7a66e, cream: 0xffe2bd },
  cocoa: { fur: 0x875b4b, cream: 0xe7c7a6 },
  snow: { fur: 0xd8dce8, cream: 0xffffff },
  lavender: { fur: 0x9a86bd, cream: 0xe1d7f2 }
};
function applyFurMaterial() {
  if (importedModel) return;
  const colors = furColors[furPalette] || furColors.honey;
  characterRoot.traverse(node => {
    if (!node.isMesh || !node.material?.color) return;
    if (['Head','Neck','UpperArm','Forearm','Thigh','Shin','Ear'].includes(node.name)) node.material.color.setHex(colors.fur);
    if (['Belly','Muzzle','Hand','Foot','Tail'].includes(node.name)) node.material.color.setHex(colors.cream);
    if (node.material.roughness !== undefined && !['EyeWhite','Pupil','EyeSpark','Nose','Mouth','Cheek','Eyebrow','InnerEar'].includes(node.name)) node.material.roughness = furRoughness;
  });
}
document.querySelector('#fur-palette').addEventListener('change', event => {
  furPalette = event.target.value;
  applyFurMaterial();
  setStatus('Character fur palette: ' + furPalette);
});
stageInputs.roughness.addEventListener('input', () => {
  furRoughness = Number(stageInputs.roughness.value);
  applyFurMaterial();
  syncStageOutputs();
});
syncStageOutputs();
setEnvironment('studio');

const expressions = {
  neutral: { mouth: [0.09, 0.035, 0.025], eyeY: 1, browY: 0, ear: 0 },
  happy: { mouth: [0.115, 0.07, 0.03], eyeY: 0.88, browY: -0.08, ear: -0.10 },
  curious: { mouth: [0.055, 0.075, 0.03], eyeY: 1.16, browY: 0.13, ear: 0.13 },
  sad: { mouth: [0.085, 0.025, 0.025], eyeY: 0.9, browY: 0.20, ear: 0.18 }
};
function setExpression(name) {
  const expression = expressions[name] || expressions.neutral;
  animatedParts.mouth.scale.set(...expression.mouth);
  animatedParts.eyes.forEach(eye => { eye.scale.y = 0.13 * expression.eyeY; });
  animatedParts.brows.forEach((brow, index) => {
    brow.rotation.z = (index === 0 ? 1 : -1) * expression.browY;
  });
  animatedParts.ears.forEach((ear, index) => {
    ear.rotation.z = (index === 0 ? 1 : -1) * (-0.18 + expression.ear);
  });
  document.querySelectorAll('[data-expression]').forEach(button =>
    button.classList.toggle('active', button.dataset.expression === name)
  );
  setStatus(`Milo expression: ${name}`);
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
document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', () => {
  currentAction = button.dataset.action;
  document.querySelectorAll('[data-action]').forEach(item => item.classList.toggle('active', item === button));
  setStatus(`Preview action: ${currentAction}`);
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
  controls.target.set(0, 1.25, 0);
  controls.update();
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  setStatus(`Camera view: ${view}`);
}
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setCameraView(button.dataset.view)));
document.querySelector('#reset-camera').addEventListener('click', () => setCameraView('perspective'));
document.querySelector('#play-toggle').addEventListener('click', event => {
  isPlaying = !isPlaying;
  event.currentTarget.textContent = isPlaying ? 'Ⅱ' : '▶';
  if (isPlaying && timelineTime >= timelineDuration) timelineTime = 0;
});
document.querySelector('#stop-button').addEventListener('click', () => {
  isPlaying = false;
  elapsed = 0;
  timelineTime = 0;
  applyPoseAt(timelineTime);
  updateTimelineUI();
  if (mixer) { mixer.stopAllAction(); if (activeClipAction) { activeClipAction.reset(); activeClipAction.play(); } }
  document.querySelector('#play-toggle').textContent = '▶';
});

document.querySelector('#import-model').addEventListener('click', () => document.querySelector('#model-file').click());
document.querySelector('#clip-select').addEventListener('change', event => {
  if (!mixer || !importedClips.length) return;
  if (activeClipAction) activeClipAction.stop();
  const clip = importedClips[Number(event.target.value)];
  if (!clip) return;
  activeClipAction = mixer.clipAction(clip);
  activeClipAction.reset().play();
  isPlaying = true;
  document.querySelector('#play-toggle').textContent = 'Ⅱ';
  setStatus(`Playing clip: ${clip.name || 'Animation'}`);
});

document.querySelector('#model-file').addEventListener('change', async event => {
  const selectedFiles = Array.from(event.target.files || []);
  const file = selectedFiles.find(item => /\.(glb|gltf)$/i.test(item.name));
  if (!file) return;
  if (!/\.glb$/i.test(file.name) && !/\.gltf$/i.test(file.name)) {
    setStatus('Please choose a .glb or .gltf character file.');
    return;
  }
  setStatus(`Loading ${file.name}…`);
  try {
    const resourceUrls = new Map();
    const objectUrls = [];
    for (const selected of selectedFiles) {
      const objectUrl = URL.createObjectURL(selected);
      objectUrls.push(objectUrl);
      resourceUrls.set(selected.name, objectUrl);
    }
    const url = resourceUrls.get(file.name);
    try {
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(requestUrl => {
        const cleanUrl = requestUrl.split(/[?#]/)[0];
        const resourceName = decodeURIComponent(cleanUrl.split('/').pop());
        return resourceUrls.get(resourceName) || requestUrl;
      });
      const loader = new GLTFLoader(manager);
      const gltf = await loader.loadAsync(url);
      const model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const boundsEmpty = bounds.isEmpty();
      const size = boundsEmpty ? new THREE.Vector3(1, 1, 1) : bounds.getSize(new THREE.Vector3());
      const center = boundsEmpty ? new THREE.Vector3() : bounds.getCenter(new THREE.Vector3());
      const floorY = boundsEmpty ? 0 : bounds.min.y;
      const maxAxis = Math.max(size.x, size.y, size.z) || 1;
      model.scale.setScalar(2.45 / maxAxis);
      model.position.set(-center.x * model.scale.x, -floorY * model.scale.y, -center.z * model.scale.z);
      actorBasePosition.copy(model.position);
      actorBaseYaw = model.rotation.y;
      if (importedObject) scene.remove(importedObject);
      if (skeletonHelper) { scene.remove(skeletonHelper); skeletonHelper = null; }
      characterRoot.visible = false;
      scene.add(model);
      importedObject = model;
      syncRootControls();
      skeletonHelper = new THREE.SkeletonHelper(model);
      skeletonHelper.visible = document.querySelector('#show-skeleton').checked;
      skeletonHelper.material.depthTest = false;
      skeletonHelper.renderOrder = 2;
      scene.add(skeletonHelper);
      if (mixer) mixer.stopAllAction();
      mixer = gltf.animations.length ? new THREE.AnimationMixer(model) : null;
      importedClips = gltf.animations;
      const clipSelect = document.querySelector('#clip-select');
      clipSelect.replaceChildren();
      if (importedClips.length) {
        importedClips.forEach((clip, index) => {
          const option = document.createElement('option');
          option.value = String(index);
          option.textContent = clip.name || `Animation ${index + 1}`;
          clipSelect.append(option);
        });
        clipSelect.disabled = false;
        activeClipAction = mixer.clipAction(importedClips[0]);
        activeClipAction.play();
      } else {
        clipSelect.add(new Option('No animation clips found', ''));
        clipSelect.disabled = true;
        activeClipAction = null;
      }
      let boneCount = 0;
      model.traverse(object => { if (object.isBone) boneCount += 1; });
      document.querySelector('#rig-info').textContent = boneCount ? `${boneCount} bones` : 'No skeletal bones';
      importedModel = true;
      document.querySelector('#fur-palette').disabled = true;
      document.querySelector('#fur-roughness').disabled = true;
      keyframes = [];
      renderKeyframeMarkers();
      timelineTime = 0;
      updateTimelineUI();
      refreshRigTree();
      document.querySelector('#model-source').textContent = file.name.length > 18 ? file.name.slice(0, 15) + '…' : file.name;
      document.querySelector('#clip-count').textContent = String(gltf.animations.length);
      document.querySelector('.inspector-title b').textContent = file.name.replace(/\.(glb|gltf)$/i, '');
      document.querySelector('.avatar').textContent = '3D';
      setStatus(`Imported ${file.name} · ${boneCount} bones · ${gltf.animations.length} animation clip(s)`);
    } finally {
      objectUrls.forEach(objectUrl => URL.revokeObjectURL(objectUrl));
    }
  } catch (error) {
    console.error(error);
    setStatus('Could not load this model. Check that the GLB/glTF file is valid.');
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
  if (mixer && importedModel && isPlaying) mixer.update(delta);
  if (keyframes.length && isPlaying) applyPoseAt(timelineTime);
  if (!importedModel && isPlaying && !keyframes.length) {
    const walking = currentAction === 'walk';
    const phase = elapsed * 7.2;
    const breath = isPlaying ? Math.sin(elapsed * 1.8) : 0;
    characterRoot.position.y = walking ? 0 : breath * 0.008;
    characterRoot.rotation.y = walking ? Math.sin(phase) * 0.035 : Math.sin(elapsed * 0.65) * 0.018;
    animatedParts.body.scale.y = 0.62 * (1 + breath * 0.012);
    animatedParts.head.rotation.z = isPlaying ? Math.sin(elapsed * (walking ? 3.6 : 0.8)) * (walking ? 0.018 : 0.025) : 0;
    animatedParts.tail.rotation.x = walking ? Math.sin(phase * 2) * 0.16 : Math.sin(elapsed * 1.7) * 0.08;

    animatedParts.legs.forEach((leg, index) => {
      const offset = index === 0 ? 0 : Math.PI;
      const legPhase = ((phase + offset) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const cycle = legPhase / (Math.PI * 2);
      let strideZ;
      let lift = 0;
      if (cycle < 0.55) {
        const stance = cycle / 0.55;
        strideZ = THREE.MathUtils.lerp(0.16, -0.16, stance);
      } else {
        const swing = (cycle - 0.55) / 0.45;
        strideZ = THREE.MathUtils.lerp(-0.16, 0.16, swing);
        lift = Math.sin(swing * Math.PI) * 0.13;
      }

      // Two-bone inverse kinematics keeps the foot at ground height in stance
      // and bends the knee naturally during the swing phase.
      const targetY = -0.585 + lift;
      const distance = THREE.MathUtils.clamp(
        Math.hypot(targetY, strideZ),
        Math.abs(leg.upperLength - leg.lowerLength) + 0.001,
        leg.upperLength + leg.lowerLength - 0.001
      );
      const targetAngle = Math.atan2(-strideZ, -targetY);
      const hipCos = THREE.MathUtils.clamp(
        (leg.upperLength ** 2 + distance ** 2 - leg.lowerLength ** 2) /
          (2 * leg.upperLength * distance),
        -1, 1
      );
      const kneeCos = THREE.MathUtils.clamp(
        (leg.upperLength ** 2 + leg.lowerLength ** 2 - distance ** 2) /
          (2 * leg.upperLength * leg.lowerLength),
        -1, 1
      );
      const hipAngle = targetAngle - Math.acos(hipCos);
      const kneeFlex = Math.PI - Math.acos(kneeCos);
      leg.hip.rotation.x = walking ? hipAngle : 0;
      leg.knee.rotation.x = walking ? kneeFlex : 0;
      leg.ankle.rotation.x = walking ? -(hipAngle + kneeFlex) : 0;
    });
    animatedParts.arms.forEach((arm, index) => {
      const offset = index === 0 ? Math.PI : 0;
      const swing = walking ? Math.sin(phase + offset) : 0;
      arm.shoulder.rotation.x = swing * 0.42;
      arm.shoulder.rotation.z = (index === 0 ? -1 : 1) * -0.08;
      arm.elbow.rotation.x = walking ? Math.max(0, -swing) * 0.3 : 0.04;
    });
  }
  if (keyframes.length && isPlaying) applyPoseAt(timelineTime);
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
