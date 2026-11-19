import type { GammaDistribution } from '../gamma-distribution'
import { MIN_NORMAL } from './binary64'
import { continuousEvaluation, NONNEGATIVE_SUPPORT } from './continuous-evaluation'
import { continuousQuantile } from './quantile-search'
import { drawGamma } from './samplers/gamma'
import { logGammaPrefix, regularizedGammaLower, regularizedGammaUpper } from './special/incomplete-gamma'
import { inverseNormal } from './special/inverse-normal'
import { logGammaOnePlus } from './special/log-gamma'
import { assertMomentOrder } from './validation'

type GammaMembers = Omit<GammaDistribution, 'kind' | 'parameters'>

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
