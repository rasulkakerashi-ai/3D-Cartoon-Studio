/**
 * Coordinated upper-body follow-through for the procedural walk cycle.
 * sideOffset is 0 or PI so opposite arms counter-swing the legs.
 */
export function solveUpperBodyPose(phase, sideOffset, walking, sideSign = 1) {
  if (!walking) {
    return { shoulderX: 0, shoulderZ: sideSign * -0.08, elbowX: 0.04, torsoRoll: 0 };
  }
  const swing = Math.sin(phase + sideOffset);
  const lateral = Math.cos(phase + sideOffset);
  return {
    shoulderX: swing * 0.38,
    shoulderZ: sideSign * -0.08 + lateral * 0.035,
    elbowX: 0.04 + Math.max(0, -swing) * 0.26,
    torsoRoll: Math.sin(phase * 2) * 0.022
  };
}
