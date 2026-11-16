import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Cache, CacheEntry } from 'src'
import { sieveCache } from 'src/sieve-cache'
import { manualClock } from './helpers/harness'
import { type ReferenceSieveCache, referenceSieveCache } from './helpers/sieve-model'

/** One step of a generated operation sequence; `advance` moves the shared clock and touches no cache. */
type Operation =
  | { readonly op: 'get' | 'peek' | 'has' | 'delete'; readonly key: number }
  | { readonly op: 'set'; readonly key: number; readonly value: number }
  | { readonly op: 'advance'; readonly by: number }
  | { readonly op: 'deleteExpired' | 'clear' }

const operationKey = fc.integer({ min: 0, max: 9 })
const operation: fc.Arbitrary<Operation> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({ op: fc.constant('set' as const), key: operationKey, value: fc.integer({ min: 1, max: 6 }) }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      op: fc.constantFrom('get' as const, 'peek' as const, 'has' as const, 'delete' as const),
      key: operationKey,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ op: fc.constant('advance' as const), by: fc.integer({ min: -20, max: 60 }) }),
  },
  { weight: 1, arbitrary: fc.record({ op: fc.constantFrom('deleteExpired' as const, 'clear' as const) }) },
)

/** Run one step against a cache or the model and return what the step returned. */
function apply(target: Cache<number, number> | ReferenceSieveCache<number, number>, step: Operation): unknown {
  switch (step.op) {
    case 'set':
      return target.set(step.key, step.value)
    case 'advance':
      return undefined
    case 'deleteExpired':
      return target.deleteExpired()
    case 'clear':
      return target.clear()
    default:
      return target[step.op](step.key)
  }
}

const byKey = (left: CacheEntry<number, number>, right: CacheEntry<number, number>): number => left.key - right.key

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

  it('agrees with a reference model over random operation sequences', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.array(operation, { maxLength: 80, size: 'max' }),
        (weighed, expiring, operations) => {
          let time = 0
          const options = {
            capacity: weighed ? 12 : 4,
            ...(weighed ? { weigh: (_key: number, value: number) => value } : {}),
            ...(expiring ? { timeToLive: 100, clock: () => time } : {}),
          }
          const cache = sieveCache<number, number>(options)
          const model = referenceSieveCache<number, number>(options)

          for (const step of operations) {
            if (step.op === 'advance') time += step.by

            expect(apply(cache, step)).toEqual(apply(model, step))
            expect(cache.size).toBe(model.size)
            expect(cache.totalWeight).toBe(model.totalWeight)
            expect([...cache.entries()].toSorted(byKey)).toEqual(model.entries().toSorted(byKey))
          }
        },
      ),
    )
  })
})
