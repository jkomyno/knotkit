import type { Probability } from '../probability'

export function clampProbability(value: number): Probability {
  return Math.max(0, Math.min(1, value)) as Probability
}
