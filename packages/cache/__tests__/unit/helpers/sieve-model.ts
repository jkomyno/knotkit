import type { CacheEntry, CacheOptions } from 'src'

/**
 * Naive reference implementation of a SIEVE cache, used as an oracle for the
 * policy tests.
 *
 * It transcribes the eviction listing of the NSDI '24 SIEVE paper over a
 * plain array: `queue[0]` is the head, where new keys enter, and the last
 * element is the tail. The hand names the key it rests on; it moves one index
 * toward the head per step, clearing visited bits, and wraps to the tail when
 * it walks off the head. A miss evicts the first unvisited key the hand
 * reaches and leaves the hand on the key just before it.
 *
 * Beyond the paper, it mirrors the cache's observable contract: weights,
 * expiry (an expired entry is dropped when a read meets it, the hand takes an
 * expired entry as soon as it reaches it, visited or not, and an expired
 * victim is dropped without being reported), the key being set is never
 * chosen as a victim, a replacement counts as a use, and removing the key
 * under the hand moves the hand to the key before it. It assumes valid input
 * and does not validate.
 */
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
  /** Every unexpired entry, head first. */
  readonly entries: () => CacheEntry<K, V>[]
}

interface ModelEntry<K, V> {
  readonly key: K
  value: V
  weight: number
  expiresAt: number
  visited: boolean
}

/** Create an empty {@link ReferenceSieveCache}. */
export function referenceSieveCache<K, V>(options: CacheOptions<K, V>): ReferenceSieveCache<K, V> {
  const { capacity, weigh, timeToLive, clock } = options
  // Head first, tail last.
  let queue: ModelEntry<K, V>[] = []
  let hand: ModelEntry<K, V> | undefined

  const now = (): number => (clock === undefined ? 0 : clock())
  const isExpired = (entry: ModelEntry<K, V>, at: number): boolean => timeToLive !== undefined && at >= entry.expiresAt
  const totalWeight = (): number => queue.reduce((total, entry) => total + entry.weight, 0)
  const find = (key: K): ModelEntry<K, V> | undefined =>
    queue.find((entry) => Object.is(entry.key, key) || entry.key === key)

  /** The entry one step toward the head, or undefined past the head. */
  const before = (entry: ModelEntry<K, V>): ModelEntry<K, V> | undefined => queue[queue.indexOf(entry) - 1]

  const remove = (entry: ModelEntry<K, V>): void => {
    if (hand === entry) {
      hand = before(entry)
    }
    queue = queue.filter((candidate) => candidate !== entry)
  }

  /** The unexpired entry under the key, dropping it when it has expired. */
  const live = (key: K): ModelEntry<K, V> | undefined => {
    const entry = find(key)

    if (entry !== undefined && isExpired(entry, now())) {
      remove(entry)
      return undefined
    }

    return entry
  }

  /**
   * The paper's eviction loop, skipping the key being set as if it were
   * visited, and taking an expired entry where the hand finds it.
   */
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
