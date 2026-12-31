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
    // Keep the planted foot at one fixed local/world-space depth for the
    // entire stance interval. The previous linear sweep made the sole slide
    // backward even though the foot was marked as planted.
    strideZ = -0.17;
  } else {
    const swing = (cycle - stanceRatio) / (1 - stanceRatio);
    // Swing forward and return to the same rear anchor so both phase
    // boundaries are continuous while stance remains completely fixed.
    strideZ = -0.17 + 0.34 * Math.sin(swing * Math.PI);
    lift = Math.sin(swing * Math.PI) * 0.14;
  }
  // The foot mesh extends 0.12 units below its ankle pivot. With the hip pivot
  // at 0.69, this places the sole exactly on the stage floor during stance.
  // Counter root bounce so the ankle target compensates one-for-one; swing lift
  // remains additive and raises the sole clear of the floor.
  const hipHeight = 0.69;
  const soleOffsetY = -0.12;
  const groundY = 0;
  const targetY = groundY - hipHeight - soleOffsetY - bodyOffsetY + lift;
  const distance = Math.min(upperLength + lowerLength - 0.001,
    Math.max(Math.abs(upperLength - lowerLength) + 0.001, Math.hypot(targetY, strideZ)));
  const targetAngle = Math.atan2(-strideZ, -targetY);
  const hipCos = Math.max(-1, Math.min(1,
    (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance)));
  const kneeCos = Math.max(-1, Math.min(1,
    (upperLength ** 2 + lowerLength ** 2 - distance ** 2) / (2 * upperLength * lowerLength)));
  const hip = targetAngle - Math.acos(hipCos);
  const knee = Math.PI - Math.acos(kneeCos);
  const plantedFootY = bodyOffsetY + hipHeight + targetY + soleOffsetY;
  return { hip, knee, ankle: -(hip + knee), strideZ, lift, targetY, plantedFootY, cycle, planted: cycle < stanceRatio };
}
