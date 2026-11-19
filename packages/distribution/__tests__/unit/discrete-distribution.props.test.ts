import { splitmix32 } from '@knotkit/prng'
import { scriptedRandomSource } from '@knotkit/testing'
import fc from 'fast-check'
import { BINOMIAL_MAX_TRIALS, binomialDistribution } from '../../src/binomial-distribution'
import { GEOMETRIC_MIN_SUCCESS_PROBABILITY, geometricDistribution } from '../../src/geometric-distribution'
import { HYPERGEOMETRIC_MAX_POPULATION_SIZE, hypergeometricDistribution } from '../../src/hypergeometric-distribution'
import { DISTRIBUTION_MAX_MOMENT_ORDER } from '../../src/internal/validation'
import { POISSON_MAX_MEAN, poissonDistribution } from '../../src/poisson-distribution'
import { Probability } from '../../src/probability'

const laws = [
  fc.integer({ min: 0, max: 200 }).map((mean) => poissonDistribution({ mean: mean / 10 })),
  fc
    .tuple(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 100 }))
    .map(([trials, probability]) =>
      binomialDistribution({ trials, successProbability: Probability.make(probability / 100) }),
    ),
  fc
    .integer({ min: 1, max: 100 })
    .map((probability) => geometricDistribution({ successProbability: Probability.make(probability / 100) })),
  fc
    .tuple(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }))
    .map(([populationSize, successes, draws]) =>
      hypergeometricDistribution({
        populationSize,
        successCount: Math.min(successes, populationSize),
        sampleSize: Math.min(draws, populationSize),
      }),
    ),
] as const

const inversionLaws = [
  () => poissonDistribution({ mean: 9 }),
  () => binomialDistribution({ trials: 100, successProbability: Probability.make(0.09) }),
  () => binomialDistribution({ trials: 100, successProbability: Probability.make(0.91) }),
  () => geometricDistribution({ successProbability: Probability.make(0.25) }),
  () => hypergeometricDistribution({ populationSize: 100, successCount: 40, sampleSize: 9 }),
  () => hypergeometricDistribution({ populationSize: 100, successCount: 40, sampleSize: 91 }),
] as const

const rejectionLaws = [
  () => poissonDistribution({ mean: 10 }),
  () => poissonDistribution({ mean: POISSON_MAX_MEAN }),
  () => binomialDistribution({ trials: 100, successProbability: Probability.make(0.1) }),
  () => binomialDistribution({ trials: 100, successProbability: Probability.make(0.89) }),
  () => hypergeometricDistribution({ populationSize: 100, successCount: 65, sampleSize: 10 }),
  () => hypergeometricDistribution({ populationSize: 100, successCount: 65, sampleSize: 90 }),
] as const

const pointMassLaws = [
  [() => poissonDistribution({ mean: 0 }), 0],
  [() => binomialDistribution({ trials: 0, successProbability: Probability.make(0.8) }), 0],
  [() => binomialDistribution({ trials: 30, successProbability: Probability.make(0) }), 0],
  [() => binomialDistribution({ trials: 30, successProbability: Probability.make(1) }), 30],
  [() => geometricDistribution({ successProbability: Probability.make(1) }), 0],
  [() => hypergeometricDistribution({ populationSize: 30, successCount: 2, sampleSize: 0 }), 0],
  [() => hypergeometricDistribution({ populationSize: 30, successCount: 2, sampleSize: 30 }), 2],
] as const

it('reports exact finite support, frozen parameters, and zero variance for point masses', () => {
  for (const [create, value] of pointMassLaws) {
    const law = create()
    const random = scriptedRandomSource([])
    expect(law.support).toEqual({ lowerBound: value, upperBound: value })
    expect(Object.isFrozen(law.parameters)).toBe(true)
    expect(law.mean).toBe(value)
    expect(law.variance).toBe(0)
    expect(law.rawMoment(DISTRIBUTION_MAX_MOMENT_ORDER)).toBe(value ** DISTRIBUTION_MAX_MOMENT_ORDER)
    expect(law.probability(value)).toBe(1)
    expect(law.cumulativeProbability(value - 1)).toBe(0)
    expect(law.cumulativeProbability(value)).toBe(1)
    expect(law.survivalProbability(value - 1)).toBe(1)
    expect(law.survivalProbability(value)).toBe(0)
    expect(law.quantile(Probability.make(0.75))).toBe(value)
    expect(law.draw(random.source)).toBe(value)
    expect(random.drawsConsumed()).toBe(2)
  }
})

it('validates parameter domains before drawing', () => {
  const invalidFactories = [
    ['mean', () => poissonDistribution({ mean: POISSON_MAX_MEAN + 1 })],
    ['trials', () => binomialDistribution({ trials: -1, successProbability: Probability.make(0.5) })],
    [
      'trials',
      () => binomialDistribution({ trials: BINOMIAL_MAX_TRIALS + 1, successProbability: Probability.make(0.5) }),
    ],
    ['successProbability', () => binomialDistribution({ trials: 10, successProbability: 1.5 as Probability })],
    ['successProbability', () => geometricDistribution({ successProbability: Probability.make(0) })],
    [
      'successProbability',
      () => geometricDistribution({ successProbability: Probability.make(GEOMETRIC_MIN_SUCCESS_PROBABILITY / 2) }),
    ],
    [
      'populationSize',
      () =>
        hypergeometricDistribution({
          populationSize: HYPERGEOMETRIC_MAX_POPULATION_SIZE + 1,
          successCount: 2,
          sampleSize: 0,
        }),
    ],
    ['sampleSize', () => hypergeometricDistribution({ populationSize: 30, successCount: 2, sampleSize: 31 })],
  ] as const
  for (const [field, create] of invalidFactories) {
    expect(create).toThrowError(
      expect.objectContaining({
        code: 'INVALID_PARAMETER',
        message: expect.stringContaining(field),
      }),
    )
  }
})

