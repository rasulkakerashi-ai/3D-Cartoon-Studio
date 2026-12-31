/**
 * Subtle center-of-mass motion for a walk-in-place cycle.
 * A forward carriage lean and small side-to-side weight transfer make the
 * torso feel carried by the stepping legs rather than bobbing independently.
 */
export function solveWalkBodyPose(phase, walking) {
  if (!walking) return { bob: 0, yaw: 0, roll: 0, pitch: 0, compression: 0 };
  const doubleStep = Math.cos(phase * 2);
  return {
    bob: 0.012 * (1 - doubleStep),
    yaw: Math.sin(phase) * 0.018,
    roll: Math.sin(phase * 2) * 0.014,
    pitch: 0.032 + Math.sin(phase) * 0.009,
    compression: -0.006 * (0.5 + 0.5 * doubleStep)
  };
}
