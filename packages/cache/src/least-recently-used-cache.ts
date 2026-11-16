import type { Cache, CacheOptions } from './cache'
import { type CachePolicy, createCache } from './internal/kernel'
import type { SlotStore } from './internal/slot-store'

function leastRecentlyUsedPolicy<K, V>(store: SlotStore<K, V>): CachePolicy {
  // Head is the most recently used entry; the tail is the next victim.
  const order = store.createList()
  const touch = (slot: number): void => {
    order.remove(slot)
    order.pushHead(slot)
  }

  return Object.freeze({
    attach: (slot: number) => order.pushHead(slot),
    hit: touch,
    replace: touch,
    // The tail is the only candidate, so an expired tail needs no special case.
    evict: (protect: number) => {
      const victim = order.tail === protect ? order.previous(protect) : order.tail
      order.remove(victim)
      return victim
    },
    detach: (slot: number) => order.remove(slot),
    clear: () => order.clear(),
  })
}

/**
 * Create a {@link Cache} that evicts the entry used least recently.
 *
 * Choose it when a key read recently is likely to be read again soon and the
 * traffic has no long one-pass scans: a scan of keys never read again pushes
 * every older entry out. `get` and a `set` of a key already held count as
 * uses; `peek` and `has` do not.
 *
 * `get`, `peek`, `has`, `delete`, and `set` run in O(1) average time, plus
 * O(1) per entry `set` evicts. Iteration is O(n) over every slot allocated
 * since the last `clear`.
 *
 * @throws {CacheInvalidInputError} With `INVALID_CAPACITY` when `capacity` is
 * not a positive safe integer (or, with `weigh`, not a positive finite
 * number), `MISSING_CLOCK` when `timeToLive` comes without `clock`, or
 * `INVALID_TIME_TO_LIVE` when `timeToLive` is not a positive finite number.
 *
 * @example
 * ```ts
 * const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
 * cache.set('a', 1)
 * cache.set('b', 2)
 * cache.get('a')
 * cache.set('c', 3) // [{ key: 'b', value: 2 }]
 * ```
 */
export function leastRecentlyUsedCache<K, V>(options: CacheOptions<K, V>): Cache<K, V> {
  return createCache('least-recently-used', options, leastRecentlyUsedPolicy)
}
