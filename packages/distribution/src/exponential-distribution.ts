import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousMembers } from './internal/members/continuous'
import { assertRate, MAX_RATE, MIN_RATE } from './internal/rate-parameter'
import { NONNEGATIVE_SUPPORT } from './internal/support'

/** The supported positive rates. */
export const EXPONENTIAL_MIN_RATE: number = MIN_RATE
export const EXPONENTIAL_MAX_RATE: number = MAX_RATE

/** The positive rate of an exponential distribution. */
export interface ExponentialDistributionParameters {
  readonly rate: number
}

/** An exponential distribution on the nonnegative real line. */
export interface ExponentialDistribution
  extends ContinuousDistribution<'exponential', ExponentialDistributionParameters>, DistributionMoments {}

/**
 * Create an exponential distribution with mean equal to the reciprocal of the rate.
 * Each draw uses two 32-bit words.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported rate.
 */
export function exponentialDistribution(parameters: ExponentialDistributionParameters): ExponentialDistribution {
  const { rate } = parameters

  assertRate('exponentialDistribution', rate)
  const logRate = Math.log(rate)
  const mean = 1 / rate

  return continuousMembers({
    kind: 'exponential',
    parameters: { rate },
    support: NONNEGATIVE_SUPPORT,
    logDensity: (x) => logRate - x * rate,
    density: (x) => (x === 0 ? rate : Math.exp(logRate - x * rate)),
    lowerTail: (x) => -Math.expm1(-x * rate),
    upperTail: (x) => Math.exp(-x * rate),
    quantile: { inverse: (p) => -Math.log1p(-p) / rate },
    moments: {
      mean,
      variance: mean * mean,
      rawMomentFromOrderTwo: (order) => {
        let moment = 1

        for (let i = 1; i <= order; i += 1) {
          moment *= i / rate
        }

        return moment
      },
    },
  })
}
