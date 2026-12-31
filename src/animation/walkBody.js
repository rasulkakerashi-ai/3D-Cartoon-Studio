/**
 * Support-aware center-of-mass motion for a walk-in-place cycle.
 * The pelvis shifts toward the planted leg while the trunk counterbalances.
 * All offsets are normalized proportions of the character's leg length at
 * the imported-rig layer; this procedural pose uses conservative stage units.
 */
export function solveWalkBodyPose(phase, walking) {
  if (!walking || !Number.isFinite(phase)) {
    return { bob: 0, yaw: 0, roll: 0, pitch: 0, compression: 0, lateralShift: 0, counterLean: 0, support: 0 };
  }
  const doubleStep = Math.cos(phase * 2);
  const support = Math.cos(phase);
  return {
    bob: 0.012 * (1 - doubleStep),
    yaw: Math.sin(phase) * 0.018,
    roll: Math.sin(phase * 2) * 0.014,
    pitch: 0.032 + Math.sin(phase) * 0.009,
    compression: -0.006 * (0.5 + 0.5 * doubleStep),
    // Phase zero is left stance; negative X is the character's left side.
    lateralShift: -support * 0.025,
    // Counter-lean keeps the upper body balanced over the supporting foot.
    counterLean: support * 0.018,
    support
  };
}
