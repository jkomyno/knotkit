import { sieveCache } from 'knotkit/cache'

/** `set` returns what it evicted to make room; a key read since the last sweep survives. */
export default function example(): unknown[] {
  const cache = sieveCache<string, number>({ capacity: 2 })

  cache.set('a', 1)
  cache.set('b', 2)
  cache.get('a')
  const evicted = cache.set('c', 3)

  return [evicted, cache.has('a'), cache.has('b')]
}
