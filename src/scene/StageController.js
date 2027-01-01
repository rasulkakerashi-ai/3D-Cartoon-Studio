import * as THREE from 'three';
import { STAGE_PRESETS } from './stagePresets.js';

const FUR_COLORS = Object.freeze({
  honey: Object.freeze({ fur: 0xe7a66e, cream: 0xffe2bd }),
  cocoa: Object.freeze({ fur: 0x875b4b, cream: 0xe7c7a6 }),
  snow: Object.freeze({ fur: 0xd8dce8, cream: 0xffffff }),
  lavender: Object.freeze({ fur: 0x9a86bd, cream: 0xe1d7f2 })
});

function createForestSet(scene) {
  const group = new THREE.Group();
  group.name = 'Forest_Set';
  const trunkGeometry = new THREE.CylinderGeometry(0.13, 0.19, 1.45, 7);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x765039, roughness: 1 });
  const foliageGeometry = new THREE.ConeGeometry(0.9, 1.55, 7);
  const foliageMaterial = new THREE.MeshStandardMaterial({ color: 0x39734b, roughness: 0.96 });
  const foliageLight = new THREE.MeshStandardMaterial({ color: 0x5b9254, roughness: 0.96 });
  const trees = [
    [-4.7, -3.2, 1.0], [-3.1, -5.0, 0.78], [-1.4, -5.8, 0.9],
    [1.8, -5.6, 0.92], [3.8, -4.8, 0.82], [5.0, -2.8, 1.05],
    [-5.2, 0.2, 0.72], [5.4, 0.8, 0.76]
  ];
  const trunk = new THREE.InstancedMesh(trunkGeometry, trunkMaterial, trees.length);
  const leaves = new THREE.InstancedMesh(foliageGeometry, foliageMaterial, trees.length * 2);
  const upperLeaves = new THREE.InstancedMesh(foliageGeometry, foliageLight, trees.length);
  const dummy = new THREE.Object3D();
  let leafIndex = 0;
  trees.forEach(([x, z, scale], index) => {
    dummy.position.set(x, 0.72 * scale, z);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    trunk.setMatrixAt(index, dummy.matrix);
    for (let tier = 0; tier < 2; tier++) {
      dummy.position.set(x, (1.55 + tier * 0.55) * scale, z);
      dummy.scale.set(scale * (1.12 - tier * 0.22), scale * (1.05 - tier * 0.08), scale * (1.12 - tier * 0.22));
      dummy.updateMatrix();
      leaves.setMatrixAt(leafIndex++, dummy.matrix);
    }
    dummy.position.set(x, 2.45 * scale, z);
    dummy.scale.setScalar(scale * 0.66);
    dummy.updateMatrix();
    upperLeaves.setMatrixAt(index, dummy.matrix);
  });
  group.add(trunk, leaves, upperLeaves);

  const bushGeometry = new THREE.IcosahedronGeometry(0.48, 1);
  const bushMaterial = new THREE.MeshStandardMaterial({ color: 0x4d8050, roughness: 1 });
  const bushes = new THREE.InstancedMesh(bushGeometry, bushMaterial, 10);
  const bushSpots = [[-3.7, -0.3], [-2.9, 1.1], [-4.4, 2.0], [3.5, -0.2], [4.1, 1.4], [2.8, 2.2], [-1.9, -3.0], [2.1, -3.4], [-5.5, -1.6], [5.6, -1.2]];
  bushSpots.forEach(([x, z], index) => {
    dummy.position.set(x, 0.28, z);
    dummy.scale.set(0.9 + (index % 3) * 0.12, 0.62, 0.85);
    dummy.rotation.y = index * 0.7;
    dummy.updateMatrix();
    bushes.setMatrixAt(index, dummy.matrix);
  });
  group.add(bushes);

  const stoneGeometry = new THREE.DodecahedronGeometry(0.22, 0);
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0x9a987e, roughness: 1 });
  const stones = new THREE.InstancedMesh(stoneGeometry, stoneMaterial, 7);
  for (let index = 0; index < 7; index++) {
    dummy.position.set((index % 2 ? 0.42 : -0.42) * (1 + index * 0.12), 0.04, -0.9 - index * 0.72);
    dummy.scale.set(1.3, 0.34, 0.85);
    dummy.rotation.set(0.08, index * 0.4, 0.06);
    dummy.updateMatrix();
    stones.setMatrixAt(index, dummy.matrix);
  }
  group.add(stones);
  group.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
  });
  group.visible = false;
  scene.add(group);
  return group;
}

