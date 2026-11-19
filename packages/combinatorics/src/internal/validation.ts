import { CombinatoricsInvalidInputError } from '../errors'

/** Largest item count for the exact functions and the Stirling and Bell logarithms. */
export const COMBINATORICS_MAX_COUNT = 2048

export function assertCount(value: number, name: 'n' | 'k'): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new CombinatoricsInvalidInputError('INVALID_COUNT', `${name} must be a non-negative safe integer`)
  }
}

export function assertSupportedCount(n: number): void {
  if (n > COMBINATORICS_MAX_COUNT) {
    throw new CombinatoricsInvalidInputError('COUNT_TOO_LARGE', `n must not exceed ${COMBINATORICS_MAX_COUNT}`)
  }
}

export function assertBoundedCount(n: number): void {
  assertCount(n, 'n')
  assertSupportedCount(n)
}
