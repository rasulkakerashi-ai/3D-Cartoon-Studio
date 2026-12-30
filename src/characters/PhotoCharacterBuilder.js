import * as THREE from 'three';

/**
 * Photo-assisted procedural character builder.
 * The uploaded image is used as a face/reference texture; body geometry and
 * a lightweight articulated pivot rig are generated locally in the browser.
 * This intentionally does not claim hidden-side reconstruction from one photo.
 */
async function decodePhoto(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file); } catch { /* use the browser image decoder below */ }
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

export async function buildPhotoCharacter({ file, kind = 'human', style = 'toon' }) {
  if (!(file instanceof Blob) || !file.type.startsWith('image/')) {
    throw new Error('Choose a supported image file (PNG, JPG or WebP).');
  }
  if (file.size > 18 * 1024 * 1024) throw new Error('Image is larger than 18 MB. Choose a smaller photo.');
  const bitmap = await decodePhoto(file);
  if (!bitmap.width || !bitmap.height) {
    bitmap.close?.();
    throw new Error('The selected image could not be decoded.');
  }

  const root = new THREE.Group();
  root.name = 'Photo_Created_Character';
  const rig = [];
  const palette = kind === 'animal'
    ? { body: 0xb9825e, light: 0xe9c9a7, dark: 0x503b38, accent: 0xd98b85 }
    : { body: 0x8c9fd0, light: 0xe8c9b4, dark: 0x3e4056, accent: 0xd98b85 };
  const mat = (color, roughness = 0.82) => new THREE.MeshStandardMaterial({ color, roughness });
  const sphere = (parent, name, color, position, scale) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), mat(color));
    mesh.name = name;
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const capsule = (parent, name, color, length, radius, position) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 5, 12), mat(color));
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  sphere(root, 'Body', palette.body, [0, 1.05, 0], [0.43, 0.57, 0.29]);
  sphere(root, 'Belly', palette.light, [0, 1.04, 0.255], [0.28, 0.36, 0.075]);
  sphere(root, 'Neck', palette.body, [0, 1.52, 0], [0.19, 0.22, 0.19]);

  const head = new THREE.Group();
  head.name = 'Head_Rig';
  head.position.set(0, 1.75, 0);
  root.add(head);
  rig.push(head);
  sphere(head, 'Head', palette.light, [0, 0.16, 0], [0.49, 0.51, 0.43]);
  sphere(head, 'Muzzle', palette.light, [0, -0.02, 0.34], [0.24, 0.16, 0.14]);
  sphere(head, 'Nose', palette.dark, [0, 0.06, 0.50], [0.06, 0.045, 0.035]);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare the photo texture.');
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  context.clearRect(0, 0, 512, 512);
  context.save();
  context.beginPath();
  context.roundRect(0, 0, 512, 512, 72);
  context.clip();
  context.drawImage(bitmap, sx, sy, side, side, 0, 0, 512, 512);
  context.restore();
  bitmap.close?.();
  const pixels = context.getImageData(0, 0, 512, 512).data;
  let red = 0, green = 0, blue = 0, samples = 0;
  for (let i = 0; i < pixels.length; i += 16) {
    if (pixels[i + 3] < 16) continue;
    red += pixels[i]; green += pixels[i + 1]; blue += pixels[i + 2]; samples += 1;
  }
  const sampledColor = samples ? new THREE.Color(red / samples / 255, green / samples / 255, blue / samples / 255) : new THREE.Color(palette.body);
  const photoTint = new THREE.Color(palette.body).lerp(sampledColor, kind === 'animal' ? 0.42 : 0.24);
  const faceTexture = new THREE.CanvasTexture(canvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  faceTexture.anisotropy = 4;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.47, 0.47),
    new THREE.MeshBasicMaterial({ map: faceTexture, transparent: true, side: THREE.DoubleSide, depthWrite: false })
  );
  face.name = 'Photo_Face_Texture';
  face.position.set(0, 0.16, 0.405);
  head.add(face);

  const eyes = [];
  const brows = [];
  const ears = [];
  if (kind === 'animal') {
    for (const sideSign of [-1, 1]) {
      const ear = sphere(head, 'Ear', palette.body, [sideSign * 0.32, 0.68, -0.015], [0.14, 0.34, 0.12]);
      ear.rotation.z = sideSign * -0.2;
      ears.push(ear);
      sphere(head, 'InnerEar', palette.accent, [sideSign * 0.32, 0.68, 0.09], [0.07, 0.24, 0.025]);
    }
  } else {
    sphere(head, 'Hair', palette.dark, [0, 0.48, -0.015], [0.48, 0.23, 0.42]);
    for (const sideSign of [-1, 1]) {
      const ear = sphere(head, 'Ear', palette.light, [sideSign * 0.48, 0.08, 0], [0.10, 0.15, 0.10]);
      ears.push(ear);
    }
  }
  for (const sideSign of [-1, 1]) {
    const eye = sphere(head, 'Eye', 0xffffff, [sideSign * 0.19, 0.25, 0.445], [0.07, 0.09, 0.035]);
    eyes.push(eye);
    const brow = sphere(head, 'Eyebrow', palette.dark, [sideSign * 0.19, 0.38, 0.455], [0.075, 0.018, 0.018]);
    brows.push(brow);
    sphere(head, 'Pupil', palette.dark, [sideSign * 0.19, 0.245, 0.475], [0.028, 0.045, 0.018]);
  }

  const arms = [];
  const legs = [];
  for (const sideSign of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.name = sideSign < 0 ? 'Left_Shoulder' : 'Right_Shoulder';
    shoulder.position.set(sideSign * 0.4, 1.42, 0);
    root.add(shoulder);
    rig.push(shoulder);
    capsule(shoulder, 'UpperArm', palette.body, 0.27, 0.105, [0, -0.19, 0]);
    const elbow = new THREE.Group();
    elbow.name = sideSign < 0 ? 'Left_Elbow' : 'Right_Elbow';
    elbow.position.set(0, -0.38, 0);
    shoulder.add(elbow);
    rig.push(elbow);
    capsule(elbow, 'Forearm', palette.body, 0.22, 0.09, [0, -0.15, 0]);
    sphere(elbow, 'Hand', palette.light, [0, -0.31, 0.025], [0.11, 0.12, 0.11]);
    arms.push({ shoulder, elbow });

    const hip = new THREE.Group();
    hip.name = sideSign < 0 ? 'Left_Hip' : 'Right_Hip';
    hip.position.set(sideSign * 0.2, 0.66, 0);
    root.add(hip);
    rig.push(hip);
    capsule(hip, 'Thigh', palette.body, 0.25, 0.13, [0, -0.16, 0]);
    const knee = new THREE.Group();
    knee.name = sideSign < 0 ? 'Left_Knee' : 'Right_Knee';
    knee.position.set(0, -0.34, 0);
    hip.add(knee);
    rig.push(knee);
    capsule(knee, 'Shin', palette.body, 0.22, 0.10, [0, -0.14, 0]);
    const ankle = new THREE.Group();
    ankle.name = sideSign < 0 ? 'Left_Ankle' : 'Right_Ankle';
    ankle.position.set(0, -0.3, 0.015);
    knee.add(ankle);
    rig.push(ankle);
    sphere(ankle, 'Foot', palette.dark, [0, -0.015, 0.13], [0.14, 0.09, 0.22]);
    legs.push({ hip, knee, ankle, upperLength: 0.34, lowerLength: 0.30 });
  }
  const tail = kind === 'animal'
    ? sphere(root, 'Tail', palette.body, [0, 0.88, -0.34], [0.13, 0.28, 0.13])
    : sphere(root, 'Tail', palette.body, [0, 0.82, -0.32], [0.08, 0.08, 0.08]);
  tail.rotation.x = -0.5;
  const mouth = sphere(head, 'Mouth', palette.dark, [0, -0.18, 0.49], [0.075, 0.025, 0.02]);

  if (style === 'chibi') {
    head.scale.set(1.18, 1.18, 1.12);
    head.position.y = 1.82;
  } else if (style === 'stylized') {
    head.scale.set(0.94, 0.94, 0.96);
  }
  root.traverse(node => {
    if (!node.isMesh || !['Body', 'Neck', 'UpperArm', 'Forearm', 'Thigh', 'Shin', 'Tail'].includes(node.name)) return;
    node.material.color.copy(photoTint);
  });

  root.userData.photoCharacter = {
    kind,
    style,
    sourceName: file.name,
    sourceSize: [canvas.width, canvas.height],
    generation: 'photo-assisted-procedural-v1',
    limitations: 'The photo is used as a face texture. Body shape and hidden views are stylized procedural estimates.'
  };
  return {
    root, rig, faceTexture,
    parts: { head, body: root.getObjectByName('Body'), arms, legs, tail, mouth, eyes, brows, ears }
  };
}
