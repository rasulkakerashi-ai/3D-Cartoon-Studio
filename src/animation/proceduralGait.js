/**
 * Two-bone leg IK for the lightweight procedural walk cycle.
 * Coordinates are local to the hip: Y is vertical and Z is the stride axis.
 */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smoothstep = value => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

export function solveWalkLegPose(phase, offset, upperLength, lowerLength, bodyOffsetY = 0) {
  const tau = Math.PI * 2;
  const wrapped = ((phase + offset) % tau + tau) % tau;
  const cycle = wrapped / tau;
  const stanceRatio = 0.62;
  const rearAnchor = -0.17;
  const frontAnchor = 0.17;
  const strideReach = frontAnchor - rearAnchor;
  let strideZ = frontAnchor;
  let lift = 0;
  let toe = 0;

  if (cycle < stanceRatio) {
    // The root advances by exactly the same distance that the foot moves
    // backward in local space. Their sum is constant in world space.
    strideZ = frontAnchor - strideReach * (cycle / stanceRatio);
    // Toe roll is delayed until push-off so the sole stays flat for most
    // of the support interval.
    const pushOff = smoothstep((cycle - stanceRatio * 0.78) / (stanceRatio * 0.22));
    toe = -0.22 * pushOff;
  } else {
    const swing = (cycle - stanceRatio) / (1 - stanceRatio);
    const swingEase = smoothstep(swing);
    strideZ = rearAnchor + strideReach * swingEase;
    lift = 0.14 * Math.sin(Math.PI * swing);
    // Keep the toe tucked just after lift-off, then return it to neutral
    // before landing. The first and last swing samples remain continuous.
    const tuck = 1 - smoothstep(swing / 0.18);
    toe = -0.22 * tuck + 0.14 * Math.sin(Math.PI * swingEase);
  }

  // The foot mesh sole extends 0.12 units below the ankle pivot.
  // Compensate body bounce exactly during stance and add swing clearance.
  const hipHeight = 0.69;
  const soleOffsetY = -0.12;
  const targetY = -hipHeight - soleOffsetY - bodyOffsetY + lift;
  const rawDistance = Math.hypot(targetY, strideZ);
  const minReach = Math.abs(upperLength - lowerLength) + 0.001;
  const maxReach = upperLength + lowerLength - 0.001;
  const distance = clamp(rawDistance, minReach, maxReach);
  const targetAngle = Math.atan2(-strideZ, -targetY);
  const hipCos = clamp(
    (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * upperLength * distance),
    -1, 1
  );
  const kneeCos = clamp(
    (upperLength ** 2 + lowerLength ** 2 - distance ** 2) / (2 * upperLength * lowerLength),
    -1, 1
  );
  const hip = targetAngle - Math.acos(hipCos);
  const knee = Math.PI - Math.acos(kneeCos);
  const plantedFootY = bodyOffsetY + hipHeight + targetY + soleOffsetY;

  return {
    hip, knee, ankle: -(hip + knee), toe,
    strideZ, lift, targetY, plantedFootY, cycle,
    planted: cycle < stanceRatio
  };
}

/** Root travel needed to keep a planted foot stationary in world space. */
export const WALK_STRIDE_DISTANCE_PER_CYCLE = 0.34 / 0.62;

export function getWalkRootAdvance(deltaSeconds, phaseRate = 7.2) {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0 || !Number.isFinite(phaseRate) || phaseRate < 0) {
    throw new RangeError('Walk delta and phase rate must be finite non-negative numbers');
  }
  return deltaSeconds * phaseRate / (Math.PI * 2) * WALK_STRIDE_DISTANCE_PER_CYCLE;
}
