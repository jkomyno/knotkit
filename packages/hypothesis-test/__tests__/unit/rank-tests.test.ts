import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { captureError } from 'knotkit/testing'
import {
  type HypothesisTestAlternative,
  type HypothesisTestMethod,
  kruskalWallisTest,
  mannWhitneyUTest,
  wilcoxonSignedRankTest,
} from '../../src'
import fixtures from '../fixtures/reference-values.json'

const RELATIVE_TOLERANCE = 1e-9

/** Excess of the absolute error over the allowed error; at most zero when the value matches the reference. */
function excess(actual: number, reference: string, floor = 0): number {
  const expected = Number(reference)

  return Math.abs(actual - expected) - Math.max(RELATIVE_TOLERANCE * Math.abs(expected), floor)
}

interface RankRow {
  readonly alternative: string
  readonly method: string
  readonly continuityCorrection: boolean
}

const optionsOf = (row: RankRow) => ({
  alternative: row.alternative as HypothesisTestAlternative,
  method: row.method as HypothesisTestMethod,
  continuityCorrection: row.continuityCorrection,
})

describe('rank tests against SciPy', () => {
  it.each(fixtures.mannWhitney)(
    'mannWhitneyUTest matches mannwhitneyu ($alternative, $method, continuity $continuityCorrection)',
    (row) => {
      const result = mannWhitneyUTest(row.first, row.second, optionsOf(row))

      expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
      expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
      expect(result).toMatchObject({ method: row.method, alternative: row.alternative })
    },
  )

  it.each(fixtures.wilcoxon)(
    'wilcoxonSignedRankTest matches wilcoxon ($alternative, $method, correction $continuityCorrection)',
    (row) => {
      const result = wilcoxonSignedRankTest(row.differences, optionsOf(row))

      expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
      expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
      expect(result).toMatchObject({ method: row.method, alternative: row.alternative, nonzeroCount: row.nonzeroCount })
    },
  )

  it.each(fixtures.kruskal)('kruskalWallisTest matches kruskal for $groups.length groups', (row) => {
    const result = kruskalWallisTest(row.groups)

    expect(excess(result.statistic, row.statistic, 1e-12)).toBeLessThanOrEqual(0)
    expect(excess(result.pValue, row.pValue, 1e-300)).toBeLessThanOrEqual(0)
    expect(result).toMatchObject({ degreesOfFreedom: row.degreesOfFreedom, method: 'asymptotic' })
  })
})

describe('rank test behavior', () => {
  it('picks the method as SciPy does', () => {
    expect(mannWhitneyUTest([1, 2, 3], [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]).method).toBe('exact')
    expect(mannWhitneyUTest([1, 2, 3, 3], [3, 5, 6]).method).toBe('asymptotic')
    expect(mannWhitneyUTest([1, 2, 3, 4, 5, 6, 7, 8, 9], [10, 11, 12, 13, 14, 15, 16, 17, 18]).method).toBe(
      'asymptotic',
    )
    expect(wilcoxonSignedRankTest([1, -2, 3, 4.5, 5]).method).toBe('exact')
    expect(wilcoxonSignedRankTest([1, -2, 3, 0, 5]).method).toBe('asymptotic')
    expect(wilcoxonSignedRankTest([1, -1, 3, 4, 5]).method).toBe('asymptotic')
    expect(wilcoxonSignedRankTest(Array.from({ length: 51 }, (_, i) => (i + 1) * (i % 2 === 0 ? 1 : -1))).method).toBe(
      'asymptotic',
    )
  })

  it('reproduces the SciPy documentation example', () => {
    const males = [19, 22, 16, 29, 24]
    const females = [20, 11, 17, 12]
    const result = mannWhitneyUTest(males, females, { method: 'exact' })

    expect(result.statistic).toBe(17)
    expect(result.pValue).toBeCloseTo(0.1111111111111111, 12)
    expect(mannWhitneyUTest(females, males, { alternative: 'less', method: 'exact' }).pValue).toBeCloseTo(
      0.05555555555555555,
      12,
    )
  })

  it('keeps exact Mann-Whitney p-values exact for a large second sample', () => {
    const first = [1000.5, 2000.5, 3000.5]
    const second = Array.from({ length: 3000 }, (_, i) => i)
    const result = mannWhitneyUTest(first, second, { alternative: 'greater' })

    expect(result.method).toBe('exact')
    expect(result.pValue).toBeGreaterThan(0)
    expect(result.pValue).toBeLessThan(1)
  })

  it('does not mutate its input and defaults to two-sided', () => {
    const first = new Float64Array([3, 1, 2])
    const result = mannWhitneyUTest(first, [5, 4])

    expect(Array.from(first)).toEqual([3, 1, 2])
    expect(result.alternative).toBe('two-sided')
  })

  it('reports p-value one for identical rank-sum symmetry', () => {
    expect(wilcoxonSignedRankTest([1, -2, -3, 4], { method: 'exact' }).pValue).toBe<unknown>(1)
    expect(
      kruskalWallisTest([
        [1, 4],
        [2, 3],
      ]).pValue,
    ).toBe<unknown>(1)
  })

  it('rejects an exact Wilcoxon beyond the supported size', () => {
    expect(
      captureError(() =>
        wilcoxonSignedRankTest(
          Array.from({ length: 501 }, (_, i) => i + 1),
          { method: 'exact' },
        ),
      ),
    ).toMatchObject({ code: 'INVALID_OPTION' })
  })
})

