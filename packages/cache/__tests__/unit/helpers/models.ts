import type { CacheEntry, CacheOptions } from '../../../src'

export interface ReferenceLeastRecentlyUsedCache<K, V> {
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

interface ModelEntry<V> {
  readonly value: V
  readonly weight: number
  readonly expiresAt: number
}

function sameValueZero(left: unknown, right: unknown): boolean {
  return left === right || (Number.isNaN(left) && Number.isNaN(right))
}

export function referenceLeastRecentlyUsedCache<K, V>(
  options: CacheOptions<K, V>,
): ReferenceLeastRecentlyUsedCache<K, V> {
  const { capacity, weigh, timeToLive, clock } = options
  const byRecency = new Map<K, ModelEntry<V>>()
  const now = (): number => (clock === undefined ? 0 : clock())
  const isExpired = (entry: ModelEntry<V>, at: number): boolean => timeToLive !== undefined && at >= entry.expiresAt
  const totalWeight = (): number => {
    let total = 0

    for (const entry of byRecency.values()) {
      total += entry.weight
    }

    return total
  }
  const live = (key: K): ModelEntry<V> | undefined => {
    const entry = byRecency.get(key)

    if (entry !== undefined && isExpired(entry, now())) {
      byRecency.delete(key)
      return undefined
    }

    return entry
  }

  return {
    get size() {
      return byRecency.size
    },
    get totalWeight() {
      return totalWeight()
    },
    get: (key) => {
      const entry = live(key)

      if (entry === undefined) {
        return undefined
      }

      byRecency.delete(key)
      byRecency.set(key, entry)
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
        const [victimKey, victim] = [...byRecency].find(([candidate]) => !sameValueZero(candidate, key))!

        byRecency.delete(victimKey)

        if (!isExpired(victim, at)) {
          evicted.push({ key: victimKey, value: victim.value })
        }
      }

      byRecency.delete(key)
      byRecency.set(key, { value, weight, expiresAt: at + (timeToLive ?? 0) })
      return evicted
    },
    delete: (key) => {
      const entry = byRecency.get(key)

      if (entry === undefined) {
        return false
      }

      byRecency.delete(key)
      return !isExpired(entry, now())
    },
    clear: () => byRecency.clear(),
    deleteExpired: () => {
      const at = now()

      let removed = 0

      for (const [key, entry] of byRecency) {
        if (isExpired(entry, at)) {
          byRecency.delete(key)
          removed += 1
        }
      }

      return removed
    },
    entries: () => {
      const at = now()

      return [...byRecency]
        .filter(([, entry]) => !isExpired(entry, at))
        .map(([key, entry]) => ({ key, value: entry.value }))
    },
  }
}
