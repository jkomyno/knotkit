import { describe, expect, expectTypeOf, it } from 'bun:test'
import { HYPERGEOMETRIC_MAX_POPULATION_SIZE, type Probability } from 'knotkit/distribution'
import { type FisherExactTestTable, fisherExactTest } from '../../src/fisher-exact-test'
import type { HypothesisTestAlternative } from '../../src/hypothesis-test-result'
import fixtures from '../fixtures/reference-values.json'
import { referencePValueError } from '../support/reference-p-value'

describe('fisherExactTest', () => {
  it.each(fixtures.fisher)('matches the exact $alternative p-value for $table', (row) => {
    const [[topLeft, topRight], [bottomLeft, bottomRight]] = row.table
    const result = fisherExactTest(
      [
        [topLeft, topRight],
        [bottomLeft, bottomRight],
      ],
      { alternative: row.alternative as HypothesisTestAlternative },
    )

    expect(referencePValueError(result.pValue, row.pValue)).toBeLessThanOrEqual(1e-10)
  })

  it('matches R’s one-sided tea-tasting example to four places', () => {
    const result = fisherExactTest(
      [
        [3, 1],
        [1, 3],
      ],
      { alternative: 'greater' },
    )

    expect(result).toMatchObject({ statistic: 3, method: 'exact', alternative: 'greater' })
    expect(result.pValue).toBeCloseTo(0.2429, 4)
    expectTypeOf(result.pValue).toEqualTypeOf<Probability>()
  })

  it('uses the whole observed mass in either one-sided tail', () => {
    const table = [
      [3, 1],
      [1, 3],
    ] as const

    expect(fisherExactTest(table, { alternative: 'less' }).pValue).toBeCloseTo(69 / 70, 14)
    expect(fisherExactTest(table, { alternative: 'greater' }).pValue).toBeCloseTo(17 / 70, 14)
    expect(fisherExactTest(table).pValue).toBeCloseTo(34 / 70, 14)
  })

  it('returns one for a zero row margin or column margin', () => {
    expect(
      fisherExactTest([
        [0, 0],
        [2, 3],
      ]).pValue,
    ).toBe<unknown>(1)
    expect(
      fisherExactTest(
        [
          [0, 2],
          [0, 3],
        ],
        { alternative: 'less' },
      ).pValue,
    ).toBe<unknown>(1)
  })

  it('rejects a table that is not 2×2', () => {
    expect(() => fisherExactTest([[2], [0, 1]] as unknown as FisherExactTestTable)).toThrowError(
      expect.objectContaining({ code: 'INVALID_TABLE' }),
    )
  })

  it('rejects a negative cell count', () => {
    expect(() =>
      fisherExactTest([
        [1, 2],
        [-1, 3],
      ]),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_COUNT' }))
  })

  it('reports the distribution’s population limit', () => {
    expect(() =>
      fisherExactTest([
        [1, 1],
        [HYPERGEOMETRIC_MAX_POPULATION_SIZE, 1],
      ]),
    ).toThrowError(expect.objectContaining({ moduleName: 'knotkit/distribution', code: 'INVALID_PARAMETER' }))
  })
})
