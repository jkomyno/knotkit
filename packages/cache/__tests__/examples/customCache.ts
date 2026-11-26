import { type CacheEntry, type CacheEvictionPolicy, customCache } from 'knotkit/cache'

/** Evict in insertion order, ignoring reads: first in, first out. */
function firstInFirstOut<K>(): CacheEvictionPolicy<K> {
  const order = new Set<K>()

  return {
    added: (key) => {
      order.add(key)
    },
    used: () => {},
    deleted: (key) => {
      order.delete(key)
    },
    chooseVictim: ({ protectedKey }) => [...order].find((key) => key !== protectedKey)!,
    clear: () => {
      order.clear()
    },
  }
}

/** Plug a caller-written eviction order into the cache; the read of 'a' does not save it. */
export default function example(): readonly CacheEntry<string, number>[] {
  const cache = customCache<string, number>({ capacity: 2, policy: firstInFirstOut })

  cache.set('a', 1)
  cache.set('b', 2)
  cache.get('a')
  return cache.set('c', 3)
}
