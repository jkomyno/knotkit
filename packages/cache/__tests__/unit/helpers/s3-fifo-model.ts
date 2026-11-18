import type { CacheEntry, CacheOptions } from 'src'

/**
 * Naive reference implementation of the S3-FIFO cache, used as an oracle for
 * the policy tests.
 *
 * Three plain arrays transcribe the queues, oldest first: `small`, `main`,
 * and `ghost`, which holds keys only. Every step is a linear scan or splice,
 * which is what the slot store exists to avoid, but each one reads as a line
 * of the policy: a new key enters `small` unless it is a ghost, which sends it
 * to `main`; an eviction takes from `small` while `small` weighs at least a
 * tenth of capacity (or `main` has nothing but the key being set), promoting
 * every oldest entry read more than once with its counter cleared, until one
 * leaves; otherwise `main` rotates its oldest entry while it has banked uses,
 * spending one per pass, and evicts the first that has none. The key being set
 * is passed over in `small` and rotated in `main` without spending a use.
 * `ghost` keeps at most as many keys as `main` holds entries, dropping the
 * oldest first.
 *
 * Expiry follows the cache's observable rules: a read that meets an expired
 * entry drops it; an eviction that reaches an expired entry takes it, neither
 * promoting it from `small` nor rotating it in `main`; an expired victim is
 * dropped without being reported and leaves no ghost. It assumes valid input and does not validate.
 */
export interface ReferenceS3FifoCache<K, V> {
  readonly size: number
  readonly totalWeight: number
  readonly get: (key: K) => V | undefined
  readonly peek: (key: K) => V | undefined
  readonly has: (key: K) => boolean
  readonly set: (key: K, value: V) => readonly CacheEntry<K, V>[]
  readonly delete: (key: K) => boolean
  readonly clear: () => void
  readonly deleteExpired: () => number
  /** Every unexpired entry, in no particular order. */
  readonly entries: () => CacheEntry<K, V>[]
}

interface ModelEntry<V> {
  value: V
  weight: number
  expiresAt: number
  hits: number
  queue: 'small' | 'main'
}

/** The key equality `Map` uses: `===`, except that NaN equals itself. */
function sameValueZero(left: unknown, right: unknown): boolean {
  return left === right || (Number.isNaN(left) && Number.isNaN(right))
}

function removeKey<K>(queue: K[], key: K): boolean {
  const index = queue.findIndex((candidate) => sameValueZero(candidate, key))

  if (index === -1) {
    return false
  }

  queue.splice(index, 1)
  return true
}

/** Create an empty {@link ReferenceS3FifoCache}. */
export function referenceS3FifoCache<K, V>(options: CacheOptions<K, V>): ReferenceS3FifoCache<K, V> {
  const { capacity, weigh, timeToLive, clock } = options
  const byKey = new Map<K, ModelEntry<V>>()
  let small: K[] = []
  let main: K[] = []
  let ghost: K[] = []

  const now = (): number => (clock === undefined ? 0 : clock())
  const isExpired = (entry: ModelEntry<V>, at: number): boolean => timeToLive !== undefined && at >= entry.expiresAt
  const weightOf = (queue: readonly K[]): number => {
    let total = 0
    for (const key of queue) {
      total += byKey.get(key)!.weight
    }
    return total
  }
  const trimGhosts = (): void => {
    while (ghost.length > main.length) {
      ghost.shift()
    }
  }

  /** Remove a key from whichever queue holds it. */
  const unlink = (key: K, entry: ModelEntry<V>): void => {
    byKey.delete(key)

    if (entry.queue === 'small') {
      removeKey(small, key)
    } else {
      removeKey(main, key)
      trimGhosts()
    }
  }

  /** The unexpired entry under the key, dropping it when it has expired. */
  const live = (key: K): ModelEntry<V> | undefined => {
    const entry = byKey.get(key)

    if (entry !== undefined && isExpired(entry, now())) {
      unlink(key, entry)
      return undefined
    }

    return entry
  }

  /** Promote from `small` until an entry leaves it; undefined when `small` runs out. */
  const evictSmall = (protect: K, at: number): K | undefined => {
    for (;;) {
      const key = small.find((candidate) => !sameValueZero(candidate, protect))

      if (key === undefined) {
        return undefined
      }

      removeKey(small, key)
      const entry = byKey.get(key)!

      if (entry.hits <= 1 || isExpired(entry, at)) {
        return key
      }

      entry.hits = 0
      entry.queue = 'main'
      main.push(key)
    }
  }

  const evictMain = (protect: K, at: number): K => {
    for (;;) {
      const key = main.shift()!
      const entry = byKey.get(key)!

      if (!sameValueZero(key, protect) && (entry.hits === 0 || isExpired(entry, at))) {
        trimGhosts()
        return key
      }

      main.push(key)
      if (!sameValueZero(key, protect)) {
        entry.hits -= 1
      }
    }
  }

  const evict = (protect: K, at: number): K => {
    const mainHasOther = main.some((key) => !sameValueZero(key, protect))

    if (weightOf(small) >= capacity * 0.1 || !mainHasOther) {
      const victim = evictSmall(protect, at)

      if (victim !== undefined) {
        return victim
      }
    }

    return evictMain(protect, at)
  }

  return {
    get size() {
      return byKey.size
    },
    get totalWeight() {
      return weightOf(small) + weightOf(main)
    },
    get: (key) => {
      const entry = live(key)

      if (entry === undefined) {
        return undefined
      }

      entry.hits = Math.min(entry.hits + 1, 3)
      return entry.value
    },
    peek: (key) => live(key)?.value,
    has: (key) => live(key) !== undefined,
    set: (key, value) => {
      const weight = weigh === undefined ? 1 : weigh(key, value)
      const at = now()
      const previous = live(key)
      const evicted: CacheEntry<K, V>[] = []
      let total = weightOf(small) + weightOf(main)

      while (byKey.size > (previous === undefined ? 0 : 1) && total - (previous?.weight ?? 0) + weight > capacity) {
        const victimKey = evict(key, at)
        const victim = byKey.get(victimKey)!
        byKey.delete(victimKey)
        total -= victim.weight

        if (isExpired(victim, at)) {
          continue
        }

        evicted.push({ key: victimKey, value: victim.value })

        if (victim.queue === 'small' && main.length > 0) {
          ghost.push(victimKey)
          trimGhosts()
        }
      }

      const expiresAt = at + (timeToLive ?? 0)

      if (previous !== undefined) {
        previous.value = value
        previous.weight = weight
        previous.expiresAt = expiresAt
        previous.hits = Math.min(previous.hits + 1, 3)
      } else if (removeKey(ghost, key)) {
        byKey.set(key, { value, weight, expiresAt, hits: 0, queue: 'main' })
        main.push(key)
      } else {
        byKey.set(key, { value, weight, expiresAt, hits: 0, queue: 'small' })
        small.push(key)
      }

      return evicted
    },
    delete: (key) => {
      const entry = byKey.get(key)

      if (entry === undefined) {
        return false
      }

      unlink(key, entry)
      return !isExpired(entry, now())
    },
    clear: () => {
      byKey.clear()
      small = []
      main = []
      ghost = []
    },
    deleteExpired: () => {
      const at = now()
      let removed = 0

      for (const [key, entry] of byKey) {
        if (isExpired(entry, at)) {
          unlink(key, entry)
          removed += 1
        }
      }

      return removed
    },
    entries: () => {
      const at = now()
      return [...byKey]
        .filter(([, entry]) => !isExpired(entry, at))
        .map(([key, entry]) => ({ key, value: entry.value }))
    },
  }
}
