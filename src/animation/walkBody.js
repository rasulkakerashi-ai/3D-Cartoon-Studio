/**
 * Subtle center-of-mass motion for a walk-in-place cycle.
 * The twice-per-step bounce and small lateral sway keep the torso alive
 * without making the feet appear to float or the body feel weightless.
 */
export function solveWalkBodyPose(phase, walking) {
  if (!walking) return { bob: 0, yaw: 0, roll: 0, compression: 0 };
  const doubleStep = Math.cos(phase * 2);
  return {
    bob: 0.012 * (1 - doubleStep),
    yaw: Math.sin(phase) * 0.018,
    roll: Math.sin(phase * 2) * 0.014,
    compression: -0.006 * (0.5 + 0.5 * doubleStep)
  };
}
