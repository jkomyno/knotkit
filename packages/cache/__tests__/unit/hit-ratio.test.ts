import { describe, expect, it } from 'vitest'
import { CACHE_KINDS, CACHE_LAYOUTS, type Cache, type CacheKind } from 'src'
import { oneHitTrace, replay, scanTrace, type Trace, zipfTrace } from './helpers/traces'

/*
 * Hit-ratio evidence for the policy guidance in the README. Every trace is
 * seeded, so each count below is exact: a change to any policy's eviction
 * order moves a number here, and the README table that cites it must move
 * with it.
 */

interface Replayed {
  readonly cache: Cache<number, number>
  readonly hits: number
}

/** One value per kind, computed by `project`. */
function perKind<T>(project: (kind: CacheKind) => T): Record<CacheKind, T> {
  return Object.fromEntries(CACHE_KINDS.map((kind) => [kind, project(kind)])) as Record<CacheKind, T>
}

/** Replay the trace read-through against a fresh cache of every kind. */
function replayEveryKind(trace: Trace, capacity: number): Record<CacheKind, Replayed> {
  return perKind((kind) => {
    const cache = CACHE_LAYOUTS[kind]<number, number>({ capacity })
    return { cache, hits: replay(cache, trace) }
  })
}

/** How many of the keys `0` to `count - 1` each kind still holds. */
function residentPerKind(replayed: Record<CacheKind, Replayed>, count: number): Record<CacheKind, number> {
  return perKind((kind) => {
    let resident = 0
    for (let key = 0; key < count; key += 1) {
      if (replayed[kind].cache.has(key)) {
        resident += 1
      }
    }
    return resident
  })
}

const hitsPerKind = (replayed: Record<CacheKind, Replayed>): Record<CacheKind, number> =>
  perKind((kind) => replayed[kind].hits)

describe('scan after a warmed hot set', () => {
  // Three rounds over the hot set: the first misses and stores each key, the
  // next two read it twice, which is what moves an S3-FIFO entry from the
  // probationary queue to the main queue. The scan then requests ten times
  // capacity in keys never seen before or after.
  it('keeps every hot key with s3-fifo and none with sieve or least-recently-used when the hot set fills all but one slot', () => {
    const replayed = replayEveryKind(scanTrace({ hotKeys: 9, warmRounds: 3, scanLength: 100 }), 10)

    expect(residentPerKind(replayed, 9)).toEqual({ 'least-recently-used': 0, sieve: 0, 's3-fifo': 9 })
  })

  it('keeps the hot set with sieve too when more than one slot is left for the scan', () => {
    // SIEVE's hand clears the hot keys once, then chases the scanned keys
    // toward the head and never wraps back to the hot keys at the tail. It
    // loses them only when one free slot makes it walk off the head.
    const replayed = replayEveryKind(scanTrace({ hotKeys: 90, warmRounds: 3, scanLength: 1000 }), 100)

    expect(residentPerKind(replayed, 90)).toEqual({ 'least-recently-used': 0, sieve: 90, 's3-fifo': 90 })
  })
})

describe('one-hit keys around a hot set', () => {
  it('keeps the whole hot set with s3-fifo when most requests are for keys never requested again', () => {
    // 50 hot keys take 30% of 20 000 requests; the rest are each requested once.
    const replayed = replayEveryKind(oneHitTrace({ hotKeys: 50, hotShare: 0.3, length: 20_000, seed: 0x5eed }), 100)

    expect(residentPerKind(replayed, 50)).toEqual({ 'least-recently-used': 19, sieve: 50, 's3-fifo': 50 })
    expect(hitsPerKind(replayed)).toEqual({ 'least-recently-used': 2798, sieve: 5825, 's3-fifo': 5696 })
  })
})

describe('Zipf traffic', () => {
  // 100 000 requests over 10 000 keys into a cache of 500 entries.
  it.each([
    { exponent: 0.8, hits: { 'least-recently-used': 33_082, sieve: 42_334, 's3-fifo': 42_893 } },
    { exponent: 1, hits: { 'least-recently-used': 58_555, sieve: 66_127, 's3-fifo': 65_975 } },
  ])('hits the pinned count per kind (exponent = $exponent)', ({ exponent, hits }) => {
    const trace = zipfTrace({ keys: 10_000, exponent, length: 100_000, seed: 0x5eed })

    expect(hitsPerKind(replayEveryKind(trace, 500))).toEqual(hits)
  })
})
