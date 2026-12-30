import * as THREE from 'three';
import { STAGE_PRESETS } from './stagePresets.js';

const FUR_COLORS = Object.freeze({
  honey: Object.freeze({ fur: 0xe7a66e, cream: 0xffe2bd }),
  cocoa: Object.freeze({ fur: 0x875b4b, cream: 0xe7c7a6 }),
  snow: Object.freeze({ fur: 0xd8dce8, cream: 0xffffff }),
  lavender: Object.freeze({ fur: 0x9a86bd, cream: 0xe1d7f2 })
});

/**
 * Owns stage look, lighting, camera lens, stage visibility and Milo material
 * settings. Project persistence goes through getState/applyState, not DOM reads.
 */
export function createStageController({
  scene, camera, renderer, keyLight, fillLight, floor, grid,
  characterRoot, isImportedModel, setStatus
}) {
  let activeEnvironment = 'studio';
  let furPalette = 'honey';
  let furRoughness = 0.78;
  const inputs = {
    key: document.querySelector('#key-intensity'),
    fill: document.querySelector('#fill-intensity'),
    exposure: document.querySelector('#exposure'),
    fov: document.querySelector('#camera-fov'),
    roughness: document.querySelector('#fur-roughness')
  };

  function syncOutputs() {
    document.querySelector('#key-intensity-value').textContent = Number(inputs.key.value).toFixed(1);
    document.querySelector('#fill-intensity-value').textContent = Number(inputs.fill.value).toFixed(1);
    document.querySelector('#exposure-value').textContent = Number(inputs.exposure.value).toFixed(2);
    document.querySelector('#camera-fov-value').textContent = inputs.fov.value + '°';
    document.querySelector('#fur-roughness-value').textContent = Number(inputs.roughness.value).toFixed(2);
  }

  function setEnvironment(name) {
    const preset = STAGE_PRESETS[name] || STAGE_PRESETS.studio;
    activeEnvironment = Object.hasOwn(STAGE_PRESETS, name) ? name : 'studio';
    scene.background.setHex(preset.background);
    scene.fog.color.setHex(preset.fog);
    floor.material.color.setHex(preset.floor);
    keyLight.color.setHex(preset.key);
    fillLight.color.setHex(preset.fill);
    keyLight.intensity = preset.keyPower;
    fillLight.intensity = preset.fillPower;
    inputs.key.value = String(preset.keyPower);
    inputs.fill.value = String(preset.fillPower);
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
