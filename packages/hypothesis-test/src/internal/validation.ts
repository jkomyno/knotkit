import { Probability } from '@knotkit/distribution'
import { safeString } from '@knotkit/errors'
import { HypothesisTestInvalidInputError } from '../errors'
import type { HypothesisTestAlternative } from '../hypothesis-test-result'

export function assertCount(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new HypothesisTestInvalidInputError(
      'INVALID_COUNT',
      `${field} must be a nonnegative safe integer, received ${safeString(value)}`,
    )
  }
}

export function assertSample(sample: ArrayLike<number>, field: string): void {
  if (!Number.isSafeInteger(sample.length) || sample.length < 1) {
    throw new HypothesisTestInvalidInputError('EMPTY_SAMPLE', `${field} must have a positive, safe integer length`)
  }
  for (let i = 0; i < sample.length; i += 1) {
    if (!Number.isFinite(sample[i])) {
      throw new HypothesisTestInvalidInputError('NON_FINITE_SAMPLE', `${field}[${i}] must be finite`)
    }
  }
}

export function normalizeAlternative(alternative?: HypothesisTestAlternative): HypothesisTestAlternative {
  if (alternative === undefined) {
    return 'two-sided'
  }
  if (alternative !== 'two-sided' && alternative !== 'less' && alternative !== 'greater') {
    throw new HypothesisTestInvalidInputError('INVALID_OPTION', `unknown alternative: ${safeString(alternative)}`)
  }
  return alternative
}

export function clampPValue(value: number): Probability {
  return Probability.make(Math.max(0, Math.min(1, value)))
}
