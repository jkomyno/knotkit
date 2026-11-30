import { describe, expect, it } from 'bun:test'
import {
  CONTINUOUS_DISTRIBUTION_KINDS,
  __CONTINUOUS_DISTRIBUTION_LAYOUTS,
  CUSTOM_DISTRIBUTION_KINDS,
  __CUSTOM_DISTRIBUTION_LAYOUTS,
  type ContinuousDistribution,
  type ContinuousDistributionKind,
  type CustomDistributionKind,
  DISCRETE_DISTRIBUTION_KINDS,
  __DISCRETE_DISTRIBUTION_LAYOUTS,
  DISTRIBUTION_MAX_MOMENT_ORDER,
  type DiscreteDistribution,
  type DiscreteDistributionKind,
  type Probability,
} from '../../src'
import { continuousPresets, customPresets, discretePresets } from './helpers/presets'

function discretePreset<K extends DiscreteDistributionKind>(kind: K) {
  return __DISCRETE_DISTRIBUTION_LAYOUTS[kind](discretePresets[kind])
}

function continuousPreset<K extends ContinuousDistributionKind>(kind: K) {
  return __CONTINUOUS_DISTRIBUTION_LAYOUTS[kind](continuousPresets[kind])
}

function customPreset<K extends CustomDistributionKind>(kind: K) {
  return __CUSTOM_DISTRIBUTION_LAYOUTS[kind](customPresets[kind])
}

const lawsWithMoments = [
  ...DISCRETE_DISTRIBUTION_KINDS.map(discretePreset),
  ...CONTINUOUS_DISTRIBUTION_KINDS.map(continuousPreset),
]
const laws: readonly (DiscreteDistribution | ContinuousDistribution)[] = [
  ...lawsWithMoments,
  ...CUSTOM_DISTRIBUTION_KINDS.map(customPreset),
]

function evaluations(
  law: DiscreteDistribution | ContinuousDistribution,
): readonly (readonly [string, (x: number) => number])[] {
  return [
    ...('density' in law
      ? ([
          ['density', law.density],
          ['logDensity', law.logDensity],
        ] as const)
      : ([
          ['probability', law.probability],
          ['logProbability', law.logProbability],
        ] as const)),
    ['cumulativeProbability', law.cumulativeProbability],
    ['survivalProbability', law.survivalProbability],
  ]
}

describe('CumulativeDistribution', () => {
  it.each(laws)('$kind rejects an evaluation point that is NaN or not a number and names the member', (law) => {
    for (const [member, evaluate] of evaluations(law)) {
      for (const x of [NaN, '1' as unknown as number]) {
        expect(() => evaluate(x)).toThrowError(
          expect.objectContaining({
            code: 'INVALID_ARGUMENT',
            message: `${law.kind}.${member}: x must be a number, received ${x}`,
          }),
        )
      }
    }
  })

  it.each(laws)('$kind rejects a quantile probability outside [0, 1]', (law) => {
    for (const p of [NaN, -0.1, 1.5, Infinity]) {
      expect(() => law.quantile(p as Probability)).toThrowError(
        expect.objectContaining({
          code: 'INVALID_PROBABILITY',
          message: `${law.kind}.quantile: p must be in [0, 1], received ${p}`,
        }),
      )
    }
  })

  it.each(laws)('$kind returns the support bounds at probabilities zero and one', (law) => {
    expect(law.quantile(0 as Probability)).toBe(law.support.lowerBound)
    expect(law.quantile(1 as Probability)).toBe(law.support.upperBound)
  })
})

describe('DistributionMoments', () => {
  it.each(lawsWithMoments)('$kind returns one at order zero and the mean at order one', (law) => {
    expect(law.rawMoment(0)).toBe(1)
    expect(law.rawMoment(1)).toBe(law.mean)
  })

  it.each(lawsWithMoments)('$kind rejects an order outside the integers from zero through the maximum', (law) => {
    for (const order of [-1, 1.5, DISTRIBUTION_MAX_MOMENT_ORDER + 1, NaN]) {
      expect(() => law.rawMoment(order)).toThrowError(
        expect.objectContaining({
          code: 'INVALID_MOMENT_ORDER',
          message: `${law.kind}.rawMoment: order must be an integer in [0, ${DISTRIBUTION_MAX_MOMENT_ORDER}], received ${order}`,
        }),
      )
    }
  })
})