it('evaluates at non-integers and support limits and rejects NaN for every evaluation', () => {
  for (const create of inversionLaws) {
    const law = create()
    const { lowerBound, upperBound } = law.support
    expect(law.probability(lowerBound - 1)).toBe(0)
    expect(law.probability(lowerBound + 0.5)).toBe(0)
    expect(law.probability(Infinity)).toBe(0)
    expect(law.logProbability(lowerBound + 0.5)).toBe(-Infinity)
    expect(law.cumulativeProbability(-Infinity)).toBe(0)
    expect(law.survivalProbability(-Infinity)).toBe(1)
    expect(law.cumulativeProbability(upperBound)).toBe(1)
    expect(law.survivalProbability(upperBound)).toBe(0)
    expect(law.cumulativeProbability(lowerBound + 0.5)).toBe(law.cumulativeProbability(lowerBound))
    expect(law.survivalProbability(lowerBound + 0.5)).toBe(law.survivalProbability(lowerBound))
    expect(law.quantile(Probability.make(0))).toBe(lowerBound)
    expect(law.quantile(Probability.make(1))).toBe(upperBound)
    for (const evaluate of [law.probability, law.logProbability, law.cumulativeProbability, law.survivalProbability]) {
      expect(() => evaluate(NaN)).toThrowError(expect.objectContaining({ code: 'INVALID_ARGUMENT' }))
    }
    expect(() => law.quantile(NaN as Probability)).toThrowError(expect.objectContaining({ code: 'INVALID_ARGUMENT' }))
    expect(() => law.rawMoment(-1)).toThrowError(expect.objectContaining({ code: 'INVALID_MOMENT_ORDER' }))
    expect(() => law.rawMoment(DISTRIBUTION_MAX_MOMENT_ORDER + 1)).toThrowError(
      expect.objectContaining({ code: 'INVALID_MOMENT_ORDER' }),
    )
  }
})

it('returns the first public cutoff and preserves normalization and the first two moments', () => {
  fc.assert(
    fc.property(fc.oneof(...laws), (law) => {
      const { lowerBound, upperBound } = law.support
      const end = Math.min(upperBound, lowerBound + 60)
      let previous = 0
      let summedMass = 0
      let decreasingCutoffs = 0
      let missedCutoffs = 0
      for (let k = lowerBound; k <= end; k += 1) {
        const cutoff = law.cumulativeProbability(k)
        summedMass += law.probability(k)
        decreasingCutoffs += Number(cutoff < previous)
        if (previous < cutoff && cutoff < 1) {
          missedCutoffs += Number(law.quantile(cutoff) !== k)
        }
        previous = cutoff
      }
      expect(decreasingCutoffs).toBe(0)
      expect(missedCutoffs).toBe(0)
      expect(Math.abs(summedMass - previous)).toBeLessThanOrEqual(1e-12)
      expect(law.rawMoment(0)).toBe(1)
      expect(law.rawMoment(1)).toBe(law.mean)
      expect(Math.abs(law.rawMoment(2) - law.mean ** 2 - law.variance)).toBeLessThanOrEqual(
        1e-12 * Math.max(1, law.mean ** 2),
      )
    }),
    { seed: 5123, numRuns: 160 },
  )
})

it('reports overflowing positive moments as Infinity', () => {
  const law = geometricDistribution({ successProbability: Probability.make(GEOMETRIC_MIN_SUCCESS_PROBABILITY) })
  expect(law.rawMoment(DISTRIBUTION_MAX_MOMENT_ORDER)).toBe(Infinity)
})

it('consumes two 32-bit draws for each nondegenerate inversion variate', () => {
  for (const create of inversionLaws) {
    const law = create()
    const random = scriptedRandomSource([0xffff_ffff, 0xffff_ffff])
    const value = law.draw(random.source)
    expect(Number.isSafeInteger(value)).toBe(true)
    expect(value).toBeGreaterThanOrEqual(law.support.lowerBound)
    expect(value).toBeLessThanOrEqual(law.support.upperBound)
    expect(random.drawsConsumed()).toBe(2)
  }
})

it('replays each inversion and rejection path from the same seed', () => {
  for (const create of [...inversionLaws, ...rejectionLaws]) {
    const law = create()
    const first = splitmix32(28762)
    const second = splitmix32(28762)
    const values = Array.from({ length: 256 }, () => law.draw(first))
    expect(Array.from({ length: 256 }, () => law.draw(second))).toEqual(values)
    expect(values.every(Number.isSafeInteger)).toBe(true)
    expect(Math.min(...values)).toBeGreaterThanOrEqual(law.support.lowerBound)
    expect(Math.max(...values)).toBeLessThanOrEqual(law.support.upperBound)
  }
})
