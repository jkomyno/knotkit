import { splitmix32 } from 'knotkit/prng'
import { layoutRows, scriptedRandomSource } from 'knotkit/testing'
import {
  CONTINUOUS_DISTRIBUTION_KINDS,
  CONTINUOUS_DISTRIBUTION_LAYOUTS,
  CUSTOM_DISTRIBUTION_KINDS,
  CUSTOM_DISTRIBUTION_LAYOUTS,
  type ContinuousDistribution,
  type ContinuousDistributionKind,
  type ContinuousDistributionParametersByKind,
  type CustomDistributionKind,
  DISCRETE_DISTRIBUTION_KINDS,
  DISCRETE_DISTRIBUTION_LAYOUTS,
  type DiscreteDistribution,
  type DiscreteDistributionKind,
  type DiscreteDistributionParametersByKind,
  type DistributionMoments,
  type NormalDistribution,
  type PoissonDistribution,
  Probability,
} from '../../src'
import { invalidInput } from '../support/errors'
import { continuousPresets, customPresets, discretePresets } from './helpers/presets'

const namedSeeds = 20261119
const probes = [-10, -0.25, 0, 1, 10]
const probabilities = [0, 0.1, 0.5, 0.9, 1].map(Probability.make)
const inversionKinds = ['normal', 'log-normal', 'exponential', 'uniform'] as const

function observe(law: (DiscreteDistribution | ContinuousDistribution) & DistributionMoments) {
  return {
    support: law.support,
    mean: law.mean,
    variance: law.variance,
    moments: [0, 1, 2, 3, 4].map(law.rawMoment),
    cumulative: probes.map(law.cumulativeProbability),
    survival: probes.map(law.survivalProbability),
    values: probes.map('probability' in law ? law.probability : law.density),
    logarithms: probes.map('logProbability' in law ? law.logProbability : law.logDensity),
    quantiles: probabilities.map(law.quantile),
  }
}

function drawSequence(law: DiscreteDistribution | ContinuousDistribution): number[] {
  const random = splitmix32(namedSeeds)
  return Array.from({ length: 16 }, () => law.draw(random))
}

function discretePreset<K extends DiscreteDistributionKind>(kind: K) {
  return DISCRETE_DISTRIBUTION_LAYOUTS[kind](discretePresets[kind])
}

function continuousPreset<K extends ContinuousDistributionKind>(kind: K) {
  return CONTINUOUS_DISTRIBUTION_LAYOUTS[kind](continuousPresets[kind])
}

function customPreset<K extends CustomDistributionKind>(kind: K) {
  return CUSTOM_DISTRIBUTION_LAYOUTS[kind](customPresets[kind])
}

function rebuildDiscrete<K extends DiscreteDistributionKind>(
  law: DiscreteDistribution<K, DiscreteDistributionParametersByKind[K]>,
) {
  return DISCRETE_DISTRIBUTION_LAYOUTS[law.kind](law.parameters)
}

function rebuildContinuous<K extends ContinuousDistributionKind>(
  law: ContinuousDistribution<K, ContinuousDistributionParametersByKind[K]>,
) {
  return CONTINUOUS_DISTRIBUTION_LAYOUTS[law.kind](law.parameters)
}

