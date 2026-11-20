import type { CacheEvictionPolicy, CacheVictimContext } from '../../../src'

export interface InspectablePolicy<K> extends CacheEvictionPolicy<K> {
  readonly tracked: () => K[]
}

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

export interface RecordingPolicy {
  readonly policy: (capacity: number) => CacheEvictionPolicy<string>
  readonly events: string[]
  readonly capacities: number[]
}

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
