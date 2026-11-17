import { InvalidInputError } from '@knotkit/errors'

/** The canonical, ordered list of machine-readable input errors emitted by `@knotkit/deque`. */
export const DEQUE_INVALID_INPUT_ERROR_CODES = [
  'EMPTY',
  'INVALID_CAPACITY',
  'INVALID_VALUE',
  'INVALID_INDEX',
  'MAX_CAPACITY_EXCEEDED',
  'MODIFIED_DURING_ITERATION',
] as const

/** Every machine-readable error code emitted by `@knotkit/deque`. */
export const DEQUE_ERROR_CODES: typeof DEQUE_INVALID_INPUT_ERROR_CODES = DEQUE_INVALID_INPUT_ERROR_CODES

/** A machine-readable invalid-input code emitted by `@knotkit/deque`. */
export type DequeInvalidInputErrorCode = (typeof DEQUE_INVALID_INPUT_ERROR_CODES)[number]

/** A machine-readable error code emitted by `@knotkit/deque`. */
export type DequeErrorCode = DequeInvalidInputErrorCode

/**
 * Thrown when a deque is constructed with a capacity it cannot keep, when a
 * value, index, or read at an empty end breaks the deque's contract, when it
 * would grow past the size it can hold, or when an iterator is stepped after
 * the deque changed under it.
 */
export class DequeInvalidInputError extends InvalidInputError<DequeInvalidInputErrorCode> {
  readonly packageName = '@knotkit/deque' as const
}