/**
 * Owns stage look, lighting, camera lens, stage visibility and Milo material
 * settings. Project persistence goes through getState/applyState, not DOM reads.
 */
export function createStageController({
  scene, camera, renderer, keyLight, rimLight, fillLight, floor, grid,
  characterRoot, isImportedModel, setStatus
}) {
  let activeEnvironment = 'studio';
  let furPalette = 'honey';
  let furRoughness = 0.78;
  const forestSet = createForestSet(scene);
  const inputs = {
    key: document.querySelector('#key-intensity'),
    fill: document.querySelector('#fill-intensity'),
    rim: document.querySelector('#rim-intensity'),
    exposure: document.querySelector('#exposure'),
    fov: document.querySelector('#camera-fov'),
    roughness: document.querySelector('#fur-roughness')
  };

  function syncOutputs() {
    document.querySelector('#key-intensity-value').textContent = Number(inputs.key.value).toFixed(1);
    document.querySelector('#fill-intensity-value').textContent = Number(inputs.fill.value).toFixed(1);
    document.querySelector('#rim-intensity-value').textContent = Number(inputs.rim.value).toFixed(1);
    document.querySelector('#exposure-value').textContent = Number(inputs.exposure.value).toFixed(2);
    document.querySelector('#camera-fov-value').textContent = inputs.fov.value + '°';
    document.querySelector('#fur-roughness-value').textContent = Number(inputs.roughness.value).toFixed(2);
  }

  function setEnvironment(name) {
    const preset = STAGE_PRESETS[name] || STAGE_PRESETS.studio;
    activeEnvironment = Object.hasOwn(STAGE_PRESETS, name) ? name : 'studio';
    scene.background.setHex(preset.background);
    scene.fog.color.setHex(preset.fog);
    scene.fog.near = preset.fogNear ?? 10;
    scene.fog.far = preset.fogFar ?? 24;
    floor.material.color.setHex(preset.floor);
    keyLight.color.setHex(preset.key);
    fillLight.color.setHex(preset.fill);
    rimLight.color.setHex(preset.rim ?? 0x8e9dff);
    rimLight.intensity = preset.rimPower ?? 1.4;
    keyLight.intensity = preset.keyPower;
    fillLight.intensity = preset.fillPower;
    keyLight.position.set(...(preset.keyPosition || [-4, 7, 5]));
    forestSet.visible = activeEnvironment === 'forest';
    inputs.key.value = String(preset.keyPower);
    inputs.fill.value = String(preset.fillPower);
    inputs.rim.value = String(rimLight.intensity);
    document.querySelector('#environment-preset').value = activeEnvironment;
    syncOutputs();
    setStatus('Environment: ' + activeEnvironment);
  }

  function applyFurMaterial() {
    if (isImportedModel()) return;
    const colors = FUR_COLORS[furPalette] || FUR_COLORS.honey;
    characterRoot.traverse(node => {
      if (!node.isMesh || !node.material?.color) return;
      if (['Head','Neck','UpperArm','Forearm','Thigh','Shin','Ear'].includes(node.name)) node.material.color.setHex(colors.fur);
      if (['Belly','Muzzle','Hand','Foot','Tail'].includes(node.name)) node.material.color.setHex(colors.cream);
      if (node.material.roughness !== undefined && !['EyeWhite','Pupil','EyeSpark','Nose','Mouth','Cheek','Eyebrow','InnerEar'].includes(node.name)) {
        node.material.roughness = furRoughness;
      }
    });
  }

  function getState() {
    return {
      environment: activeEnvironment,
      keyIntensity: keyLight.intensity,
      fillIntensity: fillLight.intensity,
      rimIntensity: rimLight.intensity,
      exposure: renderer.toneMappingExposure,
      fov: camera.fov,
      ground: floor.visible,
      grid: grid.visible,
      shadows: renderer.shadowMap.enabled,
      furPalette,
      furRoughness
    };
  }

  function applyState(stage = {}) {
    if (Object.hasOwn(STAGE_PRESETS, stage.environment)) setEnvironment(stage.environment);
    if (Number.isFinite(stage.keyIntensity)) keyLight.intensity = THREE.MathUtils.clamp(stage.keyIntensity, 0, 5);
    if (Number.isFinite(stage.fillIntensity)) fillLight.intensity = THREE.MathUtils.clamp(stage.fillIntensity, 0, 4);
    if (Number.isFinite(stage.rimIntensity)) rimLight.intensity = THREE.MathUtils.clamp(stage.rimIntensity, 0, 4);
    if (Number.isFinite(stage.exposure)) renderer.toneMappingExposure = THREE.MathUtils.clamp(stage.exposure, 0.6, 1.8);
    if (Number.isFinite(stage.fov)) {
      camera.fov = THREE.MathUtils.clamp(stage.fov, 24, 60);
      camera.updateProjectionMatrix();
    }
    floor.visible = stage.ground !== false;
    grid.visible = stage.grid !== false;
    renderer.shadowMap.enabled = stage.shadows !== false;
    keyLight.castShadow = renderer.shadowMap.enabled;
    furPalette = Object.hasOwn(FUR_COLORS, stage.furPalette) ? stage.furPalette : 'honey';
    furRoughness = Number.isFinite(stage.furRoughness) ? THREE.MathUtils.clamp(stage.furRoughness, 0.2, 1) : 0.78;
    document.querySelector('#environment-preset').value = activeEnvironment;
    document.querySelector('#ground-visible').checked = floor.visible;
    document.querySelector('#grid-visible').checked = grid.visible;
    document.querySelector('#shadows-enabled').checked = renderer.shadowMap.enabled;
    document.querySelector('#fur-palette').value = furPalette;
    inputs.key.value = String(keyLight.intensity);
    inputs.fill.value = String(fillLight.intensity);
    inputs.rim.value = String(rimLight.intensity);
    inputs.exposure.value = String(renderer.toneMappingExposure);
    inputs.fov.value = String(camera.fov);
    inputs.roughness.value = String(furRoughness);
    applyFurMaterial();
    syncOutputs();
  }

  function bindControls() {
    document.querySelector('#environment-preset').addEventListener('change', event => setEnvironment(event.target.value));
    inputs.key.addEventListener('input', () => { keyLight.intensity = Number(inputs.key.value); syncOutputs(); });
    inputs.fill.addEventListener('input', () => { fillLight.intensity = Number(inputs.fill.value); syncOutputs(); });
    inputs.rim.addEventListener('input', () => { rimLight.intensity = Number(inputs.rim.value); syncOutputs(); });
    inputs.exposure.addEventListener('input', () => { renderer.toneMappingExposure = Number(inputs.exposure.value); syncOutputs(); });
    inputs.fov.addEventListener('input', () => {
      camera.fov = Number(inputs.fov.value);
      camera.updateProjectionMatrix();
      syncOutputs();
    });
    document.querySelector('#ground-visible').addEventListener('change', event => {
      floor.visible = event.target.checked;
      setStatus(event.target.checked ? 'Ground visible' : 'Ground hidden');
    });
    document.querySelector('#grid-visible').addEventListener('change', event => {
      grid.visible = event.target.checked;
      setStatus(event.target.checked ? 'Composition grid visible' : 'Composition grid hidden');
    });
    document.querySelector('#shadows-enabled').addEventListener('change', event => {
      renderer.shadowMap.enabled = event.target.checked;
      keyLight.castShadow = event.target.checked;
      setStatus(event.target.checked ? 'Stage shadows enabled' : 'Stage shadows disabled');
    });
    document.querySelector('#fur-palette').addEventListener('change', event => {
      furPalette = event.target.value;
      applyFurMaterial();
      setStatus('Character fur palette: ' + furPalette);
    });
    inputs.roughness.addEventListener('input', () => {
      furRoughness = Number(inputs.roughness.value);
      applyFurMaterial();
      syncOutputs();
    });
    syncOutputs();
  }

  return { bindControls, setEnvironment, getState, applyState, applyFurMaterial };
}
