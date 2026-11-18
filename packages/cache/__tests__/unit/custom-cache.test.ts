import { describe, expect, it } from 'vitest'
import { type Cache, type CacheEntry, type CacheEvictionPolicy, CacheInvalidInputError, customCache } from 'src'
import { captureError, invalidInput, manualClock, weighValue } from './helpers/harness'
import { leastRecentlyUsedPolicy, recordingPolicy } from './helpers/policies'

/** The least-frequently-used policy the README shows, ties going to the oldest key. */
function leastFrequentlyUsed<K>(): CacheEvictionPolicy<K> {
  const reads = new Map<K, number>()

  return {
    added: (key) => void reads.set(key, 0),
    used: (key) => void reads.set(key, (reads.get(key) ?? 0) + 1),
    deleted: (key) => void reads.delete(key),
    chooseVictim: ({ protectedKey, isExpired }) => {
      let victim: K | undefined
      let fewest = Number.POSITIVE_INFINITY

      for (const [key, count] of reads) {
        if (key === protectedKey) {
          continue
        }
        if (isExpired(key)) {
          return key
        }
        if (count < fewest) {
          ;[victim, fewest] = [key, count]
        }
      }

      return victim!
    },
    clear: () => reads.clear(),
  }
}

const byKey = (left: CacheEntry<string, number>, right: CacheEntry<string, number>): number =>
  left.key.localeCompare(right.key)

/** Everything a caller can observe without touching the policy. */
function observe(cache: Cache<string, number>): unknown {
  return { size: cache.size, totalWeight: cache.totalWeight, entries: [...cache.entries()].toSorted(byKey) }
}