describe('distribution layouts', () => {
  it.each([
    [DISCRETE_DISTRIBUTION_KINDS, DISCRETE_DISTRIBUTION_LAYOUTS],
    [CONTINUOUS_DISTRIBUTION_KINDS, CONTINUOUS_DISTRIBUTION_LAYOUTS],
    [CUSTOM_DISTRIBUTION_KINDS, CUSTOM_DISTRIBUTION_LAYOUTS],
  ] as const)('freezes the kinds and the matching table in the same order', (kinds, layouts) => {
    expect(Object.isFrozen(kinds)).toBe(true)
    expect(Object.isFrozen(layouts)).toBe(true)
    expect(Object.keys(layouts)).toEqual(kinds)
  })

  it('classifies each kind once and retains specific factory signatures', () => {
    const kinds = [...DISCRETE_DISTRIBUTION_KINDS, ...CONTINUOUS_DISTRIBUTION_KINDS, ...CUSTOM_DISTRIBUTION_KINDS]
    expect(new Set(kinds).size).toBe(kinds.length)
    expectTypeOf(DISCRETE_DISTRIBUTION_LAYOUTS.poisson).returns.toEqualTypeOf<PoissonDistribution>()
    expectTypeOf(CONTINUOUS_DISTRIBUTION_LAYOUTS.normal).returns.toEqualTypeOf<NormalDistribution>()
  })

  it.each(layoutRows(DISCRETE_DISTRIBUTION_KINDS, DISCRETE_DISTRIBUTION_LAYOUTS))(
    '%s round-trips parameters and replays draws',
    (kind) => {
      const original = discretePreset(kind)
      const rebuilt = rebuildDiscrete(original)
      expect(original.kind).toBe(kind)
      expect(rebuilt.parameters).toEqual(original.parameters)
      expect(observe(rebuilt)).toEqual(observe(original))
      expect(drawSequence(rebuilt)).toEqual(drawSequence(original))
    },
  )

  it.each(layoutRows(CONTINUOUS_DISTRIBUTION_KINDS, CONTINUOUS_DISTRIBUTION_LAYOUTS))(
    '%s round-trips parameters and replays draws',
    (kind) => {
      const original = continuousPreset(kind)
      const rebuilt = rebuildContinuous(original)
      expect(original.kind).toBe(kind)
      expect(rebuilt.parameters).toEqual(original.parameters)
      expect(observe(rebuilt)).toEqual(observe(original))
      expect(drawSequence(rebuilt)).toEqual(drawSequence(original))
    },
  )

  it.each(layoutRows(CONTINUOUS_DISTRIBUTION_KINDS, CONTINUOUS_DISTRIBUTION_LAYOUTS))(
    '%s uses the support limits at both infinities',
    (kind) => {
      const law = continuousPreset(kind)
      for (const [x, cumulative] of [
        [-Infinity, 0],
        [Infinity, 1],
      ] as const) {
        expect(law.density(x)).toBe(0)
        expect(law.logDensity(x)).toBe(-Infinity)
        expect(law.cumulativeProbability(x)).toBe(cumulative)
        expect(law.survivalProbability(x)).toBe(1 - cumulative)
      }
    },
  )

  it.each(layoutRows(CONTINUOUS_DISTRIBUTION_KINDS, CONTINUOUS_DISTRIBUTION_LAYOUTS))(
    '%s returns the support ends at probabilities zero and one',
    (kind) => {
      const law = continuousPreset(kind)
      expect(law.quantile(Probability.make(0))).toBe(law.support.lowerBound)
      expect(law.quantile(Probability.make(1))).toBe(law.support.upperBound)
    },
  )

  it.each(layoutRows(CONTINUOUS_DISTRIBUTION_KINDS, CONTINUOUS_DISTRIBUTION_LAYOUTS))(
    '%s rejects NaN evaluations',
    (kind) => {
      const law = continuousPreset(kind)
      expect(() => law.density(NaN)).toThrowError(invalidInput('INVALID_ARGUMENT'))
      expect(() => law.logDensity(NaN)).toThrowError(invalidInput('INVALID_ARGUMENT'))
      expect(() => law.cumulativeProbability(NaN)).toThrowError(invalidInput('INVALID_ARGUMENT'))
      expect(() => law.survivalProbability(NaN)).toThrowError(invalidInput('INVALID_ARGUMENT'))
      expect(() => law.quantile(NaN as Probability)).toThrowError(invalidInput('INVALID_ARGUMENT'))
    },
  )

  it.each(inversionKinds)('%s draws inside the support from two words', (kind) => {
    const random = scriptedRandomSource([0x8000_0000, 0x8000_0000])
    const law = continuousPreset(kind)
    const value = law.draw(random.source)
    expect(value).toBeGreaterThanOrEqual(law.support.lowerBound)
    expect(value).toBeLessThan(law.support.upperBound)
    expect(random.drawsConsumed()).toBe(2)
  })

  it.each(layoutRows(CUSTOM_DISTRIBUTION_KINDS, CUSTOM_DISTRIBUTION_LAYOUTS))(
    '%s captures the expected kind and replays deterministic callbacks',
    (kind) => {
      expect(customPreset(kind).kind).toBe(kind)
      expect(drawSequence(customPreset(kind))).toEqual(drawSequence(customPreset(kind)))
    },
  )
})
