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

async function validatePhotoFileSignature(file) {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isPng = header.length >= 8 &&
    header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47 &&
    header[4] === 0x0d && header[5] === 0x0a && header[6] === 0x1a && header[7] === 0x0a;
  const isJpeg = header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isWebp = header.length >= 12 &&
    header[0] === 0x52 && header[1] === 0x49 && header[2] === 0x46 && header[3] === 0x46 &&
    header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50;
  return (file.type === 'image/png' && isPng) ||
    (file.type === 'image/jpeg' && isJpeg) ||
    (file.type === 'image/webp' && isWebp);
}

export async function buildPhotoCharacter({ file, kind = 'human', style = 'toon', framing = {} }) {
  if (!(file instanceof Blob) || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a supported image file (PNG, JPG or WebP).');
  }
  if (file.size > 18 * 1024 * 1024) throw new Error('Image is larger than 18 MB. Choose a smaller photo.');
  if (!await validatePhotoFileSignature(file)) {
    throw new Error('The selected file contents do not match its PNG, JPG or WebP image type.');
  }
  if (!['human', 'animal'].includes(kind)) throw new Error('Choose Human or Animal character.');
  if (!['toon', 'chibi', 'stylized'].includes(style)) throw new Error('Choose a supported character style.');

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
  const markPivot = pivot => {
    pivot.userData.isEditablePivot = true;
    rig.push(pivot);
    return pivot;
  };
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

  // Torso is deliberately different for humans and animals.
  const body = sphere(root, 'Body', colors.shirt, [0, 1.08, 0], isHuman ? [0.43, 0.55, 0.27] : [0.43, 0.57, 0.29]);
  if (!isHuman) {
    sphere(root, 'Belly', 0xe9c9a7, [0, 1.04, 0.255], [0.28, 0.36, 0.075]);
    // Small low-poly chest marking gives animal builds a clearer designed silhouette.
    sphere(root, 'Chest_Patch', 0xf0d9bd, [0, 1.30, 0.258], [0.17, 0.20, 0.035]);
  } else {
    // Lightweight clothing accents add readable structure without a heavy texture atlas.
    const trim = 0x566174;
    const shirtFront = 0.267;
    const placket = capsule(root, 'Shirt_Placket', trim, 0.27, 0.012, [0, 1.24, shirtFront]);
    placket.material.roughness = 0.95;
    for (const y of [1.32, 1.22, 1.12]) {
      sphere(root, 'Shirt_Button', 0xd8dce4, [0, y, shirtFront + 0.014], [0.018, 0.018, 0.009]);
    }
    const pocket = sphere(root, 'Chest_Pocket', 0x303847, [-0.235, 1.25, 0.235], [0.075, 0.095, 0.025]);
    pocket.rotation.z = Math.PI;
    for (const sideSign of [-1, 1]) {
      const collar = capsule(root, 'Shirt_Collar', 0xc8ced9, 0.13, 0.035, [sideSign * 0.075, 1.48, 0.19]);
      collar.rotation.z = sideSign * -0.62;
    }
  }
  sphere(root, 'Neck', colors.skin, [0, 1.52, 0], [0.17, 0.20, 0.17]);

  const head = new THREE.Group();
  head.name = 'Head_Rig';
  head.position.set(0, 1.75, 0);
  root.add(head);
  markPivot(head);
  sphere(head, 'Head', isHuman ? colors.skin : 0xe9c9a7, [0, 0.16, 0], isHuman ? [0.39, 0.49, 0.34] : [0.49, 0.51, 0.43]);

  if (isHuman) {
    // Human facial structure: no animal muzzle, no animal nose button.
    sphere(head, 'Ear_L', colors.skin, [-0.385, 0.14, 0.015], [0.075, 0.115, 0.065]);
    sphere(head, 'Ear_R', colors.skin, [0.385, 0.14, 0.015], [0.075, 0.115, 0.065]);
    sphere(head, 'Nose_Bridge', colors.skin, [0, 0.09, 0.337], [0.055, 0.115, 0.045]);
    sphere(head, 'Nose_Tip', 0xb97965, [0, 0.015, 0.37], [0.065, 0.045, 0.045]);
    sphere(head, 'Hair_Cap', colors.hair, [0, 0.49, -0.025], [0.405, 0.205, 0.35]);
    sphere(head, 'Hair_Front', colors.hair, [0, 0.43, 0.22], [0.31, 0.10, 0.15]);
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
  // Wrap the photograph over the front hemisphere so the identity texture
  // follows the head volume instead of floating as a flat card.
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
  const sideName = sideSign => sideSign < 0 ? 'Left' : 'Right';
  for (const sideSign of [-1, 1]) {
    const side = sideName(sideSign);
    const shoulder = new THREE.Group();
    shoulder.name = side + '_Shoulder';
    shoulder.position.set(sideSign * 0.4, 1.42, 0);
    root.add(shoulder);
    markPivot(shoulder);
    capsule(shoulder, 'UpperArm', colors.shirt, 0.27, 0.105, [0, -0.19, 0]);
    sphere(shoulder, 'Sleeve_Cuff', isHuman ? 0x566174 : colors.accent, [0, -0.345, 0], [0.108, 0.035, 0.108]);

    const elbow = new THREE.Group();
    elbow.name = side + '_Elbow';
    elbow.position.set(0, -0.38, 0);
    shoulder.add(elbow);
    markPivot(elbow);
    capsule(elbow, 'Forearm', colors.skin, 0.22, 0.09, [0, -0.15, 0]);

    // Wrist is a true pivot: the palm and every digit inherit its rotation.
    const wrist = new THREE.Group();
    wrist.name = side + '_Wrist';
    wrist.position.set(0, -0.31, 0.025);
    elbow.add(wrist);
    markPivot(wrist);
    sphere(wrist, 'Hand_Palm', colors.skin, [0, 0, 0], [0.105, 0.105, 0.105]);

    if (isHuman) {
      const fingerNames = ['Little', 'Ring', 'Middle', 'Index'];
      const fingerLengths = [0.085, 0.105, 0.115, 0.10];
      fingerNames.forEach((fingerName, index) => {
        const offset = (index - 1.5) * 0.047;
        const base = new THREE.Group();
        base.name = side + '_' + fingerName + '_Finger_Base';
        base.position.set(offset, -0.075, 0.035);
        wrist.add(base);
        markPivot(base);
        const segment = capsule(base, side + '_' + fingerName + '_Finger_Segment', colors.skin, fingerLengths[index], 0.022, [0, -fingerLengths[index] * 0.42, 0]);
        const tip = new THREE.Group();
        tip.name = side + '_' + fingerName + '_Finger_Tip';
        tip.position.set(0, -fingerLengths[index] * 0.84, 0);
        base.add(tip);
        markPivot(tip);
        capsule(tip, side + '_' + fingerName + '_Finger_Tip_Segment', colors.skin, fingerLengths[index] * 0.45, 0.018, [0, -fingerLengths[index] * 0.23, 0]);
      });
      const thumb = new THREE.Group();
      thumb.name = side + '_Thumb_Finger_Base';
      thumb.position.set(sideSign * 0.095, -0.015, 0.035);
      thumb.rotation.z = sideSign * -0.72;
      wrist.add(thumb);
      markPivot(thumb);
      capsule(thumb, side + '_Thumb_Finger_Segment', colors.skin, 0.075, 0.027, [0, -0.035, 0]);
      const thumbTip = new THREE.Group();
      thumbTip.name = side + '_Thumb_Finger_Tip';
      thumbTip.position.set(0, -0.07, 0);
      thumb.add(thumbTip);
      markPivot(thumbTip);
      capsule(thumbTip, side + '_Thumb_Finger_Tip_Segment', colors.skin, 0.04, 0.021, [0, -0.02, 0]);
    } else {
      // Animal paws use three independently poseable toes per hand/paw.
      for (let toe = 0; toe < 3; toe += 1) {
        const toePivot = new THREE.Group();
        toePivot.name = side + '_Paw_Toe_' + (toe + 1);
        toePivot.position.set((toe - 1) * 0.065, -0.035, 0.075);
        wrist.add(toePivot);
        markPivot(toePivot);
        sphere(toePivot, 'Paw_Toe', colors.shoes, [0, 0, 0.025], [0.043, 0.045, 0.07]);
      }
    }
    arms.push({ shoulder, elbow, wrist });

    const hip = new THREE.Group();
    hip.name = side + '_Hip';
    hip.position.set(sideSign * 0.2, 0.66, 0);
    root.add(hip);
    markPivot(hip);
    capsule(hip, 'Thigh', isHuman ? colors.pants : colors.shirt, 0.25, 0.13, [0, -0.16, 0]);
    const knee = new THREE.Group();
    knee.name = side + '_Knee';
    knee.position.set(0, -0.34, 0);
    hip.add(knee);
    markPivot(knee);
    capsule(knee, 'Shin', isHuman ? colors.pants : colors.shirt, 0.22, 0.10, [0, -0.14, 0]);
    const ankle = new THREE.Group();
    ankle.name = side + '_Ankle';
    ankle.position.set(0, -0.3, 0.015);
    knee.add(ankle);
    markPivot(ankle);
    sphere(ankle, 'Shoe_Sole', 0x343943, [0, -0.078, 0.14], [0.145, 0.026, 0.225]);
    sphere(ankle, 'Foot', colors.shoes, [0, -0.015, 0.13], [0.14, 0.09, 0.22]);
    if (isHuman) {
      for (const laceY of [-0.005, -0.035]) {
        const lace = capsule(ankle, 'Shoe_Lace', 0x777e89, 0.12, 0.009, [0, laceY, 0.285]);
        lace.rotation.z = Math.PI / 2;
      }
      const toeRoll = new THREE.Group();
      toeRoll.name = side + '_Toe_Roll';
      toeRoll.position.set(0, -0.015, 0.29);
      ankle.add(toeRoll);
      markPivot(toeRoll);
      sphere(toeRoll, 'Toe_Cap', colors.shoes, [0, 0, 0.015], [0.105, 0.065, 0.09]);
    }
    legs.push({ hip, knee, ankle, upperLength: 0.34, lowerLength: 0.30 });
  }
  let tail = null;
  if (!isHuman) {
    tail = sphere(root, 'Tail', colors.shirt, [0, 0.88, -0.34], [0.13, 0.28, 0.13]);
    tail.rotation.x = -0.5;
  }
  const mouth = isHuman ? null : sphere(head, 'Mouth', colors.hair, [0, -0.18, 0.49], [0.075, 0.025, 0.02]);

  if (style === 'chibi') {
    head.scale.set(isHuman ? 1.12 : 1.18, isHuman ? 1.12 : 1.18, 1.12);
    head.position.y = 1.82;
  } else if (style === 'stylized') {
    head.scale.set(0.94, 0.94, 0.96);
  }

  root.userData.photoCharacter = {
    kind, style, sourceName: file.name,
    sourceSize: [faceCanvas.width, faceCanvas.height],
    generation: 'photo-assisted-procedural-v5',
    rigProfile: 'articulated-wrists-fingers-toes-v1',
    sourceDimensions,
    faceCrop: normalizePhotoFraming(framing, bitmap.height / bitmap.width > 1.25),
    limitations: 'The face is photo-textured and the body is a stylized procedural estimate; this is not full single-image 3D reconstruction.'
  };
  return {
    root, rig, faceTexture,
    parts: { head, body: root.getObjectByName('Body'), bodyBaseScaleY: root.getObjectByName('Body').scale.y, arms, legs, tail, mouth, eyes, brows, pupils, ears }
  };
}