describe('customCache', () => {
  it('reports kind custom', () => {
    expect(customCache({ capacity: 1, policy: leastRecentlyUsedPolicy }).kind).toBe('custom')
  })

  it('rejects invalid options before it calls the policy factory', () => {
    const recording = recordingPolicy()

    expect(() => customCache({ capacity: 0, policy: recording.policy })).toThrowError(invalidInput('INVALID_CAPACITY'))
    expect(recording.capacities).toEqual([])
  })

  it('calls the policy factory once per cache, with the validated capacity', () => {
    const recording = recordingPolicy()
    const cache = customCache<string, number>({ capacity: 2.5, weigh: weighValue, policy: recording.policy })
    cache.set('a', 1)
    cache.set('b', 1)
    cache.set('c', 1)

    expect(recording.capacities).toEqual([2.5])
  })

  it('evicts the key its policy chooses and reports it, as a built-in policy does', () => {
    const cache = customCache<string, number>({ capacity: 2, policy: leastRecentlyUsedPolicy })
    cache.set('a', 1)
    cache.set('b', 2)
    cache.get('a')

    expect(cache.set('c', 3)).toEqual([{ key: 'b', value: 2 }])
    expect(observe(cache)).toEqual({
      size: 2,
      totalWeight: 2,
      entries: [
        { key: 'a', value: 1 },
        { key: 'c', value: 3 },
      ],
    })
  })

  it('evicts the key read fewest times under the least-frequently-used policy the README shows', () => {
    const cache = customCache<string, number>({ capacity: 2, policy: leastFrequentlyUsed })
    cache.set('a', 1)
    cache.set('b', 2)
    cache.get('a')
    cache.get('a')
    cache.get('b')

    expect(cache.set('c', 3)).toEqual([{ key: 'b', value: 2 }])
    expect(cache.set('d', 4)).toEqual([{ key: 'c', value: 3 }])
  })

  describe('policy callbacks', () => {
    it('reports a new key as added and a get as used', () => {
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 4, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.get('a')
      cache.get('missing')

      expect(recording.events).toEqual(['added a', 'added b', 'used a'])
    })

    it('reports a replacement as used, not added', () => {
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 4, policy: recording.policy })
      cache.set('a', 1)
      cache.set('a', 2)

      expect(recording.events).toEqual(['added a', 'used a'])
    })

    it('asks for a victim, reports it deleted, then adds the new key', () => {
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      recording.events.length = 0

      expect(cache.set('c', 3)).toEqual([{ key: 'a', value: 1 }])
      expect(recording.events).toEqual(['chooseVictim undefined', 'deleted a', 'added c'])
    })

    it('passes the key being replaced as protectedKey, once per victim, and reports the replacement last', () => {
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 10, weigh: weighValue, policy: recording.policy })
      cache.set('a', 3)
      cache.set('b', 3)
      cache.set('c', 3)
      recording.events.length = 0

      expect(cache.set('a', 8)).toEqual([
        { key: 'b', value: 3 },
        { key: 'c', value: 3 },
      ])
      expect(recording.events).toEqual(['chooseVictim a', 'deleted b', 'chooseVictim a', 'deleted c', 'used a'])
    })

    it('reports delete as deleted, and calls nothing for an absent key', () => {
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)

      expect(cache.delete('a')).toBe(true)
      expect(cache.delete('a')).toBe(false)
      expect(recording.events).toEqual(['added a', 'deleted a'])
    })

    it('reports an expired entry as deleted when get or deleteExpired drops it', () => {
      const { clock, setTime } = manualClock(0)
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 4, timeToLive: 100, clock, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('c', 3)
      setTime(100)
      recording.events.length = 0

      expect(cache.get('a')).toBeUndefined()
      expect(cache.deleteExpired()).toBe(2)
      expect(recording.events).toEqual(['deleted a', 'deleted b', 'deleted c'])
    })

    it('reports an expired victim as deleted without returning it from set', () => {
      const { clock, setTime } = manualClock(0)
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 2, timeToLive: 100, clock, policy: recording.policy })
      cache.set('a', 1)
      setTime(50)
      cache.set('b', 2)
      setTime(100)
      recording.events.length = 0

      expect(cache.set('c', 3)).toEqual([])
      expect(recording.events).toEqual(['chooseVictim undefined', 'deleted a', 'added c'])
      expect(cache.size).toBe(2)
    })

    it('tells chooseVictim which resident keys have expired by the clock reading of the set', () => {
      const { clock, setTime } = manualClock(0)
      const seen: boolean[][] = []
      const recording = recordingPolicy({
        chooseVictim: ({ isExpired }) => {
          seen.push([isExpired('a'), isExpired('b'), isExpired('absent')])
          return 'b'
        },
      })
      const cache = customCache<string, number>({ capacity: 2, timeToLive: 100, clock, policy: recording.policy })
      cache.set('a', 1)
      setTime(50)
      cache.set('b', 2)
      setTime(100)

      expect(cache.set('c', 3)).toEqual([{ key: 'b', value: 2 }])
      expect(seen).toEqual([[true, false, false]])
    })

    it('reports the expired entry of the key being set as deleted before it adds the key again', () => {
      const { clock, setTime } = manualClock(0)
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 2, timeToLive: 100, clock, policy: recording.policy })
      cache.set('a', 1)
      setTime(100)
      recording.events.length = 0

      cache.set('a', 2)

      expect(recording.events).toEqual(['deleted a', 'added a'])
      expect(cache.get('a')).toBe(2)
    })

    it('calls clear on clear and reports nothing per key', () => {
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      recording.events.length = 0
      cache.clear()

      expect(recording.events).toEqual(['clear'])
      expect(cache.size).toBe(0)
    })

    it('clears a cache whose policy has no clear', () => {
      const { clear: _clear, ...withoutClear } = leastRecentlyUsedPolicy<string>(1)
      const cache = customCache<string, number>({ capacity: 2, policy: () => withoutClear })
      cache.set('a', 1)
      cache.clear()

      expect(cache.size).toBe(0)
      expect(cache.has('a')).toBe(false)
    })
  })

  describe('peek and has', () => {
    it('never call the policy for a resident or an absent key', () => {
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      recording.events.length = 0

      expect(cache.peek('a')).toBe(1)
      expect(cache.has('a')).toBe(true)
      expect(cache.peek('b')).toBeUndefined()
      expect(cache.has('b')).toBe(false)
      expect(recording.events).toEqual([])
    })

    it('report only deleted when they drop an expired entry, never a use', () => {
      const { clock, setTime } = manualClock(0)
      const recording = recordingPolicy()
      const cache = customCache<string, number>({ capacity: 2, timeToLive: 100, clock, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      setTime(100)
      recording.events.length = 0

      expect(cache.peek('a')).toBeUndefined()
      expect(cache.has('b')).toBe(false)
      expect(recording.events).toEqual(['deleted a', 'deleted b'])
    })
  })

  describe('chooseVictim validation', () => {
    it('throws INVALID_VICTIM for a key the cache does not hold and leaves the cache unchanged', () => {
      const recording = recordingPolicy({ chooseVictim: () => 'absent' })
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      const before = observe(cache)
      recording.events.length = 0

      const error = captureError(() => cache.set('c', 3))

      expect(error).toBeInstanceOf(CacheInvalidInputError)
      expect(error).toEqual(invalidInput('INVALID_VICTIM'))
      expect(observe(cache)).toEqual(before)
      expect(recording.events).toEqual(['chooseVictim undefined'])
    })

    it('throws INVALID_VICTIM for the key being set and leaves the cache unchanged', () => {
      const recording = recordingPolicy({ chooseVictim: ({ protectedKey }) => protectedKey ?? 'unreachable' })
      const cache = customCache<string, number>({ capacity: 10, weigh: weighValue, policy: recording.policy })
      cache.set('a', 4)
      cache.set('b', 4)
      const before = observe(cache)
      recording.events.length = 0

      expect(() => cache.set('a', 8)).toThrowError(invalidInput('INVALID_VICTIM'))
      expect(observe(cache)).toEqual(before)
      expect(recording.events).toEqual(['chooseVictim a'])
    })

    it('throws INVALID_VICTIM for a key it held once but has since evicted', () => {
      let victim = 'a'
      const recording = recordingPolicy({ chooseVictim: () => victim })
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('c', 3)
      const before = observe(cache)

      expect(() => cache.set('d', 4)).toThrowError(invalidInput('INVALID_VICTIM'))
      expect(observe(cache)).toEqual(before)
      victim = 'b'
      expect(cache.set('d', 4)).toEqual([{ key: 'b', value: 2 }])
    })

    it('propagates an error thrown by chooseVictim and leaves the cache unchanged', () => {
      const failure = new Error('chooseVictim failed')
      const recording = recordingPolicy({
        chooseVictim: () => {
          throw failure
        },
      })
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      const before = observe(cache)

      expect(captureError(() => cache.set('c', 3))).toBe(failure)
      expect(observe(cache)).toEqual(before)
    })
  })

  describe('reentrancy', () => {
    type Operation = (cache: Cache<string, number>) => unknown

    const operations: readonly (readonly [string, Operation])[] = [
      ['get', (cache) => cache.get('a')],
      ['peek', (cache) => cache.peek('a')],
      ['has', (cache) => cache.has('a')],
      ['set', (cache) => cache.set('z', 26)],
      ['delete', (cache) => cache.delete('a')],
      ['deleteExpired', (cache) => cache.deleteExpired()],
      ['clear', (cache) => cache.clear()],
      ['keys', (cache) => [...cache.keys()]],
      ['values', (cache) => [...cache.values()]],
      ['entries', (cache) => [...cache.entries()]],
    ]

    it.each(operations)('throws REENTRANT_POLICY when a callback calls %s, and recovers after', (_name, operate) => {
      let reenter = true
      let cache: Cache<string, number> | undefined
      const recording = recordingPolicy({
        used: () => {
          if (reenter && cache !== undefined) {
            operate(cache)
          }
        },
      })
      cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      const before = observe(cache)

      expect(() => cache.get('a')).toThrowError(invalidInput('REENTRANT_POLICY'))
      expect(observe(cache)).toEqual(before)
      reenter = false
      expect(cache.get('a')).toBe(1)
    })

    it('throws REENTRANT_POLICY from an iteration step taken inside a callback', () => {
      let walk: Iterator<string> | undefined
      const recording = recordingPolicy({
        used: () => {
          walk?.next()
        },
      })
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      walk = cache.keys()

      expect(() => cache.get('a')).toThrowError(invalidInput('REENTRANT_POLICY'))
    })

    it('throws REENTRANT_POLICY when chooseVictim calls back in, and leaves the cache unchanged', () => {
      let cache: Cache<string, number> | undefined
      const recording = recordingPolicy({
        chooseVictim: ({ protectedKey }) => {
          cache?.peek('a')
          return protectedKey ?? 'a'
        },
      })
      cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)
      cache.set('b', 2)
      const before = observe(cache)

      expect(() => cache.set('c', 3)).toThrowError(invalidInput('REENTRANT_POLICY'))
      expect(observe(cache)).toEqual(before)
    })

    it('lets a callback read size and totalWeight', () => {
      const sizes: number[] = []
      let cache: Cache<string, number> | undefined
      const recording = recordingPolicy({
        added: () => {
          if (cache !== undefined) {
            sizes.push(cache.size, cache.totalWeight)
          }
        },
      })
      cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)

      expect(sizes).toEqual([1, 1])
    })
  })

  describe('a throwing callback', () => {
    it('propagates an error from used after get has found the entry', () => {
      const failure = new Error('used failed')
      const recording = recordingPolicy({
        used: () => {
          throw failure
        },
      })
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)

      expect(captureError(() => cache.get('a'))).toBe(failure)
      expect(cache.peek('a')).toBe(1)
    })

    it('propagates an error from added after the entry is stored and counted', () => {
      const failure = new Error('added failed')
      const recording = recordingPolicy({
        added: () => {
          throw failure
        },
      })
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })

      expect(captureError(() => cache.set('a', 1))).toBe(failure)
      expect(observe(cache)).toEqual({ size: 1, totalWeight: 1, entries: [{ key: 'a', value: 1 }] })
    })

    it('keeps the entry when deleted throws during a delete', () => {
      const failure = new Error('deleted failed')
      const recording = recordingPolicy({
        deleted: () => {
          throw failure
        },
      })
      const cache = customCache<string, number>({ capacity: 2, policy: recording.policy })
      cache.set('a', 1)

      expect(captureError(() => cache.delete('a'))).toBe(failure)
      expect(observe(cache)).toEqual({ size: 1, totalWeight: 1, entries: [{ key: 'a', value: 1 }] })
    })
  })
})
