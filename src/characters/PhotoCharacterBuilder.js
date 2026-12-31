import * as THREE from 'three';

/**
 * Photo-assisted procedural character builder.
 * Human and animal silhouettes are built independently: human characters never
 * inherit animal muzzles, ears, or tails. A face crop is extracted from portrait
 * photos; the body remains a stylized, editable procedural estimate.
 */
export function normalizePhotoFraming(framing = {}, portrait = true) {
  const finite = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  return {
    x: THREE.MathUtils.clamp(finite(framing.x, 50), 0, 100),
    y: THREE.MathUtils.clamp(finite(framing.y, portrait ? 13 : 30), 0, 100),
    zoom: THREE.MathUtils.clamp(finite(framing.zoom, 1.35), 0.8, 2.4)
  };
}

export function validatePhotoCharacterPackage(value) {
  if (!value || typeof value !== 'object' ||
      value.format !== '3d-cartoon-studio-character' ||
      ![1, 2].includes(value.version) ||
      !['human', 'animal'].includes(value.kind) ||
      !['toon', 'chibi', 'stylized'].includes(value.style) ||
      typeof value.imageDataUrl !== 'string' ||
      !/^data:image\/(png|jpeg|webp);base64,/i.test(value.imageDataUrl) ||
      value.imageDataUrl.length > 25 * 1024 * 1024) {
    throw new Error('This character package is invalid, unsupported, or too large.');
  }
  return {
    ...value,
    sourceName: typeof value.sourceName === 'string' ? value.sourceName.slice(0, 180) : 'character-reference.png',
    framing: normalizePhotoFraming(value.framing || {})
  };
}

