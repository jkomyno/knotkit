import { DEQUE_MAX_CAPACITY } from '../deque'
import { DequeInvalidInputError } from '../errors'

/** Validate a capacity option, resolving an omitted one to `Infinity`, which a deque also reports when unbounded. */
export function resolveCapacity(capacity: number | undefined): number {
  if (capacity === undefined || capacity === Number.POSITIVE_INFINITY) {
    return Number.POSITIVE_INFINITY
  }

  if (!Number.isSafeInteger(capacity) || capacity <= 0 || capacity > DEQUE_MAX_CAPACITY) {
    throw new DequeInvalidInputError(
      'INVALID_CAPACITY',
      `capacity must be Infinity or a positive safe integer no larger than ${DEQUE_MAX_CAPACITY}`,
    )
  }

  return capacity
}

/** Reject `undefined`, so a push returning `undefined` always means nothing was evicted. */
export function assertDefined(value: unknown): void {
  if (value === undefined) {
    throw new DequeInvalidInputError(
      'INVALID_VALUE',
      'undefined cannot be stored; it is what a push that evicts nothing returns',
    )
  }
}

/** Reject anything but a number, which a `Float64Array` would otherwise coerce silently. */
export function assertNumber(value: unknown): void {
  if (typeof value !== 'number') {
    throw new DequeInvalidInputError('INVALID_VALUE', `a float64-array deque stores numbers only, not ${typeof value}`)
  }
}

/** Resolve `index` to an offset from the front, or throw when it does not name an element. */
export function resolveIndex(index: number, size: number): number {
  if (!Number.isInteger(index) || index < -size || index >= size) {
    throw new DequeInvalidInputError(
      'INVALID_INDEX',
      size === 0
        ? `index ${index} names no element: the deque is empty`
        : `index ${index} must be an integer from ${-size} to ${size - 1}; a negative index counts from the back`,
    )
  }

  return index < 0 ? size + index : index
}

/** Throw for a read or removal at an end of an empty deque. */
export function failEmpty(member: 'popBack' | 'popFront' | 'peekBack' | 'peekFront'): never {
  throw new DequeInvalidInputError('EMPTY', `Cannot ${member} on an empty deque`)
}

/** Throw for growth past the deque's maximum, or growth the runtime would not allocate. */
export function failMaxCapacity(): never {
  throw new DequeInvalidInputError(
    'MAX_CAPACITY_EXCEEDED',
    `the deque cannot grow past ${DEQUE_MAX_CAPACITY} elements or past what the runtime will allocate`,
  )
}

/** Throw from an iterator step after its deque changed. */
export function failModified(): never {
  throw new DequeInvalidInputError(
    'MODIFIED_DURING_ITERATION',
    'the deque was pushed to, popped from, or cleared after this iterator was created',
  )
}
