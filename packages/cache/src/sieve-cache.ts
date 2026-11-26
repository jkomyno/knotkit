import type { Cache, CacheOptions } from './cache'
import { type CachePolicy, createCache } from './internal/kernel'
import type { SlotStore } from './internal/slot-store'

/** The `hits` column value that marks a slot read since the hand last passed it. */
const VISITED = 1

function sievePolicy<K, V>(store: SlotStore<K, V>): CachePolicy {
  // New entries enter at the head. The hand walks from the tail toward the
  // head and wraps back to the tail; 0 means it starts at the tail next time.
  const order = store.createList()

  let hand = 0

  const visit = (slot: number): void => store.setHits(slot, VISITED)
  /** The slot one step toward the head, wrapping from the head to the tail. */
  const step = (slot: number): number => order.previous(slot) || order.tail

  return Object.freeze({
    attach: (slot: number) => order.pushHead(slot),
    hit: visit,
    replace: visit,
    evict: (protect: number, now: number) => {
      let victim = hand === 0 ? order.tail : hand

      // The entry being set is passed over as if visited: its write is a use.
      // An expired entry is taken where the hand finds it, visited or not.
      while (victim === protect || (store.hitsAt(victim) === VISITED && !store.isExpired(victim, now))) {
        if (victim !== protect) {
          store.setHits(victim, 0)
        }

        victim = step(victim)
      }

      hand = order.previous(victim)
      order.remove(victim)
      return victim
    },
    detach: (slot: number) => {
      if (hand === slot) {
        hand = order.previous(slot)
      }

      order.remove(slot)
    },
    clear: () => {
      order.clear()
      hand = 0
    },
  })
}

/**
 * Create a {@link Cache} that evicts with SIEVE (Zhang et al., NSDI '24).
 *
 * Each entry carries a visited bit that `get` sets. A hand walks from the
 * oldest entry toward the newest, clearing set bits, and evicts the first
 * entry whose bit is clear; it stays where it stopped for the next eviction.
 * An entry read since the hand last passed it therefore survives one more
 * pass, and new entries never move older ones.
 *
 * Choose it as the default for skewed traffic, where a minority of keys takes
 * most reads. During a one-pass scan of keys never read again, the hand
 * clears each read entry once and then chases the scanned keys toward the
 * head, evicting them rather than the read entries behind it; but when read
 * entries fill all but one slot, the hand walks off the head, wraps to the
 * tail, and the scan pushes out every entry not read during it.
 * `get` and a `set` of a key already held count as uses; `peek` and `has`
 * do not.
 *
 * `get`, `peek`, `has`, and `delete` run in O(1) average time. `set` runs
 * in O(1) amortized time per entry it evicts: the hand clears each visited
 * bit at most once per set. Iteration is O(n) over every slot allocated
 * since the last `clear`.
 *
 * @throws {CacheInvalidInputError} With `INVALID_CAPACITY` when `capacity` is
 * not a positive safe integer (or, with `weigh`, not a positive finite
 * number), `MISSING_CLOCK` when `timeToLive` comes without `clock`, or
 * `INVALID_TIME_TO_LIVE` when `timeToLive` is not a positive finite number.
 *
 * @example
 * ```ts
 * const cache = sieveCache<string, number>({ capacity: 2 })
 * cache.set('a', 1)
 * cache.set('b', 2)
 * cache.get('a')
 * cache.set('c', 3) // [{ key: 'b', value: 2 }]
 * ```
 */
export function sieveCache<K, V>(options: CacheOptions<K, V>): Cache<K, V> {
  return createCache('sieve', options, sievePolicy)
}
