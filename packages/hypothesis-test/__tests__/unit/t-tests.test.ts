import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { captureError } from 'knotkit/testing'
import {
  type HypothesisTestAlternative,
  HypothesisTestInvalidInputError,
  oneSampleTTest,
  oneWayAnova,
  pairedTTest,
  twoSampleTTest,
  welchTTest,
} from '../../src'
import fixtures from '../fixtures/reference-values.json'

const RELATIVE_TOLERANCE = 1e-9

/** Excess of the absolute error over the allowed error; at most zero when the value matches the reference. */
function excess(actual: number, reference: string, floor = 0): number {
  const expected = Number(reference)

  return Math.abs(actual - expected) - Math.max(RELATIVE_TOLERANCE * Math.abs(expected), floor)
}

function expectCloseTo(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-7 * Math.max(1, Math.abs(expected)))
}

const alternativeOf = (row: { readonly alternative: string }) => row.alternative as HypothesisTestAlternative

describe('t-tests against SciPy', () => {
  it.each(fixtures.tTest.oneSample)('oneSampleTTest matches ttest_1samp ($alternative, mean $expectedMean)', (row) => {
    const result = oneSampleTTest(row.sample, row.expectedMean, { alternative: alternativeOf(row) })

    expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
    expect(excess(result.degreesOfFreedom, row.degreesOfFreedom)).toBeLessThanOrEqual(0)
    expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
    expect(result).toMatchObject({ method: 'exact', alternative: row.alternative })
  })

  it.each(fixtures.tTest.twoSample)('twoSampleTTest matches ttest_ind ($alternative)', (row) => {
    const result = twoSampleTTest(row.first, row.second, { alternative: alternativeOf(row) })

    expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
    expect(excess(result.degreesOfFreedom, row.degreesOfFreedom)).toBeLessThanOrEqual(0)
    expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
  })

  it.each(fixtures.tTest.welch)('welchTTest matches ttest_ind with unequal variances ($alternative)', (row) => {
    const result = welchTTest(row.first, row.second, { alternative: alternativeOf(row) })

    expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
    expect(excess(result.degreesOfFreedom, row.degreesOfFreedom)).toBeLessThanOrEqual(0)
    expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
  })

  it.each(fixtures.tTest.paired)('pairedTTest matches ttest_rel ($alternative)', (row) => {
    const result = pairedTTest(row.first, row.second, { alternative: alternativeOf(row) })

    expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
    expect(excess(result.degreesOfFreedom, row.degreesOfFreedom)).toBeLessThanOrEqual(0)
    expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
  })

  it.each(fixtures.anova)('oneWayAnova matches f_oneway for $groups.length groups', (row) => {
    const result = oneWayAnova(row.groups)

    expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
    expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
    expect(result).toMatchObject({
      numeratorDegreesOfFreedom: row.numeratorDegreesOfFreedom,
      denominatorDegreesOfFreedom: row.denominatorDegreesOfFreedom,
      method: 'exact',
    })
  })
})

describe('t-test behavior', () => {
  it('defaults to the two-sided alternative and does not mutate input', () => {
    const sample = new Float64Array([1, 2, 4, 8])
    const result = oneSampleTTest(sample, 2)

    expect(result.alternative).toBe('two-sided')
    expect(Array.from(sample)).toEqual([1, 2, 4, 8])
  })

  it('splits the two-sided p-value across the one-sided alternatives', () => {
    const first = [1, 2, 3, 4, 9]
    const second = [2, 5, 4, 7, 8, 9]
    const two = twoSampleTTest(first, second).pValue
    const less = twoSampleTTest(first, second, { alternative: 'less' }).pValue
    const greater = twoSampleTTest(first, second, { alternative: 'greater' }).pValue

    expect(less + greater).toBeCloseTo(1, 12)
    expect(two).toBeCloseTo(2 * Math.min(less, greater), 12)
  })

  it('accepts a constant sample beside a varying one in Welch, but not two constants', () => {
    expect(welchTTest([1, 1, 1], [1, 2, 4]).degreesOfFreedom).toBeCloseTo(2, 12)
    expect(captureError(() => welchTTest([1, 1], [2, 2]))).toMatchObject({ code: 'ZERO_VARIANCE' })
  })

  it('accepts a single-value group beside a larger group in the pooled test', () => {
    expect(twoSampleTTest([5], [1, 2, 3]).degreesOfFreedom).toBe(2)
  })

  it('accepts single-value groups in ANOVA when the total exceeds the group count', () => {
    expect(oneWayAnova([[1], [2], [3, 5]])).toMatchObject({ denominatorDegreesOfFreedom: 1 })
  })

  it('reports p-value one when ANOVA group means agree', () => {
    expect(
      oneWayAnova([
        [1, 3],
        [2, 2],
        [0, 4],
      ]),
    ).toMatchObject({ statistic: 0, pValue: 1 })
  })

  it('reads array-like inputs', () => {
    const result = oneWayAnova([new Float64Array([1, 2, 3]), Int8Array.from([4, 5, 7])])

    expect(result.numeratorDegreesOfFreedom).toBe(1)
  })
})

