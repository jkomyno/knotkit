import type { ContinuousDistribution, DistributionMoments } from './distribution'
import { continuousMembers } from './internal/members/continuous'
import { assertParameter } from './internal/parameters'
import { openUnitUniform } from './internal/uniform'

/** The ordered finite endpoints of a uniform distribution. */
export interface UniformDistributionParameters {
  readonly lowerBound: number
  readonly upperBound: number
}

/** A uniform distribution on a nonempty finite interval. */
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
 * Create a uniform distribution on a finite interval. Draws use two 32-bit words and exclude the upper bound.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` for non-finite or unordered bounds.
 */
export function uniformDistribution(parameters: UniformDistributionParameters): UniformDistribution {
  const { lowerBound, upperBound } = parameters

  assertParameter('uniformDistribution', 'lowerBound', lowerBound, Number.isFinite(lowerBound), 'a finite number')
  assertParameter(
    'uniformDistribution',
    'upperBound',
    upperBound,
    Number.isFinite(upperBound) && upperBound > lowerBound,
    'a finite number above lowerBound',
  )
  const width = upperBound - lowerBound
  const wide = width === Infinity
  const halfWidth = wide ? upperBound / 2 - lowerBound / 2 : width / 2
  const density = wide ? 0.5 / halfWidth : 1 / width
  const logDensity = wide ? -Math.log(halfWidth) - Math.LN2 : -Math.log(width)
  const mean = wide ? lowerBound / 2 + upperBound / 2 : lowerBound + halfWidth
  const varianceScale = wide ? halfWidth / Math.sqrt(3) : width / Math.sqrt(12)
  const inverse = (p: number): number => {
    if (wide) {
      return lowerBound * (1 - p) + upperBound * p
    }

    return p <= 0.5 ? lowerBound + width * p : upperBound - width * (1 - p)
  }
  const lastIncluded = previousFloat(upperBound)

  return continuousMembers({
    kind: 'uniform',
    parameters: { lowerBound, upperBound },
    support: { lowerBound, upperBound },
    logDensity: () => logDensity,
    density: () => density,
    lowerTail: (x) => (wide ? (x / 2 - lowerBound / 2) / halfWidth : (x - lowerBound) / width),
    upperTail: (x) => (wide ? (upperBound / 2 - x / 2) / halfWidth : (upperBound - x) / width),
    quantile: { inverse },
    draw: (random) => Math.min(lastIncluded, inverse(openUnitUniform(random))),
    moments: {
      mean,
      variance: varianceScale * varianceScale,
      rawMomentFromOrderTwo: (order) => {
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
    },
  })
}
