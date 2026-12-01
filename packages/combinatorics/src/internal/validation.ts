import { CombinatoricsInvalidInputError } from '../errors'

/** Largest item count for the exact functions and the Stirling and Bell logarithms. */
export const COMBINATORICS_MAX_COUNT = 2048

const MAX_ARRAY_LENGTH = 2 ** 32 - 1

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

export function assertArrayLength(k: number, caller: string): void {
  if (k > MAX_ARRAY_LENGTH) {
    throw new CombinatoricsInvalidInputError(
      'COUNT_TOO_LARGE',
      `${caller}: k must not exceed ${MAX_ARRAY_LENGTH}, the longest array, received ${k}`,
    )
  }
}

export function assertPermutation(values: readonly number[], caller: string): void {
  for (let position = 0; position < values.length; position += 1) {
    const value = values[position]

    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new CombinatoricsInvalidInputError(
        'INVALID_PERMUTATION',
        `${caller}: values[${position}] must be a number other than NaN, received ${received(value)}`,
      )
    }
  }
}

function assertRadix(radix: number, position: number, caller: string): void {
  if (!Number.isSafeInteger(radix) || radix < 1) {
    throw new CombinatoricsInvalidInputError(
      'INVALID_TUPLE',
      `${caller}: radices[${position}] must be a positive safe integer, received ${received(radix)}`,
    )
  }
}

export function assertRadices(radices: readonly number[], caller: string): void {
  for (let position = 0; position < radices.length; position += 1) {
    assertRadix(radices[position], position, caller)
  }
}

export function assertTuple(digits: readonly number[], radices: readonly number[]): void {
  if (digits.length !== radices.length) {
    throw new CombinatoricsInvalidInputError(
      'INVALID_TUPLE',
      `nextTuple: digits must hold one digit per radix, ${radices.length}, received ${digits.length}`,
    )
  }

  for (let position = 0; position < radices.length; position += 1) {
    const radix = radices[position]
    const digit = digits[position]

    assertRadix(radix, position, 'nextTuple')

    if (!Number.isSafeInteger(digit) || digit < 0 || digit >= radix) {
      throw new CombinatoricsInvalidInputError(
        'INVALID_TUPLE',
        `nextTuple: digits[${position}] must be an integer from 0 to ${radix - 1}, received ${received(digit)}`,
      )
    }
  }
}

export function ownedCopy(values: readonly number[]): number[] {
  return Array.from({ length: values.length }, (_, position) => values[position])
}

export function assertBoundedCount(n: number): void {
  assertCount(n, 'n')
  assertSupportedCount(n)
}
