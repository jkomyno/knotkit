import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousEvaluation } from './internal/continuous-evaluation'
import { openUnitUniform } from './internal/uniform'
import { assertEvaluationPoint, assertMomentOrder, assertParameter } from './internal/validation'

/** The ordered finite endpoints of a uniform law. */
export interface UniformDistributionParameters {
  readonly lowerBound: number
  readonly upperBound: number
}

/** A uniform law on a nonempty finite interval. */
export interface UniformDistribution
  extends ContinuousDistribution<'uniform', UniformDistributionParameters>, DistributionMoments {}

/** Get the adjacent double below a finite value, including zero and negative values. */
function previousFloat(value: number): number {
  if (value === 0) {
    return -Number.MIN_VALUE
  }
  const bytes = new DataView(new ArrayBuffer(8))
  bytes.setFloat64(0, value)
  bytes.setBigUint64(0, bytes.getBigUint64(0) + (value < 0 ? 1n : -1n))
  return bytes.getFloat64(0)
}

/**
 * Create a uniform law on a finite interval. Draws use two 32-bit words and exclude the upper bound.
 * The same seed replays on the same engine build and platform. Draw sequences on a different engine
 * can diverge after a single differing calculation.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for non-finite or unordered bounds.
 */
export function uniformDistribution(parameters: UniformDistributionParameters): UniformDistribution {
  const { lowerBound, upperBound } = parameters
  assertParameter('lowerBound', lowerBound, Number.isFinite(lowerBound))
  assertParameter('upperBound', upperBound, Number.isFinite(upperBound) && upperBound > lowerBound)
  const support = Object.freeze({ lowerBound, upperBound })
  const width = upperBound - lowerBound
  const wide = width === Infinity
  const halfWidth = wide ? upperBound / 2 - lowerBound / 2 : width / 2
  const density = wide ? 0.5 / halfWidth : 1 / width
  const logDensity = wide ? -Math.log(halfWidth) - Math.LN2 : -Math.log(width)
  const mean = wide ? lowerBound / 2 + upperBound / 2 : lowerBound + halfWidth
  const varianceScale = wide ? halfWidth / Math.sqrt(3) : width / Math.sqrt(12)
  const variance = varianceScale * varianceScale
  const inverse = (p: number): number => {
    if (p === 0) {
      return lowerBound
    }
    if (p === 1) {
      return upperBound
    }
    if (wide) {
      return lowerBound * (1 - p) + upperBound * p
    }
    return p <= 0.5 ? lowerBound + width * p : upperBound - width * (1 - p)
  }
  const lastIncluded = previousFloat(upperBound)

  return {
    kind: 'uniform',
    parameters: support,
    support,
    mean,
    variance,
    ...continuousEvaluation(
      support,
      () => logDensity,
      (x) => (wide ? (x / 2 - lowerBound / 2) / halfWidth : (x - lowerBound) / width),
      (x) => (wide ? (upperBound / 2 - x / 2) / halfWidth : (upperBound - x) / width),
      () => density,
    ),
    rawMoment: (order) => {
      assertMomentOrder(order)
      if (order === 0) {
        return 1
      }
      if (order === 1) {
        return mean
      }
      // Divide the difference of powers by the interval width before
      // restoring scale, so adjacent endpoints and wide intervals both work.
      const scale = Math.max(Math.abs(lowerBound), Math.abs(upperBound))
      const lower = lowerBound / scale
      const upper = upperBound / scale
      let normalizedSum = 0
      for (let i = 0; i <= order; i += 1) {
        normalizedSum += lower ** i * upper ** (order - i)
      }
      const normalizedMoment = normalizedSum / (order + 1)
      if (normalizedMoment === 0) {
        return 0
      }
      const poweredScale = scale ** order
      return Number.isFinite(poweredScale)
        ? poweredScale * normalizedMoment
        : Math.sign(normalizedMoment) * Math.exp(order * Math.log(scale) + Math.log(Math.abs(normalizedMoment)))
    },
    quantile: (p) => {
      assertEvaluationPoint(p)
      return inverse(p)
    },
    draw: (random) => Math.min(lastIncluded, inverse(openUnitUniform(random))),
  }
}
