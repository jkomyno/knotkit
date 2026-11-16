import { describe, expect, it } from 'vitest'
import type { CacheEntry } from 'src'
import { sieveCache } from 'src/sieve-cache'
import { manualClock } from './helpers/harness'

/** The keys `set` reported as evicted. */
const keysOf = (evicted: readonly CacheEntry<string, number>[]): string[] => evicted.map((entry) => entry.key)

describe('sieveCache', () => {
  it('reports its policy as its kind', () => {
    expect(sieveCache({ capacity: 1 }).kind).toBe('sieve')
  })

  describe('eviction', () => {
    it('lets a visited entry survive one hand pass, then evicts it once the hand wraps from head to tail', () => {
      const cache = sieveCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.get('a')

      // The hand starts at the tail, clears a's visited bit, and evicts b,
      // which was the head, so the hand walks off the head.
      expect(cache.set('c', 3)).toEqual([{ key: 'b', value: 2 }])
      // The hand wraps to the tail, where a now sits unvisited.
      expect(cache.set('d', 4)).toEqual([{ key: 'a', value: 1 }])
      expect([...cache.keys()].toSorted()).toEqual(['c', 'd'])
    })

    it('keeps the hand where it stopped instead of restarting at the tail', () => {
      const cache = sieveCache<string, number>({ capacity: 3 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('c', 3)
      cache.get('a')

      expect(keysOf(cache.set('d', 4))).toEqual(['b'])
      // A hand restarted at the tail would take a, unvisited since the last pass.
      expect(keysOf(cache.set('e', 5))).toEqual(['c'])
      expect(keysOf(cache.set('f', 6))).toEqual(['d'])
      expect(cache.has('a')).toBe(true)
    })

    it('does not count peek or has as a use', () => {
      const cache = sieveCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.peek('a')
      cache.has('a')

      expect(keysOf(cache.set('c', 3))).toEqual(['a'])
    })

    it('evicts the tail after the hand wraps when every resident entry is visited, and keeps the new key', () => {
      const cache = sieveCache<string, number>({ capacity: 3 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('c', 3)
      for (const key of ['a', 'b', 'c']) cache.get(key)

      expect(keysOf(cache.set('d', 4))).toEqual(['a'])
      expect(cache.get('d')).toBe(4)
      expect(cache.size).toBe(3)
      // The hand rests just before a, on b, whose bit the first pass cleared.
      expect(keysOf(cache.set('e', 5))).toEqual(['b'])
    })

    it('moves the hand to the next entry toward the head when the entry under it is deleted', () => {
      const cache = sieveCache<string, number>({ capacity: 4 })
      for (const key of ['a', 'b', 'c', 'd']) cache.set(key, 0)
      cache.get('a')
      cache.get('c')

      // The hand clears a, evicts b, and rests on c: queue e d c a, tail last.
      expect(keysOf(cache.set('e', 0))).toEqual(['b'])
      expect(cache.delete('c')).toBe(true)
      expect(cache.set('f', 0)).toEqual([])

      // Resting on d neither skips it (evicting e) nor restarts at the tail (evicting a).
      expect(keysOf(cache.set('g', 0))).toEqual(['d'])
      expect(keysOf(cache.set('h', 0))).toEqual(['e'])
    })

    it('wraps to the tail when the entry under the hand was the head and is deleted', () => {
      const cache = sieveCache<string, number>({ capacity: 3 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('c', 3)
      cache.get('a')
      cache.get('b')

      // The hand clears a and b, evicts c at the head, and walks off the head.
      expect(keysOf(cache.set('d', 4))).toEqual(['c'])
      cache.get('d')
      expect(cache.delete('d')).toBe(true)
      cache.set('e', 5)

      expect(keysOf(cache.set('f', 6))).toEqual(['a'])
    })

    it('never evicts the key being set, even when the hand rests on it', () => {
      const cache = sieveCache<string, number>({ capacity: 10, weigh: (_key, value) => value })
      cache.set('a', 3)
      cache.set('b', 3)
      cache.set('c', 3)

      expect(cache.set('a', 8)).toEqual([
        { key: 'b', value: 3 },
        { key: 'c', value: 3 },
      ])
      expect(cache.get('a')).toBe(8)
      expect(cache.totalWeight).toBe(8)
    })

    it('counts a replacement as a use', () => {
      const cache = sieveCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('a', 10)

      expect(keysOf(cache.set('c', 3))).toEqual(['b'])
      expect(cache.get('a')).toBe(10)
    })

    it('loses a hot set that fills most of capacity and is not read again during a one-pass scan', () => {
      const cache = sieveCache<string, number>({ capacity: 4 })
      const hot = ['hot-1', 'hot-2', 'hot-3']
      for (const key of hot) cache.set(key, 0)
      for (const key of hot) cache.get(key)

      // The first pass clears every hot bit, evicts the lone scanned key at the
      // head, and wraps; the next passes take the hot keys from the tail.
      for (let scanned = 0; scanned < 8; scanned += 1) cache.set(`scan-${scanned}`, scanned)

      expect(hot.filter((key) => cache.has(key))).toEqual([])
    })
  })

  it('drops an expired entry under the hand without reporting it', () => {
    const { clock, setTime } = manualClock(0)
    const cache = sieveCache<string, number>({ capacity: 2, timeToLive: 100, clock })
    cache.set('a', 1)
    setTime(50)
    cache.set('b', 2)
    setTime(100)

    expect(cache.set('c', 3)).toEqual([])
    expect(cache.get('b')).toBe(2)
    expect(cache.size).toBe(2)
  })

  it('drops an expired entry the hand reaches before a live one, even when it was visited', () => {
    const { clock, setTime } = manualClock(0)
    const cache = sieveCache<string, number>({ capacity: 2, timeToLive: 100, clock })
    cache.set('a', 1)
    cache.get('a')
    setTime(50)
    cache.set('b', 2)
    setTime(100)

    // The hand starts on a, visited but expired: a live policy order would
    // clear its bit and evict b instead.
    expect(cache.set('c', 3)).toEqual([])
    expect(cache.get('b')).toBe(2)
    expect(cache.get('c')).toBe(3)
  })

  it('forgets the hand on clear', () => {
    const cache = sieveCache<string, number>({ capacity: 2 })
    cache.set('a', 1)
    cache.set('b', 2)
    cache.get('a')
    cache.set('c', 3)
    cache.clear()

    cache.set('x', 1)
    cache.set('y', 2)
    expect(keysOf(cache.set('z', 3))).toEqual(['x'])
  })
})
