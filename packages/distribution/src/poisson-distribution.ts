import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { integerLatticeMembers } from './internal/members/integer-lattice'
import { assertFiniteRange } from './internal/parameters'
import { poissonInversionDraw, poissonRejectionDraw } from './internal/samplers/poisson'
import { regularizedGammaLower, regularizedGammaUpper } from './internal/special/incomplete-gamma'
import { inverseNormal } from './internal/special/inverse-normal'
import { logPoissonMass } from './internal/special/loader'

/** The largest supported Poisson mean. */
export const POISSON_MAX_MEAN = 100_000

export interface PoissonDistributionParameters {
  /** Expected count, from zero through `POISSON_MAX_MEAN`. */
  readonly mean: number
}

/** A Poisson count distribution. */
export interface PoissonDistribution
  extends DiscreteDistribution<'poisson', PoissonDistributionParameters>, DistributionMoments {}

/**
 * Construct a Poisson count distribution. Mean zero gives a point mass at zero.
 *
 * Draws consume two 32-bit words for mean below 10, including zero,
 * and a variable number for transformed rejection at or above mean 10.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported mean.
 */
export function poissonDistribution({ mean }: PoissonDistributionParameters): PoissonDistribution {
  assertFiniteRange('poissonDistribution', 'mean', mean, 0, POISSON_MAX_MEAN)
  const deviation = Math.sqrt(mean)

  return integerLatticeMembers({
    kind: 'poisson',
    parameters: { mean },
    support: { lowerBound: 0, upperBound: mean === 0 ? 0 : Infinity },
    logMass: (k) => logPoissonMass(k, mean),
    lowerTail: (k) => regularizedGammaUpper(k + 1, mean),
    upperTail: (k) => regularizedGammaLower(k + 1, mean),
    quantileEstimate: (p) => mean + deviation * inverseNormal(p),
    moments: { mean, variance: mean, factorialMomentRatio: () => mean },
    createDraw: (quantile) => (mean < 10 ? poissonInversionDraw(mean, quantile) : poissonRejectionDraw(mean)),
  })
}
