/** Shared run and jump motion envelopes for the lightweight preview rig. */
export const RUN_PHASE_RATE = 10.2;
export const JUMP_DURATION = 0.96;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = v => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
export function solveJumpPose(progress) {
  const t = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  const takeoff = smooth(t / 0.22);
  const landing = smooth((t - 0.76) / 0.24);
  const landingWeight = smooth((t - 0.88) / 0.12);
  const flight = t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t);
  const impactEnvelope = Math.exp(-Math.pow((t - 0.86) / 0.075, 2));
  const impactFade = 1 - smooth((t - 0.92) / 0.08);
  const impact = impactEnvelope * impactFade;
  const actionWave = Math.sin(Math.PI * 2 * t);
  const landingAsymmetry = 0.035 * impact * actionWave;
  const spineRecoil = 0.032 * impact - 0.012 * flight * actionWave;
  return { rootY: 0.62 * flight, bodyPitch: -0.10 * takeoff + 0.055 * landing,
    bodyYaw: 0.024 * flight * actionWave,
    bodyRoll: 0.018 * flight * Math.cos(Math.PI * 2 * t),
    pelvisDrop: 0.055 * impact, spineRecoil, hipSpread: 0.045 * impact,
    landingAsymmetry,
    hipFold: -0.48 * flight + 0.10 * impact, kneeFold: 0.78 * flight + 0.34 * impact,
    ankleFold: -0.22 * flight - 0.12 * impact, armRaise: -0.52 * flight,
    landingCompression: 0.10 * impact, elbowFold: 0.24 * flight + 0.12 * impact, finished: t >= 1 };
}
export function solveRunDynamics(phase) {
  const p = Number.isFinite(phase) ? phase : 0;
  return { bob: 0.022 * (1 - Math.cos(2 * p)), pitch: 0.052 + Math.sin(p) * 0.014,
    yaw: Math.sin(p) * 0.026,
    roll: Math.sin(2 * p) * 0.021, armBoost: 1.18, legBoost: 1.12,
    supportShift: -Math.cos(p) * 0.031, counterLean: Math.cos(p) * 0.023,
    headCounterYaw: -Math.sin(p) * 0.018,
    headCounterRoll: -Math.sin(2 * p) * 0.010 };
}
