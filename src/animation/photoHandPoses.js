import * as THREE from 'three';

/**
 * Deterministic pose presets for the articulated hands on photo-built humans.
 * These are local pivot rotations, so they remain editable and keyframeable.
 */
const POSES = {
  relaxed: { curl: 0.08, tip: 0.06, thumb: 0.12, spread: 0.025 },
  open:    { curl: 0.02, tip: 0.01, thumb: 0.02, spread: 0.12 },
  fist:    { curl: 0.92, tip: 0.68, thumb: 0.62, spread: 0.0 },
  point:   { curl: 0.88, tip: 0.62, thumb: 0.55, spread: 0.0, index: 0.04, indexTip: 0.02 },
  grip:    { curl: 0.68, tip: 0.48, thumb: 0.78, spread: 0.015 }
};

const FINGERS = ['Little', 'Ring', 'Middle', 'Index'];

export function applyPhotoHandPose(root, poseName, side = 'both') {
  const pose = POSES[poseName];
  if (!pose) throw new RangeError(`Unknown hand pose: ${poseName}`);
  if (!['left', 'right', 'both'].includes(side)) throw new RangeError(`Unknown hand side: ${side}`);
  if (!root?.traverse) return 0;

  const nodes = new Map();
  root.traverse(node => { if (node.isGroup && node.name) nodes.set(node.name, node); });
  const sides = side === 'both' ? ['Left', 'Right'] : [side === 'left' ? 'Left' : 'Right'];
  let changed = 0;

  for (const hand of sides) {
    const sign = hand === 'Left' ? -1 : 1;
    for (const finger of FINGERS) {
      const base = nodes.get(`${hand}_${finger}_Finger_Base`);
      const tip = nodes.get(`${hand}_${finger}_Finger_Tip`);
      if (!base || !tip) continue;
      const isPointIndex = poseName === 'point' && finger === 'Index';
      const curlFactor = { Little: 1.12, Ring: 1.04, Middle: 0.98, Index: 0.82 }[finger] || 1;
      const tipFactor = { Little: 1.08, Ring: 1.04, Middle: 1, Index: 0.84 }[finger] || 1;
      const fingerSpread = { Little: 1.5, Ring: 0.45, Middle: 0.15, Index: -1.2 }[finger] || 0;
      base.rotation.set(
        0,
        sign * pose.spread * fingerSpread,
        isPointIndex ? pose.index : -pose.curl * curlFactor
      );
      tip.rotation.set(0, 0, isPointIndex ? pose.indexTip : -pose.tip * tipFactor);
      changed += 2;
    }

    const thumb = nodes.get(`${hand}_Thumb_Finger_Base`);
    const thumbTip = nodes.get(`${hand}_Thumb_Finger_Tip`);
    if (thumb && thumbTip) {
      thumb.rotation.set(0, sign * pose.spread * 0.7, sign * -pose.thumb);
      thumbTip.rotation.set(0, 0, sign * -pose.tip * 0.8);
      changed += 2;
    }
  }
  return changed;
}

export const PHOTO_HAND_POSES = Object.freeze(Object.keys(POSES));


const handTransitionTokens = new WeakMap();

/**
 * Smoothly blends the selected hand pivots into a named pose.
 * A newer request on the same character supersedes an older transition.
 */
export function transitionPhotoHandPose(root, poseName, side = 'both', durationMs = 180) {
  if (!root?.traverse) return Promise.resolve(0);
  if (!POSES[poseName]) return Promise.reject(new RangeError(`Unknown hand pose: ${poseName}`));
  if (!['left', 'right', 'both'].includes(side)) return Promise.reject(new RangeError(`Unknown hand side: ${side}`));

  const token = (handTransitionTokens.get(root) || 0) + 1;
  handTransitionTokens.set(root, token);
  const selectedPrefix = side === 'both' ? null : side === 'left' ? 'Left_' : 'Right_';
  const joints = [];
  root.traverse(node => {
    if (!node.isGroup || !/^(Left|Right)_(Little|Ring|Middle|Index|Thumb)_Finger_(Base|Tip)$/.test(node.name)) return;
    if (selectedPrefix && !node.name.startsWith(selectedPrefix)) return;
    joints.push(node);
  });

  const from = joints.map(node => node.rotation.clone());
  const changed = applyPhotoHandPose(root, poseName, side);
  const to = joints.map(node => node.rotation.clone());
  joints.forEach((node, index) => node.rotation.copy(from[index]));

  const duration = Math.max(0, Number(durationMs) || 0);
  if (!duration || typeof requestAnimationFrame !== 'function') {
    if (handTransitionTokens.get(root) !== token) return Promise.resolve(0);
    joints.forEach((node, index) => node.rotation.copy(to[index]));
    return Promise.resolve(changed);
  }

  return new Promise(resolve => {
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const tick = now => {
      if (handTransitionTokens.get(root) !== token) return resolve(0);
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      const eased = progress * progress * (3 - 2 * progress);
      joints.forEach((node, index) => {
        node.rotation.set(
          THREE.MathUtils.lerp(from[index].x, to[index].x, eased),
          THREE.MathUtils.lerp(from[index].y, to[index].y, eased),
          THREE.MathUtils.lerp(from[index].z, to[index].z, eased)
        );
      });
      if (progress < 1) requestAnimationFrame(tick);
      else resolve(changed);
    };
    requestAnimationFrame(tick);
  });
}
