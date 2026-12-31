import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { analyzeHumanoidSkeleton, getHumanoidMappingSummary } from '../animation/skeletonMapping.js';
import { createImportedGaitRetargeter } from '../animation/importedGaitRetargeter.js';

/**
 * Character asset lifecycle and animation runtime.
 * Owns imported model replacement, resource disposal, skeleton overlay,
 * normalized root transform, semantic bone analysis, and embedded clips.
 */
export function createCharacterManager({ scene, proceduralRoot, setStatus, onCharacterLoaded }) {
  let object = null;
  let skeletonHelper = null;
  let mixer = null;
  let activeAction = null;
  let clips = [];
  let fileName = '';
  let boneCount = 0;
  let skeletonMapping = analyzeHumanoidSkeleton(null);
  let gaitRetargeter = null;
  const basePosition = new THREE.Vector3();
  let baseYaw = 0;

  function disposeObject(root) {
    if (!root) return;
    root.traverse(node => {
      if (!node.isMesh) return;
      node.geometry?.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      materials.filter(Boolean).forEach(material => {
        for (const value of Object.values(material)) if (value && value.isTexture) value.dispose();
        material.dispose();
      });
    });
  }

  function clearImportedCharacter() {
    gaitRetargeter?.reset();
    gaitRetargeter = null;
    if (mixer) mixer.stopAllAction();
    mixer = null;
    activeAction = null;
    if (skeletonHelper) {
      scene.remove(skeletonHelper);
      skeletonHelper.geometry?.dispose();
      if (Array.isArray(skeletonHelper.material)) skeletonHelper.material.forEach(item => item.dispose());
      else skeletonHelper.material?.dispose();
      skeletonHelper = null;
    }
    if (object) {
      scene.remove(object);
      disposeObject(object);
      object = null;
    }
    clips = [];
    boneCount = 0;
    skeletonMapping = analyzeHumanoidSkeleton(null);
    fileName = '';
  }

  async function loadFiles(selectedFiles) {
    const file = selectedFiles.find(item => /\.(glb|gltf)$/i.test(item.name));
    if (!file) throw new Error('Choose a .glb or .gltf character file.');
    setStatus(`Loading ${file.name}…`);
    const resourceUrls = new Map();
    const objectUrls = [];
    try {
      for (const selected of selectedFiles) {
        const objectUrl = URL.createObjectURL(selected);
        objectUrls.push(objectUrl);
        resourceUrls.set(selected.name, objectUrl);
      }
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(requestUrl => {
        const cleanUrl = requestUrl.split(/[?#]/)[0];
        const resourceName = decodeURIComponent(cleanUrl.split('/').pop());
        return resourceUrls.get(resourceName) || requestUrl;
      });
      const gltf = await new GLTFLoader(manager).loadAsync(resourceUrls.get(file.name));
      const model = gltf.scene;
      if (!model) throw new Error('The selected file contains no scene.');
      const bounds = new THREE.Box3().setFromObject(model);
      if (bounds.isEmpty()) throw new Error('The selected model has no visible geometry.');
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const maxAxis = Math.max(size.x, size.y, size.z);
      if (!Number.isFinite(maxAxis) || maxAxis <= 0) throw new Error('The model dimensions are invalid.');
      model.scale.setScalar(2.45 / maxAxis);
      model.position.set(-center.x * model.scale.x, -bounds.min.y * model.scale.y, -center.z * model.scale.z);
      model.name = file.name.replace(/\.(glb|gltf)$/i, '') || 'Imported_Character';

      const nextMapping = analyzeHumanoidSkeleton(model);
      const nextBoneCount = nextMapping.boneCount;
      model.traverse(node => {
        if (node.isMesh) {
          node.castShadow = true;
          node.receiveShadow = true;
        }
      });

      // Keep the currently loaded character until the replacement is fully validated.
      clearImportedCharacter();
      object = model;
      skeletonMapping = nextMapping;
      basePosition.copy(model.position);
      baseYaw = model.rotation.y;
      scene.add(model);
      proceduralRoot.visible = false;
      clips = gltf.animations || [];
      boneCount = nextBoneCount;
      fileName = file.name;
      mixer = clips.length ? new THREE.AnimationMixer(model) : null;
      gaitRetargeter = createImportedGaitRetargeter(skeletonMapping, model);

      skeletonHelper = new THREE.SkeletonHelper(model);
      skeletonHelper.name = 'Imported_Skeleton_Overlay';
      skeletonHelper.visible = document.querySelector('#show-skeleton').checked;
      skeletonHelper.material.depthTest = false;
      skeletonHelper.renderOrder = 2;
      scene.add(skeletonHelper);

      const clipSelect = document.querySelector('#clip-select');
      clipSelect.replaceChildren();
      if (clips.length) {
        clips.forEach((clip, index) => {
          const option = document.createElement('option');
          option.value = String(index);
          option.textContent = clip.name || `Animation ${index + 1}`;
          clipSelect.append(option);
        });
        clipSelect.disabled = false;
        activeAction = mixer.clipAction(clips[0]);
        activeAction.play();
      } else {
        clipSelect.add(new Option('No animation clips found', ''));
        clipSelect.disabled = true;
      }
      const mappingSummary = getHumanoidMappingSummary(skeletonMapping);
      const gaitEnabled = Boolean(gaitRetargeter?.enabled);
      const gaitMissing = gaitRetargeter?.missing || [];
      onCharacterLoaded?.({ fileName, boneCount, clipCount: clips.length, skeletonMapping, mappingSummary, gaitEnabled, gaitMissing });
      return { fileName, boneCount, clipCount: clips.length, skeletonMapping, mappingSummary, gaitEnabled, gaitMissing };
    } finally {
      objectUrls.forEach(url => URL.revokeObjectURL(url));
    }
  }

  function playClip(index) {
    if (!mixer || !clips.length) return null;
    const clip = clips[index];
    if (!clip) return null;
    if (activeAction) activeAction.stop();
    activeAction = mixer.clipAction(clip);
    activeAction.reset().play();
    return clip;
  }
  function restart() {
    if (!mixer || !activeAction) return;
    mixer.stopAllAction();
    activeAction.reset().play();
  }

  return {
    loadFiles,
    clearImported: () => {
      clearImportedCharacter();
      proceduralRoot.visible = true;
      const clipSelect = document.querySelector('#clip-select');
      clipSelect.replaceChildren(new Option('No imported clips', ''));
      clipSelect.disabled = true;
    },
    playClip,
    restart,
    update: (delta, gait = null) => {
      // Remove last frame's overlay before the mixer writes this frame's clip pose.
      gaitRetargeter?.beginFrame();
      mixer?.update(delta);
      const result = gait?.jumpPose
        ? gaitRetargeter?.applyJump(gait.jumpPose)
        : gaitRetargeter?.apply(gait?.phase, Boolean(gait?.walking), gait?.dynamics || null);
      return result || { enabled: false, applied: 0, missing: [] };
    },
    get importedGaitEnabled() { return Boolean(gaitRetargeter?.enabled); },
    setSkeletonVisible: visible => { if (skeletonHelper) skeletonHelper.visible = visible; },
    get isImported() { return Boolean(object); },
    get object() { return object; },
    get root() { return object || proceduralRoot; },
    get basePosition() { return basePosition; },
    get baseYaw() { return baseYaw; },
    get clips() { return clips; },
    get boneCount() { return boneCount; },
    get skeletonMapping() { return skeletonMapping; },
    get fileName() { return fileName; }
  };
}
