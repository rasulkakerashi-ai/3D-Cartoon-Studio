/**
 * Small deterministic head/eye motion layered over the walk cycle.
 * The blink envelope is smooth and brief; gaze stays within subtle limits.
 */
export function solveHeadExpression(time, walking, phase = 0, jumpPose = null, running = false) {
  const blinkCycle = ((time % 4.1) + 4.1) % 4.1;
  const blinkDistance = Math.abs(blinkCycle - 3.78);
  const blink = Math.max(0, 1 - blinkDistance / 0.13);
  const flight = jumpPose ? Math.max(0, Math.min(1, Number(jumpPose.rootY ?? 0) / 0.62)) : 0;
  const impact = jumpPose ? Math.max(0, Math.min(1, Number(jumpPose.landingCompression ?? 0) / 0.10)) : 0;
  const basePitch = walking ? Math.sin(phase * 2 + 0.35) * 0.018 : Math.sin(time * 0.72) * 0.012;
  const baseYaw = Math.sin(time * 0.43 + 0.7) * 0.035 + (walking ? Math.sin(phase) * 0.012 : 0);
  const baseRoll = walking ? Math.sin(phase * 2) * 0.014 : Math.sin(time * 0.55) * 0.012;
  return {
    pitch: jumpPose
      ? -Number(jumpPose.bodyPitch ?? 0) * 0.42 + Math.sin(phase * 2) * 0.008 * flight + impact * 0.012
      : basePitch - (running ? (0.052 + Math.sin(phase) * 0.014) * 0.16 : 0),
    yaw: baseYaw + (jumpPose ? -Number(jumpPose.bodyYaw ?? 0) * 0.55 : 0),
    roll: baseRoll + (jumpPose ? -Number(jumpPose.bodyRoll ?? 0) * 0.5 : 0),
    gazeX: Math.sin(time * 0.61 + 0.4) * 0.018,
    gazeY: Math.sin(time * 0.83) * 0.009 - flight * 0.002,
    blink
  };
}
