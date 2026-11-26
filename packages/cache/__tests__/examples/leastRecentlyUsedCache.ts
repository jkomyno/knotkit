import { leastRecentlyUsedCache } from 'knotkit/cache'
import { scriptedClock } from 'knotkit/testing'

/** Evict the least recently used key, and expire entries on a clock the caller injects. */
export default function example(): unknown[] {
  const time = scriptedClock()
  const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 1_000, clock: time.clock })

  cache.set('a', 1)
  cache.set('b', 2)
  cache.get('a')
  const evicted = cache.set('c', 3)

  time.advance(1_000)
  return [evicted, cache.get('a') ?? null]
}
