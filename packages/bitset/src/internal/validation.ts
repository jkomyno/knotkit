import { BITSET_MAX_BOUND, BITSET_MAX_ID } from '../bitset'
import { BitsetInvalidInputError } from '../errors'

/**
 * The package's one place for caller-contract bounds and their messages.
 *
 * Every entry point validates through these functions, so an id bound, a range
 * rule, or a position message is written once and cannot drift between the two
 * container layouts.
 */

/** Reject any value that is not an id: an integer in `0 … BITSET_MAX_ID`. */
export function assertId(value: unknown, operation: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > BITSET_MAX_ID) {
    throw new BitsetInvalidInputError(
      'INVALID_ID',
      `${operation} requires an id in 0 … ${BITSET_MAX_ID}, received ${describe(value)}`,
    )
  }

  return value
}

/** Reject any value that is not a bound: an integer in `0 … BITSET_MAX_BOUND`. */
export function assertBound(value: unknown, operation: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > BITSET_MAX_BOUND) {
    throw new BitsetInvalidInputError(
      'INVALID_ID',
      `${operation} requires a bound in 0 … ${BITSET_MAX_BOUND}, received ${describe(value)}`,
    )
  }

  return value
}

/** Reject a range write whose start is past its end. */
export function assertRange(
  start: unknown,
  end: unknown,
  operation: string,
): { readonly start: number; readonly end: number } {
  const lower = assertBound(start, operation)
  const upper = assertBound(end, operation)

  if (lower > upper) {
    throw new BitsetInvalidInputError(
      'INVALID_RANGE',
      `${operation} requires start <= end, received [${lower}, ${upper})`,
    )
  }

  return { start: lower, end: upper }
}

/** Resolve a signed position against `size`, or throw `INVALID_INDEX`. */
export function resolvePosition(position: unknown, size: number, operation: string): number {
  const resolved =
    typeof position === 'number' && Number.isInteger(position) && position < 0 ? position + size : position

  if (typeof resolved !== 'number' || !Number.isInteger(resolved) || resolved < 0 || resolved >= size) {
    throw new BitsetInvalidInputError(
      'INVALID_INDEX',
      `${operation} requires a position in -${size} … ${size - 1}, received ${describe(position)}`,
    )
  }

  return resolved
}

/** Thrown by an iterator whose bitset changed after the iterator was created. */
export function failModified(): never {
  throw new BitsetInvalidInputError('MODIFIED_DURING_ITERATION', 'The bitset changed after this iterator was created')
}

/** Thrown when growing storage passes what this package or the runtime can allocate. */
export function failCapacity(operation: string, detail: string): never {
  throw new BitsetInvalidInputError('MAX_CAPACITY_EXCEEDED', `${operation} cannot grow storage: ${detail}`)
}

/** Thrown when an operation is handed an object the package did not produce. */
export function failForeign(operation: string): never {
  throw new BitsetInvalidInputError('FOREIGN_BITSET', `${operation} requires a Bitset produced by @knotkit/bitset`)
}

/** Thrown when a comparison is handed something that is neither a bitset nor an ES set-like. */
export function failOperand(operation: string): never {
  throw new BitsetInvalidInputError(
    'INVALID_OPERAND',
    `${operation} requires a Bitset or a set-like with a numeric size, has, and keys`,
  )
}

/** Render a rejected value for a message without stringifying an object graph. */
function describe(value: unknown): string {
  if (typeof value === 'number' || typeof value === 'boolean' || value === null || value === undefined) {
    return String(value)
  }

  if (typeof value === 'string') {
    return JSON.stringify(value)
  }
  if (typeof value === 'bigint') {
    return `${value}n`
  }

  return typeof value
}