describe('t-test validation', () => {
  it.each([
    ['oneSampleTTest empty', () => oneSampleTTest([], 0), 'EMPTY_SAMPLE'],
    ['oneSampleTTest one value', () => oneSampleTTest([1], 0), 'TOO_SMALL_SAMPLE'],
    ['oneSampleTTest NaN', () => oneSampleTTest([1, NaN], 0), 'NON_FINITE_SAMPLE'],
    ['oneSampleTTest infinite mean', () => oneSampleTTest([1, 2], Infinity), 'NON_FINITE_SAMPLE'],
    ['oneSampleTTest constant', () => oneSampleTTest([2, 2, 2], 0), 'ZERO_VARIANCE'],
    ['oneSampleTTest option', () => oneSampleTTest([1, 2], 0, { alternative: 'bogus' as 'less' }), 'INVALID_OPTION'],
    ['twoSampleTTest empty', () => twoSampleTTest([1, 2], []), 'EMPTY_SAMPLE'],
    ['twoSampleTTest two values', () => twoSampleTTest([1], [2]), 'TOO_SMALL_SAMPLE'],
    ['twoSampleTTest infinite', () => twoSampleTTest([1, 2], [Infinity]), 'NON_FINITE_SAMPLE'],
    ['twoSampleTTest constant', () => twoSampleTTest([1, 1], [1, 1]), 'ZERO_VARIANCE'],
    ['welchTTest one value', () => welchTTest([1, 2], [3]), 'TOO_SMALL_SAMPLE'],
    ['welchTTest empty', () => welchTTest([], [1, 2]), 'EMPTY_SAMPLE'],
    ['pairedTTest mismatch', () => pairedTTest([1, 2], [1, 2, 3]), 'LENGTH_MISMATCH'],
    ['pairedTTest one pair', () => pairedTTest([1], [2]), 'TOO_SMALL_SAMPLE'],
    ['pairedTTest constant differences', () => pairedTTest([2, 3, 4], [1, 2, 3]), 'ZERO_VARIANCE'],
    ['pairedTTest overflow', () => pairedTTest([Number.MAX_VALUE, 0], [-Number.MAX_VALUE, 1]), 'NON_FINITE_SAMPLE'],
    ['oneWayAnova one group', () => oneWayAnova([[1, 2, 3]]), 'TOO_FEW_GROUPS'],
    ['oneWayAnova no groups', () => oneWayAnova([]), 'TOO_FEW_GROUPS'],
    ['oneWayAnova empty group', () => oneWayAnova([[1, 2], []]), 'EMPTY_SAMPLE'],
    ['oneWayAnova all singletons', () => oneWayAnova([[1], [2]]), 'TOO_SMALL_SAMPLE'],
    ['oneWayAnova non-finite', () => oneWayAnova([[1, 2], [NaN]]), 'NON_FINITE_SAMPLE'],
    [
      'oneWayAnova constant groups',
      () =>
        oneWayAnova([
          [1, 1],
          [2, 2],
        ]),
      'ZERO_VARIANCE',
    ],
  ] as const)('%s throws %s', (_name, run, code) => {
    const error = captureError(run)

    expect(error).toBeInstanceOf(HypothesisTestInvalidInputError)
    expect(error).toMatchObject({ code })
  })
})

// Multiples of 1/8 keep variances well away from underflow and make shifts exact.
const finite = fc.integer({ min: -8000, max: 8000 }).map((value) => value / 8)
const varying = (minLength: number) =>
  fc.array(finite, { minLength, maxLength: 25 }).filter((values) => new Set(values).size > 1)

describe('t-test properties', () => {
  it('twoSampleTTest and welchTTest negate the statistic and swap one-sided tails when the groups swap', () => {
    fc.assert(
      fc.property(varying(2), varying(2), (a, b) => {
        for (const test of [twoSampleTTest, welchTTest]) {
          const forward = test(a, b, { alternative: 'less' })
          const backward = test(b, a, { alternative: 'greater' })

          expectCloseTo(forward.statistic, -backward.statistic)
          expectCloseTo(forward.pValue, backward.pValue)
          expectCloseTo(test(a, b).pValue, test(b, a).pValue)
        }
      }),
    )
  })

  it('is invariant under a common shift and scale', () => {
    fc.assert(
      fc.property(
        varying(2),
        varying(2),
        fc.integer({ min: -100, max: 100 }),
        fc.integer({ min: 1, max: 8 }),
        (a, b, shift, scale) => {
          const move = (values: readonly number[]) => values.map((value) => (value + shift) * scale)

          for (const test of [twoSampleTTest, welchTTest]) {
            const original = test(a, b)
            const moved = test(move(a), move(b))

            expectCloseTo(original.statistic, moved.statistic)
            expectCloseTo(original.pValue, moved.pValue)
          }
        },
      ),
    )
  })

  it('makes oneWayAnova of two groups equal to the pooled t-test with F = t²', () => {
    fc.assert(
      fc.property(varying(2), varying(2), (a, b) => {
        const t = twoSampleTTest(a, b)
        const f = oneWayAnova([a, b])

        expectCloseTo(f.statistic, t.statistic ** 2)
        expectCloseTo(f.pValue, t.pValue)
        expect(f.denominatorDegreesOfFreedom).toBe(t.degreesOfFreedom)
      }),
    )
  })

  it('makes pairedTTest equal to oneSampleTTest of the differences against zero', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(finite, finite), { minLength: 2, maxLength: 25 }), (pairs) => {
        const a = pairs.map(([x]) => x)
        const b = pairs.map(([, y]) => y)
        const differences = pairs.map(([x, y]) => x - y)

        fc.pre(new Set(differences).size > 1)

        for (const alternative of ['two-sided', 'less', 'greater'] as const) {
          expect(pairedTTest(a, b, { alternative })).toEqual(oneSampleTTest(differences, 0, { alternative }))
        }
      }),
    )
  })

  it('keeps oneWayAnova invariant to group order', () => {
    fc.assert(
      fc.property(fc.array(varying(2), { minLength: 2, maxLength: 5 }), (groups) => {
        const forward = oneWayAnova(groups)
        const reversed = oneWayAnova(groups.toReversed())

        expectCloseTo(forward.statistic, reversed.statistic)
        expectCloseTo(forward.pValue, reversed.pValue)
      }),
    )
  })
})
