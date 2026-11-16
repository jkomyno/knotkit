/*
 * S3-FIFO, after Yang et al., "FIFO queues are all you need for cache
 * eviction", SOSP '23, section 4.1 and Algorithm 1.
 *
 * Three FIFO queues share the slot store. A new key enters `small`, whose
 * share is a tenth of capacity. When `small` holds at least its share, the
 * oldest entry in it leaves: to `main` when it was read more than once while
 * there (its counter is cleared on the move), otherwise out of the cache,
 * leaving its key behind in `ghost`. A key set again while it is a ghost
 * enters `main` directly. When `small` is under its share, `main` evicts
 * its oldest entry, giving each entry one more pass per use it has banked;
 * hits saturate at 3, the paper's two-bit counter. `ghost` holds as many keys
 * as `main` holds entries.
 *
 * Where this follows something other than the paper's listing:
 *
 * - One eviction per call, as in the authors' libCacheSim implementation: a
 *   promotion that overfills `main` does not evict from `main` on the spot.
 *   `small` has shrunk by the same amount, so the next eviction falls to
 *   `main` instead.
 * - Under `weigh`, the share of `small` is measured in weight, while the
 *   ghost budget stays an entry count tied to `main`, never to capacity, so
 *   ghost memory follows resident entries however small they are.
 * - The entry being set is never chosen: `small` passes over it in place,
 *   and `main` moves it to its head without spending a banked use.
 * - An expired entry leaves as soon as an eviction reaches it, whatever uses
 *   it banked: it is neither promoted from `small` nor reinserted in `main`,
 *   and it leaves no ghost.
 */
import type { Cache, CacheOptions } from './cache'
import { type CachePolicy, createCache } from './internal/kernel'
import { SLOT_LIVE, type SlotStore } from './internal/slot-store'

/** Share of capacity the probationary queue holds before it starts evicting. */
const SMALL_SHARE = 0.1
/** Highest value a slot's use counter reaches; the paper's counter has two bits. */
const MAX_HITS = 3
/** An entry leaves `small` for `main` only with more uses than this. */
const PROMOTION_HITS = 1

const SLOT_SMALL = SLOT_LIVE
const SLOT_MAIN = SLOT_LIVE + 1

/**
 * The S3-FIFO hooks over one slot store. Exported for the package's own tests,
 * which read ghost slots through the store; it is not re-exported from the
 * package entrypoint.
 */
