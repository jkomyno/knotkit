import type { CacheEvictionPolicy, CacheVictimContext } from 'src'

/** A {@link CacheEvictionPolicy} that also reports the keys it believes the cache holds. */
export interface InspectablePolicy<K> extends CacheEvictionPolicy<K> {
  /** Every key the policy tracks, least recently used first. */
  readonly tracked: () => K[]
}

/**
 * Least-recently-used eviction written against the public policy contract,
 * as a caller outside the package would write it.
 *
 * A `Map` iterates in insertion order, so deleting and reinserting a key on
 * every use keeps the least recently used key first, and the victim is the
 * first key that is not the one being set. Run through `customCache`, it must
 * behave exactly like the reference model, which is what proves the adapter.
 */
export function leastRecentlyUsedPolicy<K>(_capacity: number): InspectablePolicy<K> {
  const order = new Map<K, true>()

  return {
    added: (key) => {
      order.set(key, true)
    },
    used: (key) => {
      order.delete(key)
      order.set(key, true)
    },
    deleted: (key) => {
      order.delete(key)
    },
    chooseVictim: ({ protectedKey }: CacheVictimContext<K>) => {
      for (const key of order.keys()) {
        if (key !== protectedKey) {
          return key
        }
      }

      throw new Error('chooseVictim was called with no candidate besides the protected key')
    },
    clear: () => order.clear(),
    tracked: () => [...order.keys()],
  }
}

/** A policy that logs every callback the cache makes, in order, while evicting least recently used. */
export interface RecordingPolicy {
  /** Pass as the `policy` option. */
  readonly policy: (capacity: number) => CacheEvictionPolicy<string>
  /** Every callback so far, as `'added a'`, `'used a'`, `'deleted a'`, `'chooseVictim a'`, or `'clear'`. */
  readonly events: string[]
  /** Every capacity the factory was called with. */
  readonly capacities: number[]
}

/** Create a {@link RecordingPolicy}; `overrides` replaces individual callbacks after the log entry is written. */
export function recordingPolicy(overrides: Partial<CacheEvictionPolicy<string>> = {}): RecordingPolicy {
  const events: string[] = []
  const capacities: number[] = []

  return {
    events,
    capacities,
    policy: (capacity) => {
      capacities.push(capacity)
      const inner = leastRecentlyUsedPolicy<string>(capacity)
      const pick = <T extends keyof CacheEvictionPolicy<string>>(name: T): CacheEvictionPolicy<string>[T] =>
        overrides[name] ?? inner[name]

      return {
        added: (key) => {
          events.push(`added ${key}`)
          pick('added')(key)
        },
        used: (key) => {
          events.push(`used ${key}`)
          pick('used')(key)
        },
        deleted: (key) => {
          events.push(`deleted ${key}`)
          pick('deleted')(key)
        },
        chooseVictim: (context) => {
          events.push(`chooseVictim ${String(context.protectedKey)}`)
          return pick('chooseVictim')(context)
        },
        clear: () => {
          events.push('clear')
          pick('clear')?.()
        },
      }
    },
  }
}
