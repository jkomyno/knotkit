import { splitmix32 } from '@knotkit/prng'

/**
 * Deterministic request traces for hit-ratio evidence and throughput benches.
 *
 * A trace is the sequence of keys a caller requests. {@link replay} plays it
 * read-through: each request is a `get`, and a miss stores the key with
 * `set`, as a caller filling the cache from a slower source would.
 */
export type Trace = readonly number[]

/** The two calls {@link replay} makes, so a baseline that is not a `Cache` can replay a trace too. */
export interface ReadThroughTarget {
  readonly get: (key: number) => number | undefined
  readonly set: (key: number, value: number) => unknown
}

/**
 * Play a trace read-through and return how many requests hit.
 *
 * O(length) calls into the target.
 */
export function replay(target: ReadThroughTarget, trace: Trace): number {
  let hits = 0

  for (const key of trace) {
    if (target.get(key) === undefined) {
      target.set(key, key)
    } else {
      hits += 1
    }
  }

  return hits
}

export interface ZipfTraceOptions {
  /** Number of distinct keys, `0` to `keys - 1`; key `i` is the `(i + 1)`-th most popular. */
  readonly keys: number
  /** Skew: key `i` is drawn with probability proportional to `1 / (i + 1) ** exponent`. */
  readonly exponent: number
  readonly length: number
  readonly seed: number
}

/**
 * A trace of independent draws from a Zipf distribution over `keys` keys.
 *
 * The cumulative distribution is computed once, and each draw binary-searches
 * it for the first key whose cumulative probability exceeds a uniform draw
 * from `splitmix32(seed)`, so a draw costs O(log keys).
 */
export function zipfTrace({ keys, exponent, length, seed }: ZipfTraceOptions): Trace {
  const cumulative = new Float64Array(keys)
  let total = 0

  for (let key = 0; key < keys; key += 1) {
    total += 1 / (key + 1) ** exponent
    cumulative[key] = total
  }

  const random = splitmix32(seed)
  const trace: number[] = []

  for (let request = 0; request < length; request += 1) {
    const target = random() * total
    let low = 0
    let high = keys - 1

    while (low < high) {
      const middle = (low + high) >>> 1

      if (cumulative[middle] > target) {
        high = middle
      } else {
        low = middle + 1
      }
    }

    trace.push(low)
  }

  return trace
}

export interface ScanTraceOptions {
  /** Hot keys `0` to `hotKeys - 1`. */
  readonly hotKeys: number
  /** Rounds over the whole hot set before the scan; the first round of a read-through replay misses. */
  readonly warmRounds: number
  /** Number of scanned keys, `hotKeys` upward, each requested once. */
  readonly scanLength: number
}

/**
 * A hot set requested round after round, then a one-pass scan of keys never
 * requested before or after.
 */
export function scanTrace({ hotKeys, warmRounds, scanLength }: ScanTraceOptions): Trace {
  const trace: number[] = []

  for (let round = 0; round < warmRounds; round += 1) {
    for (let key = 0; key < hotKeys; key += 1) {
      trace.push(key)
    }
  }

  for (let offset = 0; offset < scanLength; offset += 1) {
    trace.push(hotKeys + offset)
  }

  return trace
}

export interface OneHitTraceOptions {
  /** Hot keys `0` to `hotKeys - 1`, each equally likely. */
  readonly hotKeys: number
  /** Probability that a request goes to the hot set rather than to a key never requested again. */
  readonly hotShare: number
  readonly length: number
  readonly seed: number
}

/**
 * A hot set interleaved with keys each requested exactly once, as a cache in
 * front of a store sees when most lookups are one-off.
 */
export function oneHitTrace({ hotKeys, hotShare, length, seed }: OneHitTraceOptions): Trace {
  const random = splitmix32(seed)
  const trace: number[] = []
  let nextOneHit = hotKeys

  for (let request = 0; request < length; request += 1) {
    if (random() < hotShare) {
      trace.push(Math.floor(random() * hotKeys))
    } else {
      trace.push(nextOneHit)
      nextOneHit += 1
    }
  }

  return trace
}
