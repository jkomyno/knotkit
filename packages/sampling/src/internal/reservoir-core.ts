import { type RandomSource, uniformInt } from '@knotkit/prng'
import type { ReservoirSampler } from '../reservoir-sampler'
import { assertStreamCapacity } from './validation'

/**
 * The Algorithm R body, parameterized by the count it starts from.
 *
 * The starting count exists only so the stream ceiling is reachable without
 * 2^32 calls; it is not part of the public contract. `reservoirSampler` is the
 * only production caller and always passes zero.
 *
 * `capacity` must already be validated: this function never checks it. The
 * reservoir starts empty, so a non-zero starting count is only meaningful for
 * a capacity of 0 or 1. Past that, the first replacement could write a slot
 * above an unfilled one and leave `snapshot()` reporting holes.
 */
export function reservoirCore<T>(random: RandomSource, capacity: number, startingCount: number): ReservoirSampler<T> {
  const slots: T[] = []
  let seen = startingCount

  // Assert, draw, then commit. Nothing is written until the draw the value
  // needs has succeeded, so a rejected value leaves the sampler as if it had
  // never been offered.
  function add(value: T): void {
    assertStreamCapacity(seen)

    const observed = seen + 1

    if (observed <= capacity) {
      seen = observed
      slots[observed - 1] = value
      return
    }

    if (capacity === 0) {
      seen = observed
      return
    }

    const slot = uniformInt(random, observed)

    seen = observed

    if (slot < capacity) {
      slots[slot] = value
    }
  }

  return {
    kind: 'reservoir-sampler',
    capacity,
    add,
    addAll(values: Iterable<T>): void {
      for (const value of values) {
        add(value)
      }
    },
    seenCount(): number {
      return seen
    },
    snapshot(): readonly T[] {
      return [...slots]
    },
  }
}
