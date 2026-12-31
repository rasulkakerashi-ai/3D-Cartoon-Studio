/**
 * Frame-rate independent acceleration and run/walk blending shared by all rigs.
 * The phase is integrated from the smoothed rate so imported and procedural
 * characters transition without a sudden stride-frequency jump.
 */
const WALK_RATE = 7.2;
const RUN_RATE = 10.2;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const response = (delta, sharpness) => 1 - Math.exp(-clamp(delta, 0, 0.05) * sharpness);

export function createLocomotionDrive() {
  return { phase: 0, phaseRate: 0, runBlend: 0 };
}

export function advanceLocomotionDrive(state, deltaSeconds, action) {
  if (!state || !Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
    throw new RangeError('Locomotion drive requires a state and finite non-negative delta');
  }
  const delta = Math.min(deltaSeconds, 0.05);
  const targetRate = action === 'run' ? RUN_RATE : action === 'walk' ? WALK_RATE : 0;
  const rateAlpha = response(delta, 5.2);
  const blendAlpha = response(delta, 4.6);
  const phaseRate = state.phaseRate + (targetRate - state.phaseRate) * rateAlpha;
  const runTarget = action === 'run' ? 1 : 0;
  const runBlend = clamp(state.runBlend + (runTarget - state.runBlend) * blendAlpha, 0, 1);
  const nextRate = phaseRate < 0.015 && targetRate === 0 ? 0 : phaseRate;
  return {
    phase: state.phase + delta * nextRate,
    phaseRate: nextRate,
    runBlend
  };
}

export const LOCOMOTION_WALK_RATE = WALK_RATE;
export const LOCOMOTION_RUN_RATE = RUN_RATE;
