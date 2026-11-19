import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousEvaluation, NONNEGATIVE_SUPPORT } from './internal/continuous-evaluation'
import { inverseTransform } from './internal/inverse-transform'
import { assertRate, MAX_RATE, MIN_RATE } from './internal/rate-parameter'
import { assertMomentOrder } from './internal/validation'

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
  assertRate(rate)
  const logRate = Math.log(rate)
  const mean = 1 / rate
  const inverse = (p: number): number => -Math.log1p(-p) / rate

  return {
    kind: 'exponential',
    parameters: Object.freeze({ rate }),
    support: NONNEGATIVE_SUPPORT,
    mean,
    variance: mean * mean,
    ...continuousEvaluation(
      NONNEGATIVE_SUPPORT,
      (x) => logRate - x * rate,
      (x) => -Math.expm1(-x * rate),
      (x) => Math.exp(-x * rate),
      (x) => (x === 0 ? rate : Math.exp(logRate - x * rate)),
    ),
    rawMoment: (order) => {
      assertMomentOrder(order)
      let moment = 1
      for (let i = 1; i <= order; i += 1) {
        moment *= i / rate
      }
      return moment
    },
    ...inverseTransform(inverse),
  }
}