export function s3FifoPolicy<K, V>(store: SlotStore<K, V>, capacity: number): CachePolicy {
  // Every queue pushes at its head and leaves from its tail.
  const small = store.createList()
  const main = store.createList()
  const ghost = store.createList()
  const smallTarget = capacity * SMALL_SHARE
  let smallWeight = 0
  let mainWeight = 0

  // An empty queue weighs exactly nothing, whatever rounding the sum picked up.
  function addSmallWeight(delta: number): void {
    smallWeight = small.size === 0 ? 0 : smallWeight + delta
  }

  function addMainWeight(delta: number): void {
    mainWeight = main.size === 0 ? 0 : mainWeight + delta
  }

  /** Free the oldest ghosts until there are no more of them than entries in `main`. */
  function trimGhosts(): void {
    while (ghost.size > main.size) {
      const oldest = ghost.tail
      ghost.remove(oldest)
      store.free(oldest)
    }
  }

  function pushMain(slot: number): void {
    store.setState(slot, SLOT_MAIN)
    main.pushHead(slot)
    addMainWeight(store.weightAt(slot))
  }

  function removeSmall(slot: number): void {
    small.remove(slot)
    addSmallWeight(-store.weightAt(slot))
  }

  function removeMain(slot: number): void {
    main.remove(slot)
    addMainWeight(-store.weightAt(slot))
    trimGhosts()
  }

  /** The oldest slot in `small` other than `protect`, or 0. */
  function smallCandidate(protect: number): number {
    return small.tail === protect ? small.previous(protect) : small.tail
  }

  /**
   * Promote the oldest entries of `small` that earned it until one does not,
   * or has expired, and return that one; 0 when `small` runs out first.
   */
  function evictSmall(protect: number, now: number): number {
    for (let slot = smallCandidate(protect); slot !== 0; slot = smallCandidate(protect)) {
      removeSmall(slot)

      if (store.hitsAt(slot) <= PROMOTION_HITS || isExpired(slot, now)) return slot

      store.setHits(slot, 0)
      pushMain(slot)
    }

    return 0
  }

  /** Give each oldest entry of `main` its banked passes and return the first without one, or the first expired. */
  function evictMain(protect: number, now: number): number {
    for (;;) {
      const slot = main.tail
      const hits = store.hitsAt(slot)

      if (slot !== protect && (hits === 0 || isExpired(slot, now))) {
        removeMain(slot)
        return slot
      }

      main.remove(slot)
      main.pushHead(slot)
      if (slot !== protect) store.setHits(slot, hits - 1)
    }
  }

  const isExpired = (slot: number, now: number): boolean => now >= store.expiresAtOf(slot)

  function recordUse(slot: number): void {
    store.setHits(slot, Math.min(store.hitsAt(slot) + 1, MAX_HITS))
  }

  return Object.freeze({
    attach: (slot: number, wasGhost: boolean) => {
      if (wasGhost) {
        ghost.remove(slot)
        pushMain(slot)
        return
      }

      store.setState(slot, SLOT_SMALL)
      small.pushHead(slot)
      addSmallWeight(store.weightAt(slot))
    },
    hit: recordUse,
    replace: (slot: number, previousWeight: number) => {
      recordUse(slot)
      const delta = store.weightAt(slot) - previousWeight

      if (store.stateAt(slot) === SLOT_SMALL) addSmallWeight(delta)
      else addMainWeight(delta)
    },
    evict: (protect: number, now: number) => {
      const protectInMain = protect !== 0 && store.stateAt(protect) === SLOT_MAIN ? 1 : 0

      // The kernel calls this only while a live slot other than `protect`
      // exists, so one of the two queues always yields a victim.
      if (smallWeight >= smallTarget || main.size === protectInMain) {
        const victim = evictSmall(protect, now)

        if (victim !== 0) return victim
      }

      return evictMain(protect, now)
    },
    bury: (slot: number) => {
      // Only an entry leaving `small` leaves a ghost, and only while `main`
      // has room in the ghost budget for one.
      if (store.stateAt(slot) !== SLOT_SMALL || main.size === 0) return false

      store.bury(slot)
      ghost.pushHead(slot)
      trimGhosts()
      return true
    },
    detach: (slot: number) => {
      if (store.stateAt(slot) === SLOT_SMALL) removeSmall(slot)
      else removeMain(slot)
    },
    clear: () => {
      small.clear()
      main.clear()
      ghost.clear()
      smallWeight = 0
      mainWeight = 0
    },
  })
}

/**
 * Create a {@link Cache} that evicts with S3-FIFO (simple, static, scalable
 * FIFO queues).
 *
 * Choose it when the traffic mixes a reused hot set with long scans of keys
 * read once, or with many keys never read again: a new key waits in a small
 * probationary queue, a tenth of capacity, and only a key read twice there
 * reaches the main queue, so a scan cannot push the hot set out. Keys evicted
 * from the probationary queue are remembered, without their values, so one
 * that returns soon enters the main queue directly; those keys stay reachable
 * until forgotten, at most one per entry in the main queue.
 *
 * `get` and a `set` of a key already held count as uses; `peek` and `has`
 * do not.
 *
 * `get`, `peek`, `has`, and `delete` run in O(1) average time; `set` runs
 * in O(1) amortized time per entry it evicts, since an entry is passed over
 * at most a bounded number of times per use. Iteration is O(n) over every
 * slot allocated since the last `clear`.
 *
 * @throws {CacheInvalidInputError} With `INVALID_CAPACITY` when `capacity` is
 * not a positive safe integer (or, with `weigh`, not a positive finite
 * number), `MISSING_CLOCK` when `timeToLive` comes without `clock`, or
 * `INVALID_TIME_TO_LIVE` when `timeToLive` is not a positive finite number.
 *
 * @example
 * ```ts
 * const cache = s3FifoCache<string, number>({ capacity: 3 })
 * cache.set('a', 1)
 * cache.set('b', 2)
 * cache.set('c', 3)
 * cache.get('a')
 * cache.get('a')
 * cache.set('d', 4) // [{ key: 'b', value: 2 }]: 'a' moved to the main queue
 * ```
 */
export function s3FifoCache<K, V>(options: CacheOptions<K, V>): Cache<K, V> {
  return createCache('s3-fifo', options, s3FifoPolicy)
}
