/**
 * Coordinated upper-body follow-through for the procedural walk cycle.
 * Arms counter-swing the opposite legs, with a small secondary arc to avoid
 * the mechanical single-sine motion of a rigid pendulum.
 */
export function solveUpperBodyPose(phase, sideOffset, walking, sideSign = 1) {
  if (!walking) {
    return { shoulderX: 0, shoulderZ: sideSign * -0.08, shoulderTwist: 0, elbowX: 0.04, torsoRoll: 0 };
  }
  const angle = phase + sideOffset;
  const swing = Math.sin(angle);
  const lateral = Math.cos(angle);
  const followThrough = Math.sin(angle * 2) * swing;
  return {
    shoulderX: swing * 0.34 + followThrough * 0.045,
    shoulderZ: sideSign * -0.08 + lateral * 0.035 + swing * 0.012,
    shoulderTwist: lateral * 0.035,
    elbowX: 0.045 + Math.max(0, -swing) * 0.24 + (1 - Math.abs(swing)) * 0.025,
    torsoRoll: Math.sin(phase * 2) * 0.022
  };
}
