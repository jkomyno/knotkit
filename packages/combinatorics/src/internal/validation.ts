import { CombinatoricsInvalidInputError } from '../errors'

/** Largest item count for the exact functions and the Stirling and Bell logarithms. */
export const COMBINATORICS_MAX_COUNT = 2048

function received(value: unknown): string {
  return typeof value === 'number' ? String(value) : typeof value
}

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

export function assertCombination(indices: readonly number[], n: number): void {
  assertCount(n, 'n')

  if (indices.length > n) {
    throw new CombinatoricsInvalidInputError(
      'INVALID_COMBINATION',
      `nextCombination: indices must hold at most n = ${n} items, received ${indices.length}`,
    )
  }

  let floor = 0

  for (let position = 0; position < indices.length; position += 1) {
    const index = indices[position]

    if (!Number.isSafeInteger(index) || index < floor || index >= n) {
      throw new CombinatoricsInvalidInputError(
        'INVALID_COMBINATION',
        `nextCombination: indices[${position}] must be an integer from ${floor} to ${n - 1}, received ${received(index)}`,
      )
    }

    floor = index + 1
  }
}

export function assertPermutation(values: readonly number[]): void {
  for (let position = 0; position < values.length; position += 1) {
    const value = values[position]

    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new CombinatoricsInvalidInputError(
        'INVALID_PERMUTATION',
        `nextPermutation: values[${position}] must be a number other than NaN, received ${received(value)}`,
      )
    }
  }
}

export function assertBoundedCount(n: number): void {
  assertCount(n, 'n')
  assertSupportedCount(n)
}
