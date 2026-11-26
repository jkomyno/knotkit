import type { RandomSource } from 'knotkit/prng'
import { drawGamma, drawLogUnitGamma } from './gamma'

const LAST_BELOW_ONE = 1 - Number.EPSILON / 2

/** Normalize independent gamma draws to a beta draw, retaining the small-shape pair in log space. */
export function drawBeta(alpha: number, beta: number, random: RandomSource): number {
  let draw: number

  if (alpha < 1 && beta < 1) {
    const first = drawLogUnitGamma(alpha, random)
    const second = drawLogUnitGamma(beta, random)
    const inverseOdds = Math.exp(second - first)

    draw = Number.isFinite(inverseOdds) ? 1 / (1 + inverseOdds) : Math.exp(first - second)
  } else {
    const first = drawGamma(alpha, 1, random)
    const second = drawGamma(beta, 1, random)

    draw = first / (first + second)
  }

  return Math.max(Number.MIN_VALUE, Math.min(LAST_BELOW_ONE, draw))
}
