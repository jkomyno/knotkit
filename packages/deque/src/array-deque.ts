import type { Deque, DequeOptions } from './deque'
import { type DequeLayout, createDeque } from './internal/ring-buffer'
import { assertDefined } from './internal/validation'

/**
 * The plain-array layout. Popped and evicted slots are overwritten with
 * `undefined` so the deque never keeps an element it no longer holds alive.
 */
export function arrayLayout<A>(): DequeLayout<A> {
  return {
    kind: 'array',
    allocate: (length) => Array.from<A | undefined>({ length }),
    assertValue: assertDefined,
    releasesSlots: true,
  }
}

/**
 * Create a {@link Deque} over a plain array ring buffer, for elements of any
 * type except `undefined`.
 *
 * @throws {DequeInvalidInputError} With code `INVALID_CAPACITY` when
 * `options.capacity` is not a positive safe integer no larger than
 * `DEQUE_MAX_CAPACITY`, or `INVALID_VALUE` when `options.items` holds
 * `undefined`.
 */
export function arrayDeque<A>(options: DequeOptions<A> = {}): Deque<A> {
  return createDeque(arrayLayout<A>(), options)
}
