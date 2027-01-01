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
      base.rotation.set(0, sign * pose.spread * (finger === 'Little' ? 1.5 : finger === 'Index' ? -1.2 : 0.35), isPointIndex ? pose.index : -pose.curl);
      tip.rotation.set(0, 0, isPointIndex ? pose.indexTip : -pose.tip);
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
