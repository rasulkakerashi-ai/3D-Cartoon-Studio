/**
 * Small, bounded secondary articulation for the complete procedural character.
 * Angles are additive local-space offsets; zero walking state is a strict neutral pose.
 */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function solveFullBodyWalkPose(phase, walking, sideSign = 1) {
  if (!walking) {
    return {
      hipAbduction: 0, hipTwist: 0, kneeTwist: 0, ankleRoll: 0,
      toeSplay: 0, wristFollow: 0, elbowOut: 0, headCounterYaw: 0,
      headCounterRoll: 0, tailSway: 0, tailLift: 0
    };
  }
  const wave = Math.sin(phase);
  const cross = Math.cos(phase);
  const double = Math.sin(phase * 2);
  return {
    // Tiny side-to-side articulation supports the transfer of weight without
    // pulling the stance sole off the floor.
    hipAbduction: clamp(sideSign * wave * 0.018, -0.018, 0.018),
    hipTwist: clamp(cross * 0.012, -0.012, 0.012),
    kneeTwist: clamp(-Math.max(0, -wave) * 0.018, -0.018, 0),
    ankleRoll: clamp(sideSign * wave * 0.014, -0.014, 0.014),
    toeSplay: clamp(sideSign * (0.008 + Math.max(0, wave) * 0.012), -0.02, 0.02),
    wristFollow: clamp(-wave * 0.10 + double * 0.025, -0.125, 0.125),
    elbowOut: clamp(sideSign * (0.012 + Math.max(0, cross) * 0.012), -0.024, 0.024),
    headCounterYaw: -cross * 0.012,
    headCounterRoll: -double * 0.008,
    tailSway: double * 0.11,
    tailLift: 0.025 + Math.max(0, cross) * 0.035
  };
}
