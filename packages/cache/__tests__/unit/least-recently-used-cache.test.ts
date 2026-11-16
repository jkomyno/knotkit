import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CacheInvalidInputError, leastRecentlyUsedCache } from 'src'
import { captureError, manualClock } from './helpers/harness'

const weighValue = (_key: string, value: number): number => value

function invalidInput(code: string): unknown {
  return expect.objectContaining({ packageName: '@knotkit/cache', _tag: 'InvalidInputError', code })
}

describe('leastRecentlyUsedCache', () => {
  it('reports its policy as its kind', () => {
    expect(leastRecentlyUsedCache({ capacity: 1 }).kind).toBe('least-recently-used')
  })

  it('rejects invalid options at construction', () => {
    expect(() => leastRecentlyUsedCache({ capacity: 0 })).toThrowError(invalidInput('INVALID_CAPACITY'))
  })

  describe('get and peek', () => {
    it('evicts an entry that was only peeked at, since peek is not a use', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)

      expect(cache.peek('a')).toBe(1)
      expect(cache.set('c', 3)).toEqual([{ key: 'a', value: 1 }])
      expect(cache.has('a')).toBe(false)
      expect(cache.peek('b')).toBe(2)
    })

    it('protects an entry that was read with get, evicting the next least recently used', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)

      expect(cache.get('a')).toBe(1)
      expect(cache.set('c', 3)).toEqual([{ key: 'b', value: 2 }])
      expect(cache.get('a')).toBe(1)
    })

    it('does not count has as a use', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)

      expect(cache.has('a')).toBe(true)
      expect(cache.set('c', 3)).toEqual([{ key: 'a', value: 1 }])
    })

    it('returns undefined for an absent key', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })

      expect(cache.get('missing')).toBeUndefined()
      expect(cache.peek('missing')).toBeUndefined()
      expect(cache.has('missing')).toBe(false)
    })
  })

  describe('set', () => {
    it('evicts several entries for one heavy write and returns them in eviction order', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 10, weigh: weighValue })
      cache.set('a', 4)
      cache.set('b', 4)

      expect(cache.set('c', 7)).toEqual([
        { key: 'a', value: 4 },
        { key: 'b', value: 4 },
      ])
      expect(cache.size).toBe(1)
      expect(cache.totalWeight).toBe(7)
    })

    it('returns one shared, frozen empty array when nothing is evicted', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      const first = cache.set('a', 1)
      const second = cache.set('b', 2)

      expect(first).toEqual([])
      expect(second).toBe(first)
      expect(Object.isFrozen(first)).toBe(true)
    })

    it('replaces the value of a live key without changing size or evicting', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)

      expect(cache.set('a', 10)).toEqual([])
      expect(cache.size).toBe(2)
      expect(cache.get('a')).toBe(10)
    })

    it('counts a replacement as a use', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('a', 10)

      expect(cache.set('c', 3)).toEqual([{ key: 'b', value: 2 }])
    })

    it('evicts others, never the key itself, when a replacement makes the key heavier', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 10, weigh: weighValue })
      cache.set('a', 3)
      cache.set('b', 3)
      cache.set('c', 3)

      expect(cache.set('a', 8)).toEqual([
        { key: 'b', value: 3 },
        { key: 'c', value: 3 },
      ])
      expect(cache.get('a')).toBe(8)
      expect(cache.size).toBe(1)
      expect(cache.totalWeight).toBe(8)
    })

    it('rejects undefined as a value and leaves the cache unchanged', () => {
      const cache = leastRecentlyUsedCache<string, number | undefined>({ capacity: 2 })
      cache.set('a', 1)

      expect(() => cache.set('a', undefined)).toThrowError(invalidInput('INVALID_VALUE'))
      expect(cache.get('a')).toBe(1)
    })

    it('throws ENTRY_TOO_HEAVY and keeps the previous value when a replacement outweighs capacity', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 10, weigh: weighValue })
      cache.set('a', 4)
      cache.set('b', 5)

      const error = captureError(() => cache.set('a', 11))

      expect(error).toBeInstanceOf(CacheInvalidInputError)
      expect(error).toEqual(invalidInput('ENTRY_TOO_HEAVY'))
      expect(cache.get('a')).toBe(4)
      expect(cache.get('b')).toBe(5)
      expect(cache.totalWeight).toBe(9)
    })

    it.each([0, -1, Number.NaN])('throws INVALID_WEIGHT when weigh returns %s', (weight) => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 10, weigh: () => weight })

      expect(() => cache.set('a', 1)).toThrowError(invalidInput('INVALID_WEIGHT'))
      expect(cache.size).toBe(0)
    })

    it('leaves the cache unchanged when weigh throws', () => {
      const failure = new Error('weigh failed')
      const cache = leastRecentlyUsedCache<string, number>({
        capacity: 2,
        weigh: (key) => {
          if (key === 'poison') throw failure
          return 1
        },
      })
      cache.set('a', 1)
      cache.set('b', 2)

      expect(captureError(() => cache.set('poison', 3))).toBe(failure)
      expect([...cache.entries()]).toEqual(
        expect.arrayContaining([
          { key: 'a', value: 1 },
          { key: 'b', value: 2 },
        ]),
      )
      expect(cache.size).toBe(2)
    })

    it('makes the key just set readable and never reports it as evicted', () => {
      fc.assert(
        fc.property(
          fc.array(fc.tuple(fc.integer({ min: 0, max: 7 }), fc.integer({ min: 1, max: 10 })), { maxLength: 60 }),
          (writes) => {
            const cache = leastRecentlyUsedCache<number, number>({ capacity: 10, weigh: (_key, value) => value })

            for (const [key, value] of writes) {
              const evicted = cache.set(key, value)

              expect(cache.get(key)).toBe(value)
              expect(evicted.map((entry) => entry.key)).not.toContain(key)
              expect(cache.totalWeight).toBeLessThanOrEqual(10)
            }
          },
        ),
      )
    })
  })

  describe('delete', () => {
    it('returns false for an absent key', () => {
      expect(leastRecentlyUsedCache<string, number>({ capacity: 2 }).delete('a')).toBe(false)
    })

    it('returns true for a present key and frees its weight', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 10, weigh: weighValue })
      cache.set('a', 4)
      cache.set('b', 5)

      expect(cache.delete('a')).toBe(true)
      expect(cache.has('a')).toBe(false)
      expect(cache.size).toBe(1)
      expect(cache.totalWeight).toBe(5)
    })
  })

  describe('expiry', () => {
    it('hides an expired entry from every read and does not report it when its room is taken', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 100, clock })
      cache.set('a', 1)
      setTime(50)
      cache.set('b', 2)
      setTime(100)

      expect([...cache.entries()]).toEqual([{ key: 'b', value: 2 }])
      expect([...cache.keys()]).toEqual(['b'])
      expect([...cache.values()]).toEqual([2])
      expect(cache.get('a')).toBeUndefined()
      expect(cache.peek('a')).toBeUndefined()
      expect(cache.has('a')).toBe(false)
    })

    it('drops an expired eviction candidate without reporting it', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 100, clock })
      cache.set('a', 1)
      setTime(50)
      cache.set('b', 2)
      setTime(100)

      expect(cache.size).toBe(2)
      expect(cache.set('c', 3)).toEqual([])
      expect(cache.size).toBe(2)
      expect(cache.get('b')).toBe(2)
    })

    it('drops an expired least recently used entry before a live one, even one read before it expired', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 100, clock })
      cache.set('a', 1)
      setTime(50)
      cache.set('b', 2)
      cache.get('a')
      cache.get('b')
      setTime(100)

      expect(cache.set('c', 3)).toEqual([])
      expect(cache.get('b')).toBe(2)
      expect(cache.has('a')).toBe(false)
    })

    it('keeps an entry readable until its age reaches timeToLive', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 100, clock })
      cache.set('a', 1)
      setTime(99)

      expect(cache.get('a')).toBe(1)
    })

    it('restarts the lifetime of a key when it is set again', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 100, clock })
      cache.set('a', 1)
      setTime(60)
      cache.set('a', 2)
      setTime(120)

      expect(cache.get('a')).toBe(2)
    })

    it('returns false from delete on an expired key and frees its weight', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 10, weigh: weighValue, timeToLive: 100, clock })
      cache.set('a', 4)
      setTime(100)

      expect(cache.totalWeight).toBe(4)
      expect(cache.delete('a')).toBe(false)
      expect(cache.size).toBe(0)
      expect(cache.totalWeight).toBe(0)
    })

    it('removes every expired entry with deleteExpired and counts them', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 4, timeToLive: 100, clock })
      cache.set('a', 1)
      cache.set('b', 2)
      setTime(50)
      cache.set('c', 3)
      setTime(100)

      expect(cache.deleteExpired()).toBe(2)
      expect(cache.size).toBe(1)
      expect(cache.get('c')).toBe(3)
      expect(cache.deleteExpired()).toBe(0)
    })

    it('returns 0 from deleteExpired without timeToLive', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)

      expect(cache.deleteExpired()).toBe(0)
      expect(cache.size).toBe(1)
    })

    it('does not expire anything early or throw when the clock moves backwards', () => {
      const { clock, setTime } = manualClock(1000)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 100, clock })
      cache.set('a', 1)
      setTime(500)

      expect(cache.get('a')).toBe(1)
      expect(cache.deleteExpired()).toBe(0)
      setTime(1099)
      expect(cache.get('a')).toBe(1)
      setTime(1100)
      expect(cache.get('a')).toBeUndefined()
    })

    it('throws INVALID_CLOCK_READING on a non-finite reading and leaves the cache unchanged', () => {
      const { clock, setTime } = manualClock(0)
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2, timeToLive: 100, clock })
      cache.set('a', 1)
      setTime(Number.NaN)

      expect(() => cache.set('b', 2)).toThrowError(invalidInput('INVALID_CLOCK_READING'))
      expect(() => cache.get('a')).toThrowError(invalidInput('INVALID_CLOCK_READING'))
      setTime(0)
      expect(cache.size).toBe(1)
      expect(cache.get('a')).toBe(1)
    })
  })

  describe('clear', () => {
    it('empties the cache and leaves it reusable', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.clear()

      expect(cache.size).toBe(0)
      expect(cache.totalWeight).toBe(0)
      expect(cache.has('a')).toBe(false)
      expect([...cache.entries()]).toEqual([])

      cache.set('c', 3)
      expect(cache.get('c')).toBe(3)
      expect(cache.size).toBe(1)
    })
  })

  describe('entries', () => {
    it('does not visit entries written after the walk starts', () => {
      const cache = leastRecentlyUsedCache<number, number>({ capacity: 64 })
      for (let key = 0; key < 4; key += 1) cache.set(key, key)

      const visited: number[] = []
      let next = 100
      for (const { key } of cache.entries()) {
        visited.push(key)
        cache.set(next, next)
        next += 1
      }

      expect(visited.toSorted((left, right) => left - right)).toEqual([0, 1, 2, 3])
    })

    it('does not visit an entry written into a slot freed after the walk started', () => {
      const cache = leastRecentlyUsedCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)

      const visited: string[] = []
      for (const key of cache.keys()) {
        visited.push(key)
        if (visited.length === 1) {
          cache.delete(key === 'a' ? 'b' : 'a')
          cache.set('z', 26)
        }
      }

      expect(visited).toHaveLength(1)
      expect(cache.get('z')).toBe(26)
    })
  })

  it('preserves every entry when it grows past its initial slot allocation', () => {
    const cache = leastRecentlyUsedCache<number, string>({ capacity: 1000 })
    for (let key = 0; key < 1000; key += 1) cache.set(key, `v${key}`)

    expect(cache.size).toBe(1000)
    for (let key = 0; key < 1000; key += 1) expect(cache.peek(key)).toBe(`v${key}`)
    expect(new Set(cache.keys()).size).toBe(1000)
  })
})
