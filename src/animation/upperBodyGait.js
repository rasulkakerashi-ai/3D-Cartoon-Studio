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


/**
 * Faster arm drive for running. Arms counter-swing the legs, elbows stay
 * flexed, and wrists lag slightly behind the forearm to soften the motion.
 */
export function solveRunUpperBodyPose(phase, sideSign = 1) {
  const angle = phase + (sideSign < 0 ? Math.PI : 0);
  const swing = Math.sin(angle);
  const cross = Math.cos(angle);
  const follow = Math.sin(angle * 2) * swing;
  return {
    shoulderX: swing * 0.43 + follow * 0.035,
    shoulderZ: sideSign * (-0.075 + Math.max(0, cross) * 0.035),
    shoulderTwist: cross * 0.045,
    elbowX: 0.24 + Math.max(0, -swing) * 0.22 + (1 - Math.abs(swing)) * 0.035,
    wristX: -swing * 0.075 + follow * 0.018,
    wristZ: -sideSign * 0.018 + cross * 0.012
  };
}

/**
 * Jump/landing arm response. The shoulders rise during flight, elbows fold
 * for balance, and a short impact follow-through softens the landing.
 */
export function solveJumpUpperBodyPose(jumpPose, phase, sideSign = 1) {
  const flight = Math.max(0, Math.min(1, Number(jumpPose?.rootY ?? 0) / 0.62));
  const impact = Math.max(0, Math.min(1, Number(jumpPose?.landingCompression ?? 0) / 0.10));
  const wave = Math.sin(phase + (sideSign < 0 ? Math.PI : 0));
  return {
    shoulderX: (jumpPose?.armRaise ?? 0) + wave * 0.035 - impact * 0.045,
    shoulderZ: sideSign * (0.075 + flight * 0.11 + impact * 0.035),
    shoulderTwist: wave * 0.025,
    elbowX: 0.16 + flight * 0.30 + impact * 0.20 + Math.max(0, wave) * 0.035,
    wristX: -wave * (0.03 + flight * 0.025) + impact * 0.025,
    wristZ: -sideSign * (0.012 + flight * 0.025)
  };
}
