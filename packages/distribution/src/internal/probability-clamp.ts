import type { Probability } from '../probability'

export const ZERO_PROBABILITY = 0 as Probability
export const ONE_PROBABILITY = 1 as Probability

export function clampProbability(value: number): Probability {
  return Math.max(0, Math.min(1, value)) as Probability
}
