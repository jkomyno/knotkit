import type { Deque, DequeOptions } from './deque'
import { type DequeLayout, createDeque } from './internal/ring-buffer'
import { assertNumber } from './internal/validation'

const float64ArrayLayout: DequeLayout<number> = {
  kind: 'float64-array',
  allocate: (length) => new Float64Array(length),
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
 * `options.capacity` is not a positive safe integer no larger than
 * `DEQUE_MAX_CAPACITY`, or `INVALID_VALUE` when `options.items` holds
 * anything but numbers.
 */
export function float64ArrayDeque(options: DequeOptions<number> = {}): Deque<number> {
  return createDeque(float64ArrayLayout, options)
}
