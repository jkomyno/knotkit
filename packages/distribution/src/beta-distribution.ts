import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousMembers } from './internal/members/continuous'
import { assertFiniteRange } from './internal/parameters'
import { drawBeta } from './internal/samplers/beta'
import { logBetaPrefix, regularizedBetaLower, regularizedBetaUpper } from './internal/special/incomplete-beta'
import { inverseNormal } from './internal/special/inverse-normal'
import { UNIT_INTERVAL_SUPPORT } from './internal/support'

/** The supported range of each beta shape. */
export const BETA_MIN_SHAPE = 0.001
export const BETA_MAX_SHAPE = 1e5

/** The two positive shapes of a beta distribution. */
export interface BetaDistributionParameters {
  readonly alpha: number
  readonly beta: number
}

/** A beta distribution on the closed unit interval. */
export interface BetaDistribution
  extends ContinuousDistribution<'beta', BetaDistributionParameters>, DistributionMoments {}

function endpointDensity(shape: number, other: number): number {
  return shape < 1 ? Infinity : shape === 1 ? other : 0
}

/**
 * Create a beta distribution with the given shapes.
 * Each draw normalizes two gamma draws and consumes a variable number of 32-bit words. Small-shape pairs
 * use log-space normalization. Rounding at an endpoint keeps the result interior.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported alpha or beta shape.
 */
export function betaDistribution(parameters: BetaDistributionParameters): BetaDistribution {
  const { alpha, beta } = parameters

  assertFiniteRange('betaDistribution', 'alpha', alpha, BETA_MIN_SHAPE, BETA_MAX_SHAPE)
  assertFiniteRange('betaDistribution', 'beta', beta, BETA_MIN_SHAPE, BETA_MAX_SHAPE)
  const total = alpha + beta
  const mean = alpha / total
  const variance = (mean * (beta / total)) / (total + 1)
  const deviation = Math.sqrt(variance)
  const zeroDensity = endpointDensity(alpha, beta)
  const oneDensity = endpointDensity(beta, alpha)
  const logDensity = (x: number): number => {
    if (x === 0) {
      return Math.log(zeroDensity)
    }

    if (x === 1) {
      return Math.log(oneDensity)
    }

    return logBetaPrefix(alpha, beta, x) - Math.log(x) - Math.log1p(-x)
  }

  return continuousMembers({
    kind: 'beta',
    parameters: { alpha, beta },
    support: UNIT_INTERVAL_SUPPORT,
    logDensity,
    density: (x) => (x === 0 ? zeroDensity : x === 1 ? oneDensity : Math.exp(logDensity(x))),
    lowerTail: (x) => regularizedBetaLower(alpha, beta, x),
    upperTail: (x) => regularizedBetaUpper(alpha, beta, x),
    quantile: {
      search: {
        estimate: (p) => mean + deviation * inverseNormal(p),
        logDensityDerivative: (x) => (alpha - 1) / x - (beta - 1) / (1 - x),
      },
    },
    draw: (random) => drawBeta(alpha, beta, random),
    moments: {
      mean,
      variance,
      rawMomentFromOrderTwo: (order) => {
        let moment = 1

        for (let i = 0; i < order; i += 1) {
          moment *= (alpha + i) / (total + i)
        }

        return moment
      },
    },
  })
}
