import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousEvaluation, NONNEGATIVE_SUPPORT } from './internal/continuous-evaluation'
import { continuousQuantile } from './internal/quantile-search'
import { assertRate, MAX_RATE, MIN_RATE } from './internal/rate-parameter'
import { drawGamma } from './internal/samplers/gamma'
import { logGammaPrefix, regularizedGammaLower, regularizedGammaUpper } from './internal/special/incomplete-gamma'
import { inverseNormal } from './internal/special/inverse-normal'
import { logGammaOnePlus } from './internal/special/log-gamma'
import { assertMomentOrder, assertParameter } from './internal/validation'

/** The supported shape range includes small, highly skewed gamma laws. */
export const GAMMA_MIN_SHAPE = 0.001
export const GAMMA_MAX_SHAPE = 1e5

/** The supported positive rates. */
export const GAMMA_MIN_RATE: number = MIN_RATE
export const GAMMA_MAX_RATE: number = MAX_RATE

/** Shape and rate of a gamma law. The scale is the reciprocal of the rate. */
export interface GammaDistributionParameters {
  readonly shape: number
  readonly rate: number
}

/** A gamma law on the nonnegative real line. */
export interface GammaDistribution
  extends ContinuousDistribution<'gamma', GammaDistributionParameters>, DistributionMoments {}

type GammaMembers = Omit<GammaDistribution, 'kind' | 'parameters'>
const MIN_NORMAL = 2 ** -1022

/** Gamma evaluations for validated parameters, shared by the gamma and chi-squared factories. */
export function gammaMembers(shape: number, rate: number): GammaMembers {
  const mean = shape / rate
  const variance = mean / rate
  const logRate = Math.log(rate)
  const logGammaNextShape = logGammaOnePlus(shape)
  const zeroDensity = shape < 1 ? Infinity : shape === 1 ? rate : 0
  // For a subnormal scaled argument the higher powers of the gamma series
  // cannot contribute. Form the leading term from the unscaled logs.
  const logLowerAtSmallScaled = (x: number): number => shape * (Math.log(x) + logRate) - logGammaNextShape
  const smallShapeLogFactor = (x: number, scaled: number): number =>
    scaled < MIN_NORMAL ? logLowerAtSmallScaled(x) : shape * Math.log(scaled) - scaled - logGammaNextShape
  const logDensityAt = (x: number): number => {
    if (x === 0) {
      return Math.log(zeroDensity)
    }
    const scaled = x * rate
    if (scaled === Infinity) {
      return -Infinity
    }
    if (shape === 1) {
      return logRate - scaled
    }
    if (shape < 1) {
      const logFactor = smallShapeLogFactor(x, scaled)
      const numerator = shape * Math.exp(logFactor)
      const density = numerator / x
      if (numerator >= MIN_NORMAL && density >= MIN_NORMAL && Number.isFinite(density)) {
        return Math.log(density)
      }
      return logFactor + Math.log(shape) - Math.log(x)
    }
    if (scaled < MIN_NORMAL) {
      return logLowerAtSmallScaled(x) + Math.log(shape) - Math.log(x)
    }
    return logGammaPrefix(shape, scaled) - Math.log(x)
  }

  const evaluation = continuousEvaluation(
    NONNEGATIVE_SUPPORT,
    logDensityAt,
    (x) => {
      const scaled = x * rate
      return scaled < MIN_NORMAL ? Math.exp(logLowerAtSmallScaled(x)) : regularizedGammaLower(shape, scaled)
    },
    (x) => {
      const scaled = x * rate
      return scaled < MIN_NORMAL ? -Math.expm1(logLowerAtSmallScaled(x)) : regularizedGammaUpper(shape, scaled)
    },
    (x) => (x === 0 ? zeroDensity : Math.exp(logDensityAt(x))),
  )

  return {
    support: NONNEGATIVE_SUPPORT,
    mean,
    variance,
    ...evaluation,
    rawMoment: (order) => {
      assertMomentOrder(order)
      let moment = 1
      for (let i = 0; i < order; i += 1) {
        moment *= (shape + i) / rate
      }
      return moment
    },
    quantile: (p) => {
      const estimate = (shape + Math.sqrt(shape) * inverseNormal(p)) / rate
      return continuousQuantile(
        p,
        0,
        Infinity,
        evaluation.cumulativeProbability,
        evaluation.density,
        estimate,
        evaluation.survivalProbability,
        (x) => (shape - 1) / x - rate,
      )
    },
    draw: (random) => drawGamma(shape, rate, random),
  }
}

/**
 * Create a gamma law with the given shape and rate.
 * Each rejection draw consumes a variable number of 32-bit words. Shapes below one use a log-space boost.
 * The same seed replays on the same engine build and platform. A different engine can diverge after a single comparison.
 * A positive draw beneath binary64's range rounds to the smallest positive double.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for an unsupported shape or rate.
 */
export function gammaDistribution(parameters: GammaDistributionParameters): GammaDistribution {
  const { shape, rate } = parameters
  assertParameter('shape', shape, Number.isFinite(shape) && shape >= GAMMA_MIN_SHAPE && shape <= GAMMA_MAX_SHAPE)
  assertRate(rate)
  return { kind: 'gamma', parameters: Object.freeze({ shape, rate }), ...gammaMembers(shape, rate) }
}
