import { s3FifoCache } from 'knotkit/cache'

/**
 * A one-pass scan of fresh keys evicts itself and leaves `hot` resident: a key
 * read twice while on probation moves to the main queue, and a scan key never is.
 */
export default function example(): { evicted: string[]; hotResident: boolean } {
  const cache = s3FifoCache<string, number>({ capacity: 4 })

  cache.set('hot', 0)
  cache.get('hot')
  cache.get('hot')
  const evicted: string[] = []

  for (const key of ['s1', 's2', 's3', 's4', 's5', 's6']) {
    for (const entry of cache.set(key, 0)) {
      evicted.push(entry.key)
    }
  }

  return { evicted, hotResident: cache.has('hot') }
}
