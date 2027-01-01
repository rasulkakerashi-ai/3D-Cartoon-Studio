import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Owns the WebGL viewport and the persistent scene graph.
 * Feature systems receive these objects; they do not construct competing scenes.
 */
export function createStudioRuntime(viewport) {
  if (!viewport) throw new Error('Studio viewport element was not found.');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b2232);
  scene.fog = new THREE.Fog(0x1b2232, 10, 24);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(4.4, 3.1, 6.8);

  // Preserve the WebGL drawing buffer only for automated film capture. Keeping
  // it disabled during normal editing avoids the permanent GPU readback cost.
  const captureMode = new URLSearchParams(window.location.search).has('capture');
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
    preserveDrawingBuffer: captureMode
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D studio viewport');
  viewport.prepend(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.25, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 3;
  controls.maxDistance = 11;
  controls.maxPolarAngle = Math.PI * 0.49;

  const keyLight = new THREE.DirectionalLight(0xffe1c2, 3.1);
  keyLight.name = 'Studio_Key_Light';
  keyLight.position.set(-4, 7, 5);
  keyLight.castShadow = true;
  // Keep the shadow frustum centered on the character instead of the floor.
  // A modest map and soft PCF filtering balance clean contact shadows with
  // older integrated GPUs and entry-level graphics cards.
  keyLight.target.position.set(0, 1.05, 0);
  scene.add(keyLight.target);
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.00012;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.radius = 3;
  Object.assign(keyLight.shadow.camera, {
    near: 0.5, far: 24,
    left: -4.5, right: 4.5, top: 5.2, bottom: -3.8
  });
  keyLight.shadow.camera.updateProjectionMatrix();
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x8e9dff, 2.2);
  rimLight.name = 'Studio_Rim_Light';
  rimLight.position.set(4, 4, -4);
  scene.add(rimLight);

  const fillLight = new THREE.HemisphereLight(0xc9d8ff, 0x59465b, 2.0);
  fillLight.name = 'Studio_Fill_Light';
  scene.add(fillLight);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(12, 64),
    new THREE.MeshStandardMaterial({ color: 0x343b50, roughness: 0.88 })
  );
  floor.name = 'Stage_Ground';
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.035;
  floor.receiveShadow = true;
  scene.add(floor);

  const grid = new THREE.GridHelper(18, 36, 0x59617a, 0x3e465d);
  grid.name = 'Composition_Grid';
  grid.position.y = -0.025;
  grid.material.transparent = true;
  grid.material.opacity = 0.28;
  scene.add(grid);

  return { scene, camera, renderer, controls, keyLight, rimLight, fillLight, floor, grid };
}
