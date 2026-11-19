import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { GAMMA_MAX_SHAPE, GAMMA_MIN_SHAPE } from './gamma-distribution'
import { gammaMembers } from './internal/gamma-members'
import { assertFiniteRange } from './internal/validation'

/** The smallest supported positive degrees of freedom. */
export const CHI_SQUARED_MIN_DEGREES_OF_FREEDOM: number = 2 * GAMMA_MIN_SHAPE

/** The largest supported degrees of freedom. */
export const CHI_SQUARED_MAX_DEGREES_OF_FREEDOM: number = 2 * GAMMA_MAX_SHAPE

/** Positive degrees of freedom, which can be fractional. */
export interface ChiSquaredDistributionParameters {
  readonly degreesOfFreedom: number
}

/** A chi-squared distribution on the nonnegative real line. */
export interface ChiSquaredDistribution
  extends ContinuousDistribution<'chi-squared', ChiSquaredDistributionParameters>, DistributionMoments {}

/**
 * Create a chi-squared distribution, equivalent to a gamma with half the degrees of freedom as shape and rate one half.
 * Each rejection draw consumes a variable number of 32-bit words.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for unsupported degrees of freedom.
 */
export function chiSquaredDistribution(parameters: ChiSquaredDistributionParameters): ChiSquaredDistribution {
  const { degreesOfFreedom } = parameters
  assertFiniteRange(
    'degreesOfFreedom',
    degreesOfFreedom,
    CHI_SQUARED_MIN_DEGREES_OF_FREEDOM,
    CHI_SQUARED_MAX_DEGREES_OF_FREEDOM,
  )
  return {
    kind: 'chi-squared',
    parameters: Object.freeze({ degreesOfFreedom }),
    ...gammaMembers(degreesOfFreedom / 2, 0.5),
  }
}
