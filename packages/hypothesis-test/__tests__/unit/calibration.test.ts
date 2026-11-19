import { binomialCoefficient } from '@knotkit/combinatorics'
import { Probability, uniformDistribution } from '@knotkit/distribution'
import { splitmix32, uniformInt } from '@knotkit/prng'
import { binomialTest } from '../../src/binomial-test'
import { chiSquaredGoodnessOfFitTest } from '../../src/chi-squared-goodness-of-fit-test'
import { fisherExactTest } from '../../src/fisher-exact-test'
import { HYPOTHESIS_TEST_ALTERNATIVES } from '../../src/hypothesis-test-result'
import { kolmogorovSmirnovTest } from '../../src/kolmogorov-smirnov-test'
import { twoSampleKolmogorovSmirnovTest } from '../../src/two-sample-kolmogorov-smirnov-test'
import { ACCEPT_P_VALUE, REJECT_P_VALUE } from '../support/p-value-thresholds'

const SIGNIFICANCE_PERCENTAGES = [1, 5, 10] as const
const CALIBRATION_REPLICATES = 200
const UNIFORM = uniformDistribution({ lowerBound: 0, upperBound: 1 })

type WeightedPValue = { readonly pValue: Probability; readonly weight: bigint }

function rejectionRates(outcomes: readonly WeightedPValue[]) {
  const total = outcomes.reduce((sum, { weight }) => sum + weight, 0n)
  return SIGNIFICANCE_PERCENTAGES.map((significance) => {
    const rejectionWeight = outcomes.reduce(
      (sum, { pValue, weight }) => (pValue <= significance / 100 ? sum + weight : sum),
      0n,
    )
    return { significance, rejectionWeight, total }
  })
}

function uniformityPValues(pValues: readonly Probability[]) {
  return {
    nullPValue: kolmogorovSmirnovTest(pValues, UNIFORM).pValue,
    // A factor-of-two error in a two-sided p-value confines the outputs to [0, 0.5].
    biasedPValue: kolmogorovSmirnovTest(
      pValues.map((pValue) => pValue / 2),
      UNIFORM,
    ).pValue,
  }
}

describe('kolmogorovSmirnovTest', () => {
  it('returns uniformly distributed p-values under the continuous null', () => {
    const seed = 2026111901
    const random = splitmix32(seed)
    const pValues = Array.from({ length: CALIBRATION_REPLICATES }, () => {
      const sample = Array.from({ length: 32 }, () => UNIFORM.draw(random))
      return kolmogorovSmirnovTest(sample, UNIFORM).pValue
    })

    const { nullPValue, biasedPValue } = uniformityPValues(pValues)
    expect(nullPValue, `null calibration seed ${seed}`).toBeGreaterThan(ACCEPT_P_VALUE)
    expect(biasedPValue, `negative control seed ${seed}`).toBeLessThan(REJECT_P_VALUE)
  })
})

describe('chiSquaredGoodnessOfFitTest', () => {
  it('returns calibrated p-values for 2,048 uniform observations across eight categories', () => {
    const seed = 2026111902
    const random = splitmix32(seed)
    const categories = 8
    const observations = 2_048
    const probabilities = Array<Probability>(categories).fill(Probability.make(1 / categories))
    const pValues = Array.from({ length: CALIBRATION_REPLICATES }, () => {
      const counts = new Uint32Array(categories)
      for (let i = 0; i < observations; i += 1) {
        counts[uniformInt(random, categories)] += 1
      }
      return chiSquaredGoodnessOfFitTest(counts, probabilities).pValue
    })

    const { nullPValue, biasedPValue } = uniformityPValues(pValues)
    expect(nullPValue, `null calibration seed ${seed}`).toBeGreaterThan(ACCEPT_P_VALUE)
    expect(biasedPValue, `negative control seed ${seed}`).toBeLessThan(REJECT_P_VALUE)
  })
})

describe('binomialTest', () => {
  it.each([
    [6, 1, 4],
    [10, 1, 2],
    [16, 3, 4],
    [22, 3, 8],
  ])('controls exact size at n=%i and probability=%i/%i', (trials, numerator, denominator) => {
    const successProbability = Probability.make(numerator / denominator)
    for (const alternative of HYPOTHESIS_TEST_ALTERNATIVES) {
      const outcomes = Array.from({ length: trials + 1 }, (_, successes): WeightedPValue => ({
        pValue: binomialTest(successes, trials, { successProbability, alternative }).pValue,
        weight:
          binomialCoefficient(trials, successes) *
          BigInt(numerator) ** BigInt(successes) *
          BigInt(denominator - numerator) ** BigInt(trials - successes),
      }))
      for (const { significance, rejectionWeight, total } of rejectionRates(outcomes)) {
        expect(total).toBe(BigInt(denominator) ** BigInt(trials))
        expect(rejectionWeight * 100n, `${alternative} at ${significance}%`).toBeLessThanOrEqual(
          BigInt(significance) * total,
        )
      }
    }
  })
})

describe('fisherExactTest', () => {
  it.each([
    [10, 4, 5],
    [21, 8, 7],
    [32, 16, 16],
  ])('controls exact size with population=%i, successes=%i and sample=%i', (population, successes, sample) => {
    const lower = Math.max(0, sample - (population - successes))
    const upper = Math.min(sample, successes)
    for (const alternative of HYPOTHESIS_TEST_ALTERNATIVES) {
      const outcomes = Array.from({ length: upper - lower + 1 }, (_, offset): WeightedPValue => {
        const a = lower + offset
        const b = sample - a
        const c = successes - a
        const d = population - sample - c
        return {
          pValue: fisherExactTest(
            [
              [a, b],
              [c, d],
            ],
            { alternative },
          ).pValue,
          weight: binomialCoefficient(successes, a) * binomialCoefficient(population - successes, b),
        }
      })
      for (const { significance, rejectionWeight, total } of rejectionRates(outcomes)) {
        expect(total).toBe(binomialCoefficient(population, sample))
        expect(rejectionWeight * 100n, `${alternative} at ${significance}%`).toBeLessThanOrEqual(
          BigInt(significance) * total,
        )
      }
    }
  })
})

function rankAllocations(firstLength: number, secondLength: number): [number[], number[]][] {
  const pooledLength = firstLength + secondLength
  const allocations: [number[], number[]][] = []
  for (let mask = 0; mask < 2 ** pooledLength; mask += 1) {
    const first: number[] = []
    const second: number[] = []
    for (let rank = 0; rank < pooledLength; rank += 1) {
      const sample = (mask & (1 << rank)) === 0 ? first : second
      sample.push(rank)
    }
    if (first.length === firstLength) {
      allocations.push([first, second])
    }
  }
  return allocations
}

describe('twoSampleKolmogorovSmirnovTest', () => {
  it.each([
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 7],
  ])('controls exact size over every rank allocation at sample lengths %i and %i', (firstLength, secondLength) => {
    const allocations = rankAllocations(firstLength, secondLength)
    for (const alternative of HYPOTHESIS_TEST_ALTERNATIVES) {
      const outcomes = allocations.map(([first, second]): WeightedPValue => ({
        pValue: twoSampleKolmogorovSmirnovTest(first, second, { alternative }).pValue,
        weight: 1n,
      }))
      for (const { significance, rejectionWeight, total } of rejectionRates(outcomes)) {
        expect(total).toBe(binomialCoefficient(firstLength + secondLength, firstLength))
        expect(rejectionWeight * 100n, `${alternative} at ${significance}%`).toBeLessThanOrEqual(
          BigInt(significance) * total,
        )
      }
    }
  })
})
