import { Probability } from 'knotkit/distribution'
import { safeString } from 'knotkit/errors'
import { HypothesisTestInvalidInputError } from '../errors'
import { HYPOTHESIS_TEST_ALTERNATIVES, type HypothesisTestAlternative } from '../hypothesis-test-result'

export function assertCount(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new HypothesisTestInvalidInputError(
      'INVALID_COUNT',
      `${field} must be a nonnegative safe integer, received ${safeString(value)}`,
    )
  }
}

export function copySortedSample(sample: ArrayLike<number>, field: string): Float64Array {
  const length = sample.length

  if (!Number.isSafeInteger(length) || length < 1) {
    throw new HypothesisTestInvalidInputError('EMPTY_SAMPLE', `${field} must have a positive, safe integer length`)
  }

  const copy = new Float64Array(length)

  for (let i = 0; i < length; i += 1) {
    const value = sample[i]

    if (!Number.isFinite(value)) {
      throw new HypothesisTestInvalidInputError('NON_FINITE_SAMPLE', `${field}[${i}] must be finite`)
    }

    copy[i] = value
  }

  copy.sort()
  return copy
}

export function normalizeAlternative(alternative: HypothesisTestAlternative | undefined): HypothesisTestAlternative {
  if (alternative === undefined) {
    return 'two-sided'
  }

  if (!(HYPOTHESIS_TEST_ALTERNATIVES as readonly unknown[]).includes(alternative)) {
    throw new HypothesisTestInvalidInputError('INVALID_OPTION', `unknown alternative: ${safeString(alternative)}`)
  }

  return alternative
}

export function clampPValue(value: number): Probability {
  return Probability.make(Math.max(0, Math.min(1, value)))
}

/** Require a finite sample with at least `minimumLength` values, naming the failing field. */
export function assertSample(sample: ArrayLike<number>, field: string, minimumLength: number): void {
  const length = sample.length

  if (!Number.isSafeInteger(length) || length < 1) {
    throw new HypothesisTestInvalidInputError('EMPTY_SAMPLE', `${field} must have a positive, safe integer length`)
  }

  if (length < minimumLength) {
    throw new HypothesisTestInvalidInputError(
      'TOO_SMALL_SAMPLE',
      `${field} must have at least ${minimumLength} values, received ${length}`,
    )
  }

  for (let i = 0; i < length; i += 1) {
    if (!Number.isFinite(sample[i])) {
      throw new HypothesisTestInvalidInputError('NON_FINITE_SAMPLE', `${field}[${i}] must be finite`)
    }
  }
}

/** The error for a statistic whose denominator is zero, which SciPy reports as NaN. */
export function zeroVarianceError(test: string): HypothesisTestInvalidInputError {
  return new HypothesisTestInvalidInputError('ZERO_VARIANCE', `${test} requires a positive variance`)
}

export function assertFiniteValue(value: number, field: string): void {
  if (!Number.isFinite(value)) {
    throw new HypothesisTestInvalidInputError(
      'NON_FINITE_SAMPLE',
      `${field} must be finite, received ${safeString(value)}`,
    )
  }
}
