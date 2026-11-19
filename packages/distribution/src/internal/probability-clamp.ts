import type { Probability } from '../probability'

/** Clamp a computed probability after roundoff. Only internal numerical kernels use this boundary. */
export function clampProbability(value: number): Probability {
  return Math.max(0, Math.min(1, value)) as Probability
}
