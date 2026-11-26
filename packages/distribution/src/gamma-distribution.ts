import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { gammaMembers } from './internal/gamma-members'
import { assertFiniteRange } from './internal/parameters'
import { assertRate, MAX_RATE, MIN_RATE } from './internal/rate-parameter'

/** The supported shape range includes small, highly skewed gamma distributions. */
export const GAMMA_MIN_SHAPE = 0.001
export const GAMMA_MAX_SHAPE = 1e5

/** The supported positive rates. */
export const GAMMA_MIN_RATE: number = MIN_RATE
export const GAMMA_MAX_RATE: number = MAX_RATE

/** Shape and rate of a gamma distribution. The scale is the reciprocal of the rate. */
export interface GammaDistributionParameters {
  readonly shape: number
  readonly rate: number
}

/** A gamma distribution on the nonnegative real line. */
export interface GammaDistribution
  extends ContinuousDistribution<'gamma', GammaDistributionParameters>, DistributionMoments {}

/**
 * Create a gamma distribution with the given shape and rate.
 * Each rejection draw consumes a variable number of 32-bit words. Shapes below one use a log-space boost.
 * A positive draw beneath binary64's range rounds to the smallest positive double.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported shape or rate.
 */
export function gammaDistribution(parameters: GammaDistributionParameters): GammaDistribution {
  const { shape, rate } = parameters

  assertFiniteRange('gammaDistribution', 'shape', shape, GAMMA_MIN_SHAPE, GAMMA_MAX_SHAPE)
  assertRate('gammaDistribution', rate)
  return gammaMembers('gamma', { shape, rate }, shape, rate)
}