describe('rank test validation', () => {
  it.each([
    ['mannWhitneyUTest empty', () => mannWhitneyUTest([], [1]), 'EMPTY_SAMPLE'],
    ['mannWhitneyUTest non-finite', () => mannWhitneyUTest([1, NaN], [1]), 'NON_FINITE_SAMPLE'],
    ['mannWhitneyUTest all equal', () => mannWhitneyUTest([2, 2], [2, 2]), 'ZERO_VARIANCE'],
    [
      'mannWhitneyUTest alternative',
      () => mannWhitneyUTest([1], [2], { alternative: 'x' as 'less' }),
      'INVALID_OPTION',
    ],
    ['mannWhitneyUTest method', () => mannWhitneyUTest([1], [2], { method: 'x' as 'exact' }), 'INVALID_OPTION'],
    [
      'mannWhitneyUTest continuity',
      () => mannWhitneyUTest([1], [2], { continuityCorrection: 1 as unknown as boolean }),
      'INVALID_OPTION',
    ],
    [
      'mannWhitneyUTest exact too large',
      () =>
        mannWhitneyUTest(
          new Float64Array(400).map((_, i) => i),
          new Float64Array(400).map((_, i) => i + 0.5),
          { method: 'exact' },
        ),
      'INVALID_OPTION',
    ],
    ['wilcoxonSignedRankTest empty', () => wilcoxonSignedRankTest([]), 'EMPTY_SAMPLE'],
    ['wilcoxonSignedRankTest non-finite', () => wilcoxonSignedRankTest([1, Infinity]), 'NON_FINITE_SAMPLE'],
    ['wilcoxonSignedRankTest all zero', () => wilcoxonSignedRankTest([0, 0, 0]), 'ZERO_VARIANCE'],
    ['kruskalWallisTest one group', () => kruskalWallisTest([[1, 2]]), 'TOO_FEW_GROUPS'],
    ['kruskalWallisTest empty group', () => kruskalWallisTest([[1], []]), 'EMPTY_SAMPLE'],
    ['kruskalWallisTest non-finite', () => kruskalWallisTest([[1], [NaN]]), 'NON_FINITE_SAMPLE'],
    ['kruskalWallisTest all equal', () => kruskalWallisTest([[3, 3], [3]]), 'ZERO_VARIANCE'],
  ])('%s throws %s', (_name, action, code) => {
    expect(captureError(action)).toMatchObject({ code })
  })
})

const sample = (minLength: number, maxLength = 12) =>
  fc.array(fc.integer({ min: -40, max: 40 }), { minLength, maxLength })

