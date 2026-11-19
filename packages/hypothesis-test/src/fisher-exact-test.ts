import { hypergeometricDistribution } from '@knotkit/distribution'
import { HypothesisTestInvalidInputError } from './errors'
import type { AlternativeHypothesisTestResult, HypothesisTestAlternative } from './hypothesis-test-result'
import { exactCountPValue } from './internal/exact-count-p-value'
import { assertCount, normalizeAlternative } from './internal/validation'

/** A 2×2 table of observed counts, in row order. */
export type FisherExactTestTable = readonly [readonly [number, number], readonly [number, number]]

/** The direction of the alternative to conditional independence. */
export interface FisherExactTestOptions {
  /** Defaults to `two-sided`. */
  readonly alternative?: HypothesisTestAlternative
}

/** Fisher’s exact test result with margins fixed at their observed values. */
export interface FisherExactTestResult extends AlternativeHypothesisTestResult {
  /** Observed count in the top-left cell. */
  readonly statistic: number
  readonly method: 'exact'
}

function assertTableShape(table: FisherExactTestTable): void {
  if (
    !Array.isArray(table) ||
    table.length !== 2 ||
    !Array.isArray(table[0]) ||
    table[0].length !== 2 ||
    !Array.isArray(table[1]) ||
    table[1].length !== 2
  ) {
    throw new HypothesisTestInvalidInputError('INVALID_TABLE', 'table must contain two rows of two counts each')
  }
}

/**
 * Test conditional independence in a 2×2 table with fixed margins. One-sided tails include the observed top-left
 * count, and a zero margin gives a p-value of one. The two-sided test sums all tables whose mass is at most the
 * observed table’s mass, with a relative allowance of 1e-7. Time is linear in the number of tables with the margins
 * supplied. The calculation uses constant working storage.
 *
 * @throws {HypothesisTestInvalidInputError} With `INVALID_TABLE`, `INVALID_COUNT`, or `INVALID_OPTION`.
 * @throws {DistributionInvalidInputError} With `INVALID_PARAMETER` outside the supported hypergeometric parameter domain.
 */
export function fisherExactTest(
  table: FisherExactTestTable,
  { alternative: direction }: FisherExactTestOptions = {},
): FisherExactTestResult {
  assertTableShape(table)
  const [[topLeft, topRight], [bottomLeft, bottomRight]] = table
  assertCount(topLeft, 'table[0][0]')
  assertCount(topRight, 'table[0][1]')
  assertCount(bottomLeft, 'table[1][0]')
  assertCount(bottomRight, 'table[1][1]')
  const alternative = normalizeAlternative(direction)
  const distribution = hypergeometricDistribution({
    populationSize: topLeft + topRight + bottomLeft + bottomRight,
    successCount: topLeft + bottomLeft,
    sampleSize: topLeft + topRight,
  })
  return {
    statistic: topLeft,
    pValue: exactCountPValue(distribution, topLeft, alternative),
    method: 'exact',
    alternative,
  }
}
