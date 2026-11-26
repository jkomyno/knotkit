import type { CacheEntry, CacheOptions } from '../../../src'

/** Transcribes the eviction listing of the NSDI '24 SIEVE paper. */
export interface ReferenceSieveCache<K, V> {
  readonly size: number
  readonly totalWeight: number
  readonly get: (key: K) => V | undefined
  readonly peek: (key: K) => V | undefined
  readonly has: (key: K) => boolean
  readonly set: (key: K, value: V) => readonly CacheEntry<K, V>[]
  readonly delete: (key: K) => boolean
  readonly clear: () => void
  readonly deleteExpired: () => number
  readonly entries: () => CacheEntry<K, V>[]
}

interface ModelEntry<K, V> {
  readonly key: K
  value: V
  weight: number
  expiresAt: number
  visited: boolean
}

export function referenceSieveCache<K, V>(options: CacheOptions<K, V>): ReferenceSieveCache<K, V> {
  const { capacity, weigh, timeToLive, clock } = options

  let queue: ModelEntry<K, V>[] = []
  let hand: ModelEntry<K, V> | undefined

  const now = (): number => (clock === undefined ? 0 : clock())
  const isExpired = (entry: ModelEntry<K, V>, at: number): boolean => timeToLive !== undefined && at >= entry.expiresAt
  const totalWeight = (): number => queue.reduce((total, entry) => total + entry.weight, 0)
  const find = (key: K): ModelEntry<K, V> | undefined =>
    queue.find((entry) => Object.is(entry.key, key) || entry.key === key)
  const before = (entry: ModelEntry<K, V>): ModelEntry<K, V> | undefined => queue[queue.indexOf(entry) - 1]
  const remove = (entry: ModelEntry<K, V>): void => {
    if (hand === entry) {
      hand = before(entry)
    }

    queue = queue.filter((candidate) => candidate !== entry)
  }
  const live = (key: K): ModelEntry<K, V> | undefined => {
    const entry = find(key)

    if (entry !== undefined && isExpired(entry, now())) {
      remove(entry)
      return undefined
    }

    return entry
  }
  const evict = (protect: ModelEntry<K, V> | undefined, at: number): ModelEntry<K, V> => {
    let candidate = hand ?? queue.at(-1)!

    while (candidate === protect || (candidate.visited && !isExpired(candidate, at))) {
      candidate.visited = candidate === protect && candidate.visited
      candidate = before(candidate) ?? queue.at(-1)!
    }

    hand = before(candidate)
    remove(candidate)
    return candidate
  }

  return {
    get size() {
      return queue.length
    },
    get totalWeight() {
      return totalWeight()
    },
    get: (key) => {
      const entry = live(key)

      if (entry === undefined) {
        return undefined
      }

      entry.visited = true
      return entry.value
    },
    peek: (key) => live(key)?.value,
    has: (key) => live(key) !== undefined,
    set: (key, value) => {
      const weight = weigh === undefined ? 1 : weigh(key, value)
      const at = now()
      const previous = live(key)
      const previousWeight = previous === undefined ? 0 : previous.weight
      const evicted: CacheEntry<K, V>[] = []

      while (totalWeight() - previousWeight + weight > capacity) {
        const victim = evict(previous, at)

        if (!isExpired(victim, at)) {
          evicted.push({ key: victim.key, value: victim.value })
        }
      }

      const expiresAt = at + (timeToLive ?? 0)

      if (previous === undefined) {
        queue.unshift({ key, value, weight, expiresAt, visited: false })
      } else {
        Object.assign(previous, { value, weight, expiresAt, visited: true })
      }

      return evicted
    },
    delete: (key) => {
      const entry = find(key)

      if (entry === undefined) {
        return false
      }

      remove(entry)
      return !isExpired(entry, now())
    },
    clear: () => {
      queue = []
      hand = undefined
    },
    deleteExpired: () => {
      const at = now()
      const expired = queue.filter((entry) => isExpired(entry, at))

      for (const entry of expired) {
        remove(entry)
      }

      return expired.length
    },
    entries: () => {
      const at = now()

      return queue.filter((entry) => !isExpired(entry, at)).map(({ key, value }) => ({ key, value }))
    },
  }
}
