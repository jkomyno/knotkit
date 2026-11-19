import type { RandomSource } from '@knotkit/prng'
import type { DiscreteDistribution, DistributionMoments } from './distribution'
import { discreteMembers, pointMassDraw, rawDiscreteMoment } from './internal/discrete-members'
import { openUnitUniform } from './internal/uniform'
import { assertParameter } from './internal/validation'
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
 * Construct the law of failures before the first success. A success probability
 * of one gives a point mass at zero.
 *
 * Draws consume two 32-bit words for closed-form inversion, including point
 * masses. The same seed replays on the same engine build and platform. A different
 * engine can round an inversion differently.
 *
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported success probability.
 */
export function geometricDistribution({ successProbability }: GeometricDistributionParameters): GeometricDistribution {
  assertParameter(
    'successProbability',
    successProbability,
    Number.isFinite(successProbability) &&
      successProbability >= GEOMETRIC_MIN_SUCCESS_PROBABILITY &&
      successProbability <= 1,
  )
  const mean = (1 - successProbability) / successProbability
  const pointMass = successProbability === 1 ? 0 : undefined
  const logSuccess = Math.log(successProbability)
  const logFailure = Math.log1p(-successProbability)
  const inversion = (p: Probability): number => pointMass ?? Math.floor(Math.log1p(-p) / logFailure)
  const members = discreteMembers(
    0,
    pointMass ?? Infinity,
    (k) => logSuccess + k * logFailure,
    (k) => -Math.expm1((k + 1) * logFailure),
    (k) => Math.exp((k + 1) * logFailure),
    inversion,
  )
  return Object.freeze({
    kind: 'geometric' as const,
    parameters: Object.freeze({ successProbability }),
    ...members,
    mean,
    variance: mean / successProbability,
    rawMoment: (order: number) => rawDiscreteMoment(order, mean, pointMass, (k) => k * mean),
    draw:
      pointMass === undefined ? (random: RandomSource) => inversion(openUnitUniform(random)) : pointMassDraw(pointMass),
  })
}
