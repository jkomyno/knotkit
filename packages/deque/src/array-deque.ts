import type { Deque, DequeOptions } from './deque'
import { type DequeLayout, createDeque } from './internal/ring-buffer'
import { assertDefined } from './internal/validation'

/**
 * The most slots an array deque allocates. Past `2 ** 25` V8 stops backing an
 * array with a flat buffer and filling one takes seconds, and a runtime that
 * runs out of memory filling it cannot be caught, so the layout refuses
 * before it tries.
 */
const ARRAY_MAX_SLOTS = 2 ** 25

/**
 * The plain-array layout. Popped and evicted slots are overwritten with
 * `undefined` so the deque never keeps an element it no longer holds alive.
 */
export function arrayLayout<A>(): DequeLayout<A, (A | undefined)[]> {
  return {
    kind: 'array',
    maxSlots: ARRAY_MAX_SLOTS,
    // Array.from({ length }) is about ten times slower at 2 ** 24 slots.
    // oxlint-disable-next-line unicorn/no-new-array
    allocate: (length) => new Array<A | undefined>(length).fill(undefined),
    unwrap: (from, head, to) => {
      let target = 0

      for (let source = head; source < from.length; source += 1) {
        to[target++] = from[source]
      }

      for (let source = 0; source < head; source += 1) {
        to[target++] = from[source]
      }
    },
    assertValue: assertDefined,
    releasesSlots: true,
  }
}

/**
 * Create a {@link Deque} over a plain array ring buffer, for elements of any
 * type except `undefined`. The type parameter excludes `undefined`, so
 * `arrayDeque<number | undefined>()` fails to compile; store `null`, or a
 * sentinel of your own, for a missing value.
 *
 * @throws {DequeInvalidInputError} With code `INVALID_CAPACITY` when
 * `options.capacity` is not `Infinity` or a positive safe integer no larger than
 * `DEQUE_MAX_CAPACITY` (`Infinity` is accepted), `INVALID_VALUE` when
 * `options.items` holds `undefined`, or `MAX_CAPACITY_EXCEEDED` when
 * `options.items` holds more elements than the layout can store.
 */
export function arrayDeque<A extends {} | null>(options: DequeOptions<A> = {}): Deque<A> {
  return createDeque(arrayLayout<A>(), options)
}
