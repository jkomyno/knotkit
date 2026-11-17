import type { Deque, DequeOptions } from './deque'
import { type DequeLayout, createDeque } from './internal/ring-buffer'
import { DEQUE_MAX_CAPACITY } from './deque'
import { assertNumber } from './internal/validation'

const float64ArrayLayout: DequeLayout<number, Float64Array> = {
  kind: 'float64-array',
  maxSlots: DEQUE_MAX_CAPACITY,
  allocate: (length) => new Float64Array(length),
  unwrap: (from, head, to) => {
    to.set(from.subarray(head), 0)
    to.set(from.subarray(0, head), from.length - head)
  },
  assertValue: assertNumber,
  // A Float64Array holds no references, so a vacated slot needs no clearing.
  releasesSlots: false,
}

/**
 * Create a {@link Deque} of numbers over a `Float64Array` ring buffer: eight
 * bytes per slot and no per-element allocation. `NaN` and `-0` are stored as
 * given.
 *
 * @throws {DequeInvalidInputError} With code `INVALID_CAPACITY` when
 * `options.capacity` is not `Infinity` or a positive safe integer no larger than
 * `DEQUE_MAX_CAPACITY` (`Infinity` is accepted), `INVALID_VALUE` when
 * `options.items` holds anything but numbers, or `MAX_CAPACITY_EXCEEDED`
 * when `options.items` holds more elements than the runtime will allocate
 * storage for.
 */
export function float64ArrayDeque(options: DequeOptions<number> = {}): Deque<number> {
  return createDeque(float64ArrayLayout, options)
}
