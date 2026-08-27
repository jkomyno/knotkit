import type { RandomSource } from '@knotkit/prng'
import { reservoirCore } from './internal/reservoir-core'
import { assertCapacity } from './internal/validation'

/**
 * A bounded uniform sample of a stream whose length is not known in advance.
 *
 * The sampler retains at most `capacity` values and never keeps the values it
 * has rejected, so its memory is O(capacity) however long the stream runs.
 * After `n >= capacity` observed values, every one of them is retained with
 * probability `capacity / n`.
 *
 * The type parameter is invariant: the sampler both consumes `T` through `add`
 * and produces `T` through `snapshot`, so `ReservoirSampler<Dog>` must not be
 * assignable to `ReservoirSampler<Animal>` — that would allow adding a `Cat`.
 * `add` and `addAll` are declared in property syntax on purpose, because
 * method-syntax parameters compare bivariantly and would defeat that.
 */
export interface ReservoirSampler<in out T> {
  /** Serializable identifier for this sampler implementation. */
  readonly kind: 'reservoir-sampler'

  /** The maximum number of retained values. */
  readonly capacity: number

  /**
   * Observe one stream value, retaining it with probability
   * `capacity / seenCount()` once the reservoir has filled. O(1) amortized.
   *
   * Consumes no draw for the first `capacity` values and exactly one
   * `uniformInt` draw for every value after them, including any rejection
   * draws `uniformInt` performs internally. A sampler of capacity zero never
   * draws. When this throws, the value was not observed: `seenCount()` and
   * `snapshot()` are left as they were.
   *
   * @throws {SamplingInvalidInputError} With code `STREAM_LIMIT_EXCEEDED` when
   * the sampler has already observed 2^32 values.
   * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
   * random source returns a value outside `[0, 1)`.
   */
  readonly add: (value: T) => void

  /**
   * Observe every value of an iterable in order, as repeated `add` calls.
   *
   * When this throws mid-iteration, the values before the failing one were
   * observed and the failing one was not.
   *
   * @throws {SamplingInvalidInputError} With code `STREAM_LIMIT_EXCEEDED` when
   * the sampler reaches 2^32 observed values.
   * @throws {PrngInvalidInputError} With code `INVALID_SOURCE_VALUE` when the
   * random source returns a value outside `[0, 1)`.
   */
  readonly addAll: (values: Iterable<T>) => void

  /** The number of values observed so far. O(1). */
  seenCount(): number

  /**
   * A fresh copy of the retained values in slot order. O(capacity).
   *
   * Slot order is deterministic under replay, but it is neither stream order
   * nor a uniformly random order; pass the result through `shuffled` when a
   * random order matters. Values are held by reference and never cloned.
   * Consumes no draw and leaves the sampler unchanged, and mutating the
   * returned array does not affect it.
   */
  snapshot(): readonly T[]
}

/**
 * Create a uniform reservoir sampler over a stream of unknown length.
 *
 * Vitter's Algorithm R: the first `capacity` values fill the reservoir, and the
 * `n`-th value after that replaces a uniformly drawn slot with probability
 * `capacity / n`. One draw per value past the reservoir keeps every observed
 * value at inclusion probability `capacity / n` after each one.
 *
 * The sampler accepts at most 2^32 values, the same population bound
 * `sampleIndices` accepts, because the slot draw for the `n`-th value asks
 * `uniformInt` for a bound of `n`.
 *
 * Replaying the same values against the same source state reproduces every
 * replacement and every snapshot.
 *
 * @param random - Function returning values in `[0, 1)`.
 * @param capacity - The maximum number of retained values, from 0 through
 * 2^32 - 1.
 * @throws {SamplingInvalidInputError} With code `INVALID_CAPACITY` when
 * `capacity` is not a safe integer in `0..2^32 - 1`. Validation happens before
 * the source is ever called.
 */
export function reservoirSampler<T>(random: RandomSource, capacity: number): ReservoirSampler<T> {
  assertCapacity(capacity)

  return reservoirCore<T>(random, capacity, 0)
}
