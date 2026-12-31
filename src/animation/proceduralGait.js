/**
 * Lightweight two-bone gait solver shared by the demo and photo-built characters.
 * Angles are local X rotations for the hip, knee and ankle pivots.
 */
export function solveWalkLegPose(phase, offset, upperLength, lowerLength, bodyOffsetY = 0) {
  const tau = Math.PI * 2;
  const wrapped = ((phase + offset) % tau + tau) % tau;
  const cycle = wrapped / tau;
  const stanceRatio = 0.62;
  let strideZ;
  let lift = 0;
  if (cycle < stanceRatio) {
    strideZ = 0.17 - 0.34 * (cycle / stanceRatio);
  } else {
    const swing = (cycle - stanceRatio) / (1 - stanceRatio);
    strideZ = -0.17 + 0.34 * swing;
    lift = Math.sin(swing * Math.PI) * 0.14;
  }
  // Counter the torso/root bounce while the foot is in stance. The hip-to-foot\n  // target moves down by the same amount the character root moves up, keeping\n  // the planted foot at a stable world-space height. Swing lift remains additive.\n  const targetY = -0.585 - bodyOffsetY + lift;
  const distance = Math.min(upperLength + lowerLength - 0.001,
    Math.max(Math.abs(upperLength - lowerLength) + 0.001, Math.hypot(targetY, strideZ)));
  const targetAngle = Math.atan2(-strideZ, -targetY);
  const hipCos = Math.max(-1, Math.min(1,
    (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance)));
  const kneeCos = Math.max(-1, Math.min(1,
    (upperLength ** 2 + lowerLength ** 2 - distance ** 2) / (2 * upperLength * lowerLength)));
  const hip = targetAngle - Math.acos(hipCos);
  const knee = Math.PI - Math.acos(kneeCos);
  return { hip, knee, ankle: -(hip + knee), strideZ, lift, targetY, plantedFootY: bodyOffsetY + targetY, cycle, planted: cycle < stanceRatio };
}
