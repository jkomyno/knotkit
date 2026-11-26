import type { ContinuousDistribution, DistributionMoments } from '../distribution'
import { MIN_NORMAL } from './binary64'
import { continuousMembers } from './members/continuous'
import { drawGamma } from './samplers/gamma'
import { logGammaPrefix, regularizedGammaLower, regularizedGammaUpper } from './special/incomplete-gamma'
import { inverseNormal } from './special/inverse-normal'
import { logGammaOnePlus } from './special/log-gamma'
import { NONNEGATIVE_SUPPORT } from './support'

export function gammaMembers<K extends string, P extends object>(
  kind: K,
  parameters: P,
  shape: number,
  rate: number,
): ContinuousDistribution<K, P> & DistributionMoments {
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

  return continuousMembers({
    kind,
    parameters,
    support: NONNEGATIVE_SUPPORT,
    logDensity: logDensityAt,
    density: (x) => (x === 0 ? zeroDensity : Math.exp(logDensityAt(x))),
    lowerTail: (x) => {
      const scaled = x * rate

      return scaled < MIN_NORMAL ? Math.exp(logLowerAtSmallScaled(x)) : regularizedGammaLower(shape, scaled)
    },
    upperTail: (x) => {
      const scaled = x * rate

      return scaled < MIN_NORMAL ? -Math.expm1(logLowerAtSmallScaled(x)) : regularizedGammaUpper(shape, scaled)
    },
    quantile: {
      search: {
        estimate: (p) => (shape + Math.sqrt(shape) * inverseNormal(p)) / rate,
        logDensityDerivative: (x) => (shape - 1) / x - rate,
      },
    },
    draw: (random) => drawGamma(shape, rate, random),
    moments: {
      mean,
      variance,
      rawMomentFromOrderTwo: (order) => {
        let moment = 1

        for (let i = 0; i < order; i += 1) {
          moment *= (shape + i) / rate
        }

        return moment
      },
    },
  })
}