async function decodePhoto(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch { /* use image element fallback */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function renderPhotoFaceCrop(bitmap, canvas, framing = {}) {
  const width = bitmap.width;
  const height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare the photo texture.');

  // Full-body portrait: take the upper central head region. Landscape and
  // square images use a centered upper crop, suitable for close-up portraits.
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) throw new Error('The selected photo has invalid dimensions.');
  const portrait = height / width > 1.25;
  const normalized = normalizePhotoFraming(framing, portrait);
  const zoom = normalized.zoom;
  const centerX = normalized.x / 100;
  const centerY = normalized.y / 100;
  const baseSide = Math.min(width * (portrait ? 0.43 : 0.72), height * (portrait ? 0.29 : 0.72));
  const side = Math.min(Math.max(32, baseSide / zoom), width, height);
  const sx = THREE.MathUtils.clamp(width * centerX - side / 2, 0, width - side);
  const sy = THREE.MathUtils.clamp(height * centerY - side / 2, 0, height - side);
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.save();
  context.beginPath();
  if (typeof context.roundRect === 'function') {
    context.roundRect(0, 0, canvas.width, canvas.height, Math.min(canvas.width, canvas.height) * 0.11);
  } else {
    context.rect(0, 0, canvas.width, canvas.height);
  }
  context.clip();
  context.drawImage(bitmap, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
  context.restore();
}

export async function buildPhotoCharacter({ file, kind = 'human', style = 'toon', framing = {} }) {
  if (!(file instanceof Blob) || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a supported image file (PNG, JPG or WebP).');
  }
  if (file.size > 18 * 1024 * 1024) throw new Error('Image is larger than 18 MB. Choose a smaller photo.');
  if (!['human', 'animal'].includes(kind)) throw new Error('Choose Human or Animal character.');
  if (!['toon', 'chibi', 'stylized'].includes(style)) throw new Error('Choose a supported character style.');

  // Keep style proportions explicit and consistent across human and animal rigs.
  // Leg scaling is compensated at the hip so the ankle pivot stays at the same
  // world-space floor height and the gait solver receives the measured lengths.
  const proportions = {
    toon: { head: 1, arm: 1, leg: 1 },
    chibi: { head: 1.18, arm: 0.90, leg: 0.94 },
    stylized: { head: 0.94, arm: 1.02, leg: 1.02 }
  }[style];

  const bitmap = await decodePhoto(file);
  if (!bitmap.width || !bitmap.height) {
    bitmap.close?.();
    throw new Error('The selected image could not be decoded.');
  }
  if (bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > 32_000_000) {
    bitmap.close?.();
    throw new Error('This photo is too large to process safely. Resize it to at most 8192 px per side and 32 megapixels.');
  }

  const isHuman = kind === 'human';
  const root = new THREE.Group();
  root.name = isHuman ? 'Photo_Human_Character' : 'Photo_Animal_Character';
  const rig = [];
  const colors = isHuman
    ? { skin: 0xc98e70, shirt: 0x242936, pants: 0x315b91, shoes: 0xe9e9e9, hair: 0x302a2a, accent: 0x493b3b }
    : { skin: 0xb9825e, shirt: 0xb9825e, pants: 0x9a6d4d, shoes: 0x503b38, hair: 0x503b38, accent: 0xd98b85 };
  const mat = (color, roughness = 0.82) => new THREE.MeshStandardMaterial({ color, roughness });
  const sphere = (parent, name, color, position, scale, materialOptions = {}) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), mat(color, materialOptions.roughness));
    mesh.name = name;
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const capsule = (parent, name, color, length, radius, position) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, 14), mat(color));
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const joint = (parent, name, color, radius, position = [0, 0, 0]) => sphere(parent, name, color, position, [radius, radius, radius], { roughness: 0.9 });
  const ring = (parent, name, color, radius, tube, position, rotation = [Math.PI / 2, 0, 0]) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 24), mat(color));
    mesh.name = name;
    mesh.position.set(...position);
    mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Torso is deliberately different for humans and animals.
  sphere(root, 'Body', colors.shirt, [0, 1.08, 0], isHuman ? [0.43, 0.55, 0.27] : [0.43, 0.57, 0.29]);
  if (!isHuman) sphere(root, 'Belly', 0xe9c9a7, [0, 1.04, 0.255], [0.28, 0.36, 0.075]);
  sphere(root, 'Neck', colors.skin, [0, 1.52, 0], [0.17, 0.20, 0.17]);
  if (isHuman) {
    // Small low-poly clothing accents give the torso a readable finished design.
    ring(root, 'Shirt_Collar', 0xddd4c8, 0.155, 0.035, [0, 1.51, 0.035]);
    sphere(root, 'Shirt_Button_1', 0xd8c9a8, [0, 1.25, 0.274], [0.018, 0.018, 0.012]);
    sphere(root, 'Shirt_Button_2', 0xd8c9a8, [0, 1.13, 0.274], [0.018, 0.018, 0.012]);
    sphere(root, 'Shirt_Button_3', 0xd8c9a8, [0, 1.01, 0.274], [0.018, 0.018, 0.012]);
    sphere(root, 'Belt', 0x493d35, [0, 0.79, 0], [0.405, 0.055, 0.278]);
    sphere(root, 'Belt_Buckle', 0xd5b66e, [0, 0.79, 0.286], [0.075, 0.052, 0.018]);
  } else {
    sphere(root, 'Neck_Bib', 0xf1d8b8, [0, 1.43, 0.18], [0.19, 0.18, 0.07]);
  }

  const head = new THREE.Group();
  head.name = 'Head_Rig';
  head.position.set(0, 1.75, 0);
  root.add(head);
  rig.push(head);
  sphere(head, 'Head', isHuman ? colors.skin : 0xe9c9a7, [0, 0.16, 0], isHuman ? [0.39, 0.49, 0.34] : [0.49, 0.51, 0.43]);

  if (isHuman) {
    // Human facial structure: no animal muzzle, no animal nose button.
    sphere(head, 'Ear_L', colors.skin, [-0.385, 0.14, 0.015], [0.075, 0.115, 0.065]);
    sphere(head, 'Ear_R', colors.skin, [0.385, 0.14, 0.015], [0.075, 0.115, 0.065]);
    sphere(head, 'Nose_Bridge', colors.skin, [0, 0.09, 0.337], [0.055, 0.115, 0.045]);
    sphere(head, 'Nose_Tip', 0xb97965, [0, 0.015, 0.37], [0.065, 0.045, 0.045]);
    sphere(head, 'Hair_Cap', colors.hair, [0, 0.49, -0.025], [0.405, 0.205, 0.35]);
    sphere(head, 'Hair_Front', colors.hair, [0, 0.43, 0.22], [0.31, 0.10, 0.15]);
    for (const sideSign of [-1, 1]) {
      const lock = sphere(head, 'Hair_Lock', colors.hair, [sideSign * 0.29, 0.34, 0.205], [0.105, 0.19, 0.13]);
      lock.rotation.z = sideSign * -0.28;
      sphere(head, 'Ear_Inner', 0xa96f60, [sideSign * 0.39, 0.14, 0.071], [0.035, 0.065, 0.018]);
      sphere(head, 'Cheek_Blush', 0xd88d83, [sideSign * 0.245, 0.015, 0.333], [0.075, 0.035, 0.014]);
    }
  } else {
    sphere(head, 'Muzzle', 0xe9c9a7, [0, -0.02, 0.34], [0.24, 0.16, 0.14]);
    sphere(head, 'Nose', colors.hair, [0, 0.06, 0.50], [0.06, 0.045, 0.035]);
    for (const sideSign of [-1, 1]) {
      const ear = sphere(head, 'Ear', colors.shirt, [sideSign * 0.32, 0.68, -0.015], [0.14, 0.34, 0.12]);
      ear.rotation.z = sideSign * -0.2;
      sphere(head, 'InnerEar', colors.accent, [sideSign * 0.32, 0.68, 0.09], [0.07, 0.24, 0.025]);
    }
  }

  const sourceDimensions = [bitmap.width, bitmap.height];
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 512;
  faceCanvas.height = 512;
  try {
    renderPhotoFaceCrop(bitmap, faceCanvas, framing);
  } finally {
    bitmap.close?.();
  }
  const faceTexture = new THREE.CanvasTexture(faceCanvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  faceTexture.anisotropy = 4;
  const face = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32, 0, Math.PI, 0, Math.PI),
    new THREE.MeshBasicMaterial({ map: faceTexture, side: THREE.DoubleSide, depthWrite: false })
  );
  face.name = 'Photo_Face_Texture';
  face.position.set(0, 0.16, 0);
  face.scale.set(
    isHuman ? 0.392 : 0.492,
    isHuman ? 0.492 : 0.512,
    isHuman ? 0.342 : 0.432
  );
  head.add(face);

  const eyes = [];
  const brows = [];
  const pupils = [];
  const ears = [];
  if (isHuman) {
    // Layer subtle cartoon features above the photo texture to add depth.
    for (const sideSign of [-1, 1]) {
      const eyeX = sideSign * 0.145;
      eyes.push(sphere(head, 'Human_Eye_White', 0xf7f3ed, [eyeX, 0.265, 0.354], [0.064, 0.041, 0.022]));
      sphere(head, 'Human_Iris', 0x59443a, [eyeX, 0.264, 0.375], [0.027, 0.030, 0.012]);
      pupils.push(sphere(head, 'Human_Pupil', 0x171719, [eyeX, 0.264, 0.385], [0.013, 0.018, 0.008]));
      brows.push(sphere(head, 'Human_Eyebrow', colors.hair, [eyeX, 0.345, 0.357], [0.075, 0.014, 0.014]));
      sphere(head, 'Human_Eye_Highlight', 0xffffff, [eyeX - sideSign * 0.009, 0.273, 0.389], [0.009, 0.010, 0.006]);
    }
    sphere(head, 'Human_Smile', 0x75463f, [0, -0.105, 0.354], [0.072, 0.012, 0.012]);
  } else {
    for (const sideSign of [-1, 1]) {
      eyes.push(sphere(head, 'Eye', 0xffffff, [sideSign * 0.19, 0.25, 0.445], [0.07, 0.09, 0.035]));
      brows.push(sphere(head, 'Eyebrow', colors.hair, [sideSign * 0.19, 0.38, 0.455], [0.075, 0.018, 0.018]));
      pupils.push(sphere(head, 'Pupil', colors.hair, [sideSign * 0.19, 0.245, 0.475], [0.028, 0.045, 0.018]));
    }
  }

  const arms = [];
  const legs = [];
  for (const sideSign of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.name = sideSign < 0 ? 'Left_Shoulder' : 'Right_Shoulder';
    shoulder.position.set(sideSign * 0.4, 1.42, 0);
    shoulder.scale.y = proportions.arm;
    root.add(shoulder);
    rig.push(shoulder);
    joint(shoulder, 'Shoulder_Joint', colors.shirt, 0.118);
    capsule(shoulder, 'UpperArm', colors.shirt, 0.27, 0.105, [0, -0.19, 0]);
    const elbow = new THREE.Group();
    elbow.name = sideSign < 0 ? 'Left_Elbow' : 'Right_Elbow';
    elbow.position.set(0, -0.38, 0);
    shoulder.add(elbow);
    rig.push(elbow);
    joint(elbow, 'Elbow_Joint', colors.skin, 0.092);
    capsule(elbow, 'Forearm', colors.skin, 0.22, 0.09, [0, -0.15, 0]);
    if (isHuman) {
      ring(shoulder, 'Sleeve_Cuff', 0xaaa4a0, 0.092, 0.018, [0, -0.345, 0]);
      ring(elbow, 'Wrist_Cuff', 0xaaa4a0, 0.078, 0.014, [0, -0.275, 0]);
    }
    sphere(elbow, 'Hand', colors.skin, [0, -0.31, 0.025], [0.11, 0.12, 0.11]);
    if (isHuman) {
      // Five individually modeled digits per hand, using low-poly capsules.
      for (let finger = 0; finger < 4; finger += 1) {
        const offset = (finger - 1.5) * 0.047;
        const length = [0.105, 0.125, 0.115, 0.09][finger];
        capsule(elbow, 'Finger', colors.skin, length, 0.022, [offset, -0.405 - length * 0.38, 0.035]);
      }
      const thumb = capsule(elbow, 'Thumb', colors.skin, 0.075, 0.027, [sideSign * 0.105, -0.345, 0.055]);
      thumb.rotation.z = sideSign * -0.72;
    }
    arms.push({ shoulder, elbow });

    const hip = new THREE.Group();
    hip.name = sideSign < 0 ? 'Left_Hip' : 'Right_Hip';
    hip.position.set(sideSign * 0.2, 0.66 - 0.64 * (1 - proportions.leg), 0);
    hip.scale.y = proportions.leg;
    root.add(hip);
    rig.push(hip);
    joint(hip, 'Hip_Joint', isHuman ? colors.pants : colors.shirt, 0.142);
    capsule(hip, 'Thigh', isHuman ? colors.pants : colors.shirt, 0.25, 0.13, [0, -0.16, 0]);
    const knee = new THREE.Group();
    knee.name = sideSign < 0 ? 'Left_Knee' : 'Right_Knee';
    knee.position.set(0, -0.34, 0);
    hip.add(knee);
    rig.push(knee);
    joint(knee, 'Knee_Joint', isHuman ? colors.pants : colors.shirt, 0.108);
    capsule(knee, 'Shin', isHuman ? colors.pants : colors.shirt, 0.22, 0.10, [0, -0.14, 0]);
    const ankle = new THREE.Group();
    ankle.name = sideSign < 0 ? 'Left_Ankle' : 'Right_Ankle';
    ankle.position.set(0, -0.3, 0.015);
    knee.add(ankle);
    rig.push(ankle);
    joint(ankle, 'Ankle_Joint', colors.skin, 0.075);
    sphere(ankle, 'Foot', colors.shoes, [0, -0.015, 0.13], [0.14, 0.09, 0.22]);
    sphere(ankle, 'Shoe_Sole', 0x39343a, [0, -0.078, 0.14], [0.145, 0.025, 0.225]);
    sphere(ankle, 'Shoe_Toe_Cap', isHuman ? 0xf4eee5 : 0x65483f, [0, 0.005, 0.265], [0.115, 0.055, 0.095]);
    if (isHuman) {
      for (let lace = 0; lace < 3; lace += 1) {
        sphere(ankle, 'Shoe_Lace', 0xb9b4ae, [0, 0.045, 0.12 + lace * 0.045], [0.075, 0.009, 0.012]);
      }
    }
    legs.push({ hip, knee, ankle, upperLength: 0.34 * proportions.leg, lowerLength: 0.30 * proportions.leg, hipHeight: 0.69 - 0.64 * (1 - proportions.leg), soleOffsetY: -0.12 * proportions.leg });
  }

  let tail = null;
  if (!isHuman) {
    tail = sphere(root, 'Tail', colors.shirt, [0, 0.88, -0.34], [0.13, 0.28, 0.13]);
    tail.rotation.x = -0.5;
  }
  const mouth = isHuman ? null : sphere(head, 'Mouth', colors.hair, [0, -0.18, 0.49], [0.075, 0.025, 0.02]);

  if (style === 'chibi') {
    head.scale.set(proportions.head, proportions.head, proportions.head);
    head.position.y = 1.82;
  } else if (style === 'stylized') {
    head.scale.set(proportions.head, proportions.head, proportions.head);
  }

  root.userData.photoCharacter = {
    kind, style, sourceName: file.name,
    sourceSize: [faceCanvas.width, faceCanvas.height],
    generation: 'photo-assisted-procedural-v7',
    sourceDimensions,
    proportions: { ...proportions },
    faceCrop: normalizePhotoFraming(framing, sourceDimensions[1] / sourceDimensions[0] > 1.25),
    limitations: 'The face is photo-textured and the body is a stylized procedural estimate; this is not full single-image 3D reconstruction.'
  };
  return {
    root, rig, faceTexture,
    parts: { head, body: root.getObjectByName('Body'), bodyBaseScaleY: root.getObjectByName('Body').scale.y, arms, legs, tail, mouth, eyes, brows, pupils, ears }
  };
}
