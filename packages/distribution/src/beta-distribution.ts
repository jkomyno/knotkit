import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousEvaluation, UNIT_INTERVAL_SUPPORT } from './internal/continuous-evaluation'
import { continuousQuantile } from './internal/quantile-search'
import { drawBeta } from './internal/samplers/beta'
import { logBetaPrefix, regularizedBetaLower, regularizedBetaUpper } from './internal/special/incomplete-beta'
import { inverseNormal } from './internal/special/inverse-normal'
import { assertMomentOrder, assertParameter } from './internal/validation'

/** The supported range of each beta shape. */
export const BETA_MIN_SHAPE = 0.001
export const BETA_MAX_SHAPE = 1e5

/** The two positive shapes of a beta law. */
export interface BetaDistributionParameters {
  readonly alpha: number
  readonly beta: number
}

/** A beta law on the closed unit interval. */
export interface BetaDistribution
  extends ContinuousDistribution<'beta', BetaDistributionParameters>, DistributionMoments {}

function endpointDensity(shape: number, other: number): number {
  return shape < 1 ? Infinity : shape === 1 ? other : 0
}

/**
 * Create a beta law with the given shapes.
 * Each draw normalizes two gamma draws and consumes a variable number of 32-bit words. Small-shape pairs
 * use log-space normalization. Draws replay on the same engine build and platform with the same seed.
 * A different engine can diverge after a single comparison. Rounding at an endpoint keeps the result interior.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported alpha or beta shape.
 */
export function betaDistribution(parameters: BetaDistributionParameters): BetaDistribution {
  const { alpha, beta } = parameters
  assertParameter('alpha', alpha, Number.isFinite(alpha) && alpha >= BETA_MIN_SHAPE && alpha <= BETA_MAX_SHAPE)
  assertParameter('beta', beta, Number.isFinite(beta) && beta >= BETA_MIN_SHAPE && beta <= BETA_MAX_SHAPE)
  const total = alpha + beta
  const mean = alpha / total
  const variance = (mean * (beta / total)) / (total + 1)
  const zeroDensity = endpointDensity(alpha, beta)
  const oneDensity = endpointDensity(beta, alpha)
  const logDensityAt = (x: number): number => {
    if (x === 0) {
      return Math.log(zeroDensity)
    }
    if (x === 1) {
      return Math.log(oneDensity)
    }
    return logBetaPrefix(alpha, beta, x) - Math.log(x) - Math.log1p(-x)
  }
  const evaluation = continuousEvaluation(
    UNIT_INTERVAL_SUPPORT,
    logDensityAt,
    (x) => regularizedBetaLower(alpha, beta, x),
    (x) => regularizedBetaUpper(alpha, beta, x),
    (x) => (x === 0 ? zeroDensity : x === 1 ? oneDensity : Math.exp(logDensityAt(x))),
  )

  return {
    kind: 'beta',
    parameters: Object.freeze({ alpha, beta }),
    support: UNIT_INTERVAL_SUPPORT,
    mean,
    variance,
    ...evaluation,
    rawMoment: (order) => {
      assertMomentOrder(order)
      let moment = 1
      for (let i = 0; i < order; i += 1) {
        moment *= (alpha + i) / (total + i)
      }
      return moment
    },
    quantile: (p) =>
      continuousQuantile(
        p,
        0,
        1,
        evaluation.cumulativeProbability,
        evaluation.density,
        mean + Math.sqrt(variance) * inverseNormal(p),
        evaluation.survivalProbability,
        (x) => (alpha - 1) / x - (beta - 1) / (1 - x),
      ),
    draw: (random) => drawBeta(alpha, beta, random),
  }
}
