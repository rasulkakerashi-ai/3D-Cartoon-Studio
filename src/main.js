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

scene.add(new THREE.HemisphereLight(0xc9d8ff, 0x59465b, 2.0));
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
let currentAction = 'idle';
let isPlaying = true;
let elapsed = 0;
let quality = 'balanced';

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
  const torso = ellipsoid(characterRoot, 'Body', fur, [0, 1.05, 0], [0.48, 0.66, 0.34]);
  ellipsoid(characterRoot, 'Belly', cream, [0, 1.03, 0.285], [0.32, 0.43, 0.105]);
  const head = new THREE.Group();
  head.position.set(0, 1.92, 0.015);
  characterRoot.add(head);
  ellipsoid(head, 'Head', fur, [0, 0.18, 0], [0.58, 0.54, 0.48]);
  ellipsoid(head, 'Muzzle', cream, [0, -0.04, 0.39], [0.31, 0.2, 0.19]);
  ellipsoid(head, 'Nose', 0x5c3c4a, [0, 0.025, 0.56], [0.075, 0.055, 0.045]);
  for (const side of [-1, 1]) {
    const ear = ellipsoid(head, 'Ear', fur, [side * 0.34, 0.72, -0.01], [0.16, 0.47, 0.13]);
    ear.rotation.z = side * -0.18;
    const inner = ellipsoid(head, 'InnerEar', 0xd8797f, [side * 0.34, 0.73, 0.105], [0.085, 0.33, 0.035]);
    inner.rotation.z = side * -0.18;
    ellipsoid(head, 'Eye', 0xffffff, [side * 0.225, 0.24, 0.414], [0.105, 0.13, 0.075]);
    ellipsoid(head, 'Pupil', dark, [side * 0.225, 0.235, 0.48], [0.052, 0.077, 0.035]);
    ellipsoid(head, 'EyeSpark', 0xffffff, [side * 0.245, 0.27, 0.509], [0.019, 0.025, 0.012]);
  }
  const arms = [];
  const legs = [];
  for (const side of [-1, 1]) {
    const arm = ellipsoid(characterRoot, 'Arm', fur, [side * 0.53, 1.25, 0.02], [0.16, 0.43, 0.17]);
    arm.rotation.z = side * -0.22;
    arms.push(arm);
    ellipsoid(characterRoot, 'Hand', cream, [side * 0.62, 0.88, 0.05], [0.16, 0.15, 0.16]);
    const leg = ellipsoid(characterRoot, 'Leg', fur, [side * 0.22, 0.43, 0.02], [0.19, 0.34, 0.2]);
    legs.push(leg);
    ellipsoid(characterRoot, 'Foot', 0x76505a, [side * 0.22, 0.13, 0.15], [0.22, 0.13, 0.31]);
  }
  ellipsoid(characterRoot, 'Tail', cream, [0, 0.93, -0.39], [0.23, 0.23, 0.23]);
  animatedParts.head = head;
  animatedParts.arms = arms;
  animatedParts.legs = legs;
  animatedParts.body = torso;
}
makeMilo();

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
});
document.querySelector('#stop-button').addEventListener('click', () => {
  isPlaying = false;
  elapsed = 0;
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
  const file = event.target.files?.[0];
  if (!file) return;
  if (!/\.glb$/i.test(file.name) && !/\.gltf$/i.test(file.name)) {
    setStatus('Please choose a .glb or .gltf character file.');
    return;
  }
  setStatus(`Loading ${file.name}…`);
  try {
    const url = URL.createObjectURL(file);
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(url);
      const model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const maxAxis = Math.max(size.x, size.y, size.z) || 1;
      model.scale.setScalar(2.45 / maxAxis);
      model.position.set(-center.x * model.scale.x, -bounds.min.y * model.scale.y, -center.z * model.scale.z);
      if (importedObject) scene.remove(importedObject);
      characterRoot.visible = false;
      scene.add(model);
      importedObject = model;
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
      importedModel = true;
      document.querySelector('#model-source').textContent = file.name.length > 18 ? file.name.slice(0, 15) + '…' : file.name;
      document.querySelector('#clip-count').textContent = String(gltf.animations.length);
      document.querySelector('.inspector-title b').textContent = file.name.replace(/\.(glb|gltf)$/i, '');
      document.querySelector('.avatar').textContent = '3D';
      setStatus(`Imported ${file.name} · ${gltf.animations.length} animation clip(s)`);
    } finally {
      URL.revokeObjectURL(url);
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
  if (isPlaying) elapsed += delta;
  if (mixer && importedModel && isPlaying) mixer.update(delta);
  if (!importedModel) {
    const phase = elapsed * (currentAction === 'walk' ? 7 : 1.7);
    const walking = currentAction === 'walk' && isPlaying;
    characterRoot.position.y = walking ? Math.abs(Math.sin(phase * 2)) * 0.055 : Math.sin(phase) * 0.025;
    characterRoot.rotation.y = walking ? Math.sin(phase) * 0.055 : Math.sin(phase * 0.5) * 0.035;
    animatedParts.head.rotation.z = Math.sin(phase * 0.5) * 0.025;
    animatedParts.arms.forEach((arm, index) => {
      const side = index === 0 ? -1 : 1;
      arm.rotation.z = side * (walking ? -0.22 + Math.sin(phase + index * Math.PI) * 0.5 : -0.22 + Math.sin(phase * 0.7) * 0.035);
    });
    animatedParts.legs.forEach((leg, index) => {
      leg.rotation.x = walking ? Math.sin(phase + index * Math.PI) * 0.55 : 0;
    });
  }
  controls.update();
  renderer.render(scene, camera);
  document.querySelector('#timecode').textContent = new Date(elapsed * 1000).toISOString().slice(11, 19);
  document.querySelector('#playhead').style.left = `${(elapsed % 10) * 10}%`;
}
animate();
loadingLabel?.remove();
setStatus('3D viewport initialized · Milo ready');