describe('rank test properties', () => {
  const increasing: readonly ((x: number) => number)[] = [(x) => 3 * x + 7, Math.exp]

  it('mannWhitneyUTest U statistics sum to n1 * n2', () => {
    fc.assert(
      fc.property(sample(1), sample(1), (a, b) => {
        fc.pre(new Set([...a, ...b]).size > 1)
        const result = mannWhitneyUTest(a, b)

        expect(result.statistic + result.secondStatistic).toBe(a.length * b.length)
      }),
    )
  })

  it('mannWhitneyUTest is invariant under strictly increasing transforms', () => {
    fc.assert(
      fc.property(sample(1), sample(1), fc.constantFrom('two-sided', 'less', 'greater'), (a, b, alternative) => {
        fc.pre(new Set([...a, ...b]).size > 1)
        const base = mannWhitneyUTest(a, b, { alternative })

        for (const transform of increasing) {
          const moved = mannWhitneyUTest(a.map(transform), b.map(transform), { alternative })

          expect(moved.statistic).toBe(base.statistic)
          expect(moved.pValue).toBeCloseTo(base.pValue, 12)
        }
      }),
    )
  })

  it('mannWhitneyUTest swaps the one-sided alternatives when the samples swap', () => {
    fc.assert(
      fc.property(sample(1), sample(1), (a, b) => {
        fc.pre(new Set([...a, ...b]).size > 1)
        expect(mannWhitneyUTest(a, b, { alternative: 'less' }).pValue).toBeCloseTo(
          mannWhitneyUTest(b, a, { alternative: 'greater' }).pValue,
          12,
        )
      }),
    )
  })

  it('wilcoxonSignedRankTest is invariant under odd increasing transforms', () => {
    fc.assert(
      fc.property(sample(1, 15), (d) => {
        fc.pre(d.some((x) => x !== 0))
        const base = wilcoxonSignedRankTest(d)

        for (const transform of [(x: number) => 3 * x, (x: number) => x ** 3]) {
          const moved = wilcoxonSignedRankTest(d.map(transform))

          expect(moved.statistic).toBe(base.statistic)
          expect(moved.pValue).toBeCloseTo(base.pValue, 12)
        }
      }),
    )
  })

  it('wilcoxonSignedRankTest swaps the one-sided alternatives when the signs flip', () => {
    fc.assert(
      fc.property(sample(1, 15), (d) => {
        fc.pre(d.some((x) => x !== 0))
        expect(wilcoxonSignedRankTest(d, { alternative: 'less' }).pValue).toBeCloseTo(
          wilcoxonSignedRankTest(
            d.map((x) => -x),
            { alternative: 'greater' },
          ).pValue,
          12,
        )
      }),
    )
  })

  it('kruskalWallisTest is invariant under group order and increasing transforms', () => {
    fc.assert(
      fc.property(fc.array(sample(1, 8), { minLength: 2, maxLength: 5 }), (groups) => {
        fc.pre(new Set(groups.flat()).size > 1)
        const base = kruskalWallisTest(groups)
        const reversed = kruskalWallisTest(groups.toReversed())

        expect(reversed.statistic).toBeCloseTo(base.statistic, 9)
        expect(reversed.pValue).toBeCloseTo(base.pValue, 9)

        for (const transform of increasing) {
          const moved = kruskalWallisTest(groups.map((group) => group.map(transform)))

          expect(moved.statistic).toBeCloseTo(base.statistic, 9)
          expect(moved.pValue).toBeCloseTo(base.pValue, 9)
        }
      }),
    )
  })

  it('kruskalWallisTest agrees with mannWhitneyUTest on the asymptotic two-group case without ties', () => {
    fc.assert(
      fc.property(sample(4, 10), (values) => {
        fc.pre(new Set(values).size === values.length)
        const half = Math.floor(values.length / 2)
        const kruskal = kruskalWallisTest([values.slice(0, half), values.slice(half)])
        const mann = mannWhitneyUTest(values.slice(0, half), values.slice(half), {
          method: 'asymptotic',
          continuityCorrection: false,
        })

        expect(kruskal.pValue).toBeCloseTo(mann.pValue, 6)
      }),
    )
  })
})
