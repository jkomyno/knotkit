import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousMembers } from './internal/members/continuous'
import { standardNormalLogDensity } from './internal/normal-density'
import { assertFiniteRange, assertParameter } from './internal/parameters'
import { standardNormalLower, standardNormalUpper } from './internal/special/error-function'
import { inverseNormal } from './internal/special/inverse-normal'
import { NONNEGATIVE_SUPPORT } from './internal/support'

/** The maximum absolute mean of the underlying normal distribution. */
export const LOG_NORMAL_MAX_ABSOLUTE_LOG_MEAN = 100

/** The maximum standard deviation of the underlying normal distribution. */
export const LOG_NORMAL_MAX_LOG_STANDARD_DEVIATION = 10

/** Location and positive scale after taking the natural logarithm. */
export interface LogNormalDistributionParameters {
  readonly logMean: number
  readonly logStandardDeviation: number
}

/** A log-normal distribution on the positive real line. */
export interface LogNormalDistribution
  extends ContinuousDistribution<'log-normal', LogNormalDistributionParameters>, DistributionMoments {}

/**
 * Create a log-normal distribution from the parameters of its underlying normal distribution.
 * Each draw uses two 32-bit words.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported log mean or log standard deviation.
 */
export function logNormalDistribution(parameters: LogNormalDistributionParameters): LogNormalDistribution {
  const { logMean, logStandardDeviation } = parameters

  assertFiniteRange(
    'logNormalDistribution',
    'logMean',
    logMean,
    -LOG_NORMAL_MAX_ABSOLUTE_LOG_MEAN,
    LOG_NORMAL_MAX_ABSOLUTE_LOG_MEAN,
  )
  assertParameter(
    'logNormalDistribution',
    'logStandardDeviation',
    logStandardDeviation,
    Number.isFinite(logStandardDeviation) &&
      logStandardDeviation > 0 &&
      logStandardDeviation <= LOG_NORMAL_MAX_LOG_STANDARD_DEVIATION,
    `a finite number in (0, ${LOG_NORMAL_MAX_LOG_STANDARD_DEVIATION}]`,
  )
  const logVariance = logStandardDeviation * logStandardDeviation
  const mean = Math.exp(logMean + logVariance / 2)
  const variance = Math.expm1(logVariance) * Math.exp(2 * logMean + logVariance)
  const logScale = Math.log(logStandardDeviation)
  const standardized = (x: number): number => (Math.log(x) - logMean) / logStandardDeviation
  const tail = (x: number, upper: boolean): number => {
    const logX = Math.log(x)
    const centered = logX - logMean
    const z = centered / logStandardDeviation
    const probability = upper ? standardNormalUpper(z) : standardNormalLower(z)

    if (probability === 0 || probability === 1) {
      return probability
    }

    // Recover the rounding of the logarithm from its inverse and the rounding
    // of the centering with a two-sum residual. A first-order correction to
    // the normal tail avoids amplifying either error far from the center.
    const reconstructed = Math.exp(logX)
    const roundedMean = centered - logX
    const centeringResidual = logX - (centered - roundedMean) - (logMean + roundedMean)
    const logResidual = Math.log1p((x - reconstructed) / reconstructed)
    const standardResidual = (logResidual + centeringResidual) / logStandardDeviation
    const correction = Math.exp(standardNormalLogDensity(z)) * standardResidual

    return upper ? probability - correction : probability + correction
  }

  return continuousMembers({
    kind: 'log-normal',
    parameters: { logMean, logStandardDeviation },
    support: NONNEGATIVE_SUPPORT,
    logDensity: (x) => (x === 0 ? -Infinity : standardNormalLogDensity(standardized(x)) - logScale - Math.log(x)),
    lowerTail: (x) => tail(x, false),
    upperTail: (x) => tail(x, true),
    quantile: { inverse: (p) => Math.exp(logMean + logStandardDeviation * inverseNormal(p)) },
    moments: {
      mean,
      variance,
      rawMomentFromOrderTwo: (order) => Math.exp(order * (logMean + (order * logVariance) / 2)),
    },
  })
}
