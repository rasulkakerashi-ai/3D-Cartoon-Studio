/**
 * Small deterministic head/eye motion layered over the walk cycle.
 * The blink envelope is smooth and brief; gaze stays within subtle limits.
 */
export function solveHeadExpression(time, walking, phase = 0) {
  const blinkCycle = ((time % 4.1) + 4.1) % 4.1;
  const blinkDistance = Math.abs(blinkCycle - 3.78);
  const blink = Math.max(0, 1 - blinkDistance / 0.13);
  return {
    pitch: walking ? Math.sin(phase * 2 + 0.35) * 0.018 : Math.sin(time * 0.72) * 0.012,
    yaw: Math.sin(time * 0.43 + 0.7) * 0.035 + (walking ? Math.sin(phase) * 0.012 : 0),
    roll: walking ? Math.sin(phase * 2) * 0.014 : Math.sin(time * 0.55) * 0.012,
    gazeX: Math.sin(time * 0.61 + 0.4) * 0.018,
    gazeY: Math.sin(time * 0.83) * 0.009,
    blink
  };
}
