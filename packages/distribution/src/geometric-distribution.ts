import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { integerLatticeMembers } from './internal/members/integer-lattice'
import { assertFiniteRange } from './internal/parameters'
import { openUnitUniform } from './internal/uniform'
import type { Probability } from './probability'

/** The smallest supported geometric success probability. */
export const GEOMETRIC_MIN_SUCCESS_PROBABILITY = 1e-8

export interface GeometricDistributionParameters {
  /** Success probability, from `GEOMETRIC_MIN_SUCCESS_PROBABILITY` through one. */
  readonly successProbability: Probability
}

/** The count of failures before the first success. */
export interface GeometricDistribution
  extends DiscreteDistribution<'geometric', GeometricDistributionParameters>, DistributionMoments {}

/**
 * Construct the distribution of failures before the first success. A success
 * probability of one gives a point mass at zero.
 *
 * Draws consume two 32-bit words for closed-form inversion, including point
 * masses.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported success probability.
 */
export function geometricDistribution({ successProbability }: GeometricDistributionParameters): GeometricDistribution {
  assertFiniteRange(
    'geometricDistribution',
    'successProbability',
    successProbability,
    GEOMETRIC_MIN_SUCCESS_PROBABILITY,
    1,
  )
  const mean = (1 - successProbability) / successProbability
  const logSuccess = Math.log(successProbability)
  const logFailure = Math.log1p(-successProbability)
  const inversion = (p: Probability): number => Math.floor(Math.log1p(-p) / logFailure)

  return integerLatticeMembers({
    kind: 'geometric',
    parameters: { successProbability },
    support: { lowerBound: 0, upperBound: successProbability === 1 ? 0 : Infinity },
    logMass: (k) => logSuccess + k * logFailure,
    lowerTail: (k) => -Math.expm1((k + 1) * logFailure),
    upperTail: (k) => Math.exp((k + 1) * logFailure),
    quantileEstimate: inversion,
    moments: { mean, variance: mean / successProbability, factorialMomentRatio: (k) => k * mean },
    createDraw: () => (random) => inversion(openUnitUniform(random)),
  })
}
