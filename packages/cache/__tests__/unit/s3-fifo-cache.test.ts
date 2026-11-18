import { splitmix32 } from '@knotkit/prng'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Cache, CacheOptions } from 'src'
import { createCache } from 'src/internal/kernel'
import { SLOT_GHOST, SLOT_LIVE, type SlotStore } from 'src/internal/slot-store'
import { s3FifoCache, s3FifoPolicy } from 'src/s3-fifo-cache'
import { manualClock, weighValue } from './helpers/harness'

type Queue = 'small' | 'main' | 'ghost'

/** An S3-FIFO cache whose slot store the test can read, to tell which queue holds a key. */
interface ObservedCache<K, V> {
  readonly cache: Cache<K, V>
  /** The queue holding the key, or undefined when the store has no slot for it. */
  readonly queueOf: (key: K) => Queue | undefined
  readonly hitsOf: (key: K) => number
  readonly ghostCount: () => number
  readonly mainCount: () => number
  /** Both counts from one scan of the store, for checks that run every step. */
  readonly ghostAndMainCounts: () => { readonly ghosts: number; readonly main: number }
}

function observedS3FifoCache<K, V>(options: CacheOptions<K, V>): ObservedCache<K, V> {
  let observed: SlotStore<K, V> | undefined
  const cache = createCache<K, V>('s3-fifo', options, (store, capacity) => {
    observed = store as unknown as SlotStore<K, V>
    return s3FifoPolicy(store, capacity)
  })
  const store = observed!
  const queueAt = (slot: number): Queue | undefined => {
    const state = store.stateAt(slot)
    if (state === SLOT_GHOST) {
      return 'ghost'
    }
    if (state === SLOT_LIVE) {
      return 'small'
    }
    return state > SLOT_LIVE ? 'main' : undefined
  }
  const countIn = (queue: Queue): number => {
    let count = 0
    for (let slot = 1; slot < store.extent; slot += 1) {
      if (queueAt(slot) === queue) {
        count += 1
      }
    }
    return count
  }

  return {
    cache,
    queueOf: (key) => {
      const slot = store.slotOf(key)
      return slot === 0 ? undefined : queueAt(slot)
    },
    hitsOf: (key) => store.hitsAt(store.slotOf(key)),
    ghostCount: () => countIn('ghost'),
    mainCount: () => countIn('main'),
    ghostAndMainCounts: () => {
      let ghosts = 0
      let main = 0
      for (let slot = 1; slot < store.extent; slot += 1) {
        const queue = queueAt(slot)
        if (queue === 'ghost') {
          ghosts += 1
        } else if (queue === 'main') {
          main += 1
        }
      }
      return { ghosts, main }
    },
  }
}

/** Promote `a` and `b` to `main` and leave `c` as a ghost, in a cache of capacity 4. */
function withTwoInMain(): ObservedCache<string, number> {
  const observed = observedS3FifoCache<string, number>({ capacity: 4 })
  const { cache } = observed
  cache.set('a', 1)
  cache.set('b', 2)
  for (const key of ['a', 'a', 'b', 'b']) {
    cache.get(key)
  }
  cache.set('c', 3)
  cache.set('d', 4)
  cache.set('e', 5)
  return observed
}

describe('s3FifoCache', () => {
  describe('small queue', () => {
    it('promotes an entry read twice to main and evicts one read once, leaving its key as a ghost', () => {
      const { cache, queueOf } = observedS3FifoCache<string, number>({ capacity: 3 })
      cache.set('a', 1)
      cache.set('b', 2)
      cache.set('c', 3)
      cache.get('a')
      cache.get('a')
      cache.get('b')

      expect(cache.set('d', 4)).toEqual([{ key: 'b', value: 2 }])
      expect(queueOf('a')).toBe('main')
      expect(queueOf('b')).toBe('ghost')
      expect(cache.has('b')).toBe(false)
      expect(cache.get('b')).toBeUndefined()
      expect(cache.size).toBe(3)
      expect([...cache.keys()].toSorted()).toEqual(['a', 'c', 'd'])
    })

    it('places a key set again while it is a ghost in main', () => {
      const { cache, queueOf } = withTwoInMain()

      expect(queueOf('c')).toBe('ghost')
      expect(cache.set('c', 30)).toEqual([{ key: 'd', value: 4 }])
      expect(queueOf('c')).toBe('main')
      expect(cache.get('c')).toBe(30)
    })

    it('forgets a ghost rather than keep one when main is empty', () => {
      const { cache, queueOf, ghostCount } = observedS3FifoCache<string, number>({ capacity: 2 })
      cache.set('a', 1)
      cache.set('b', 2)

      expect(cache.set('c', 3)).toEqual([{ key: 'a', value: 1 }])
      expect(queueOf('a')).toBeUndefined()
      expect(ghostCount()).toBe(0)
    })

    it('evicts from main when small holds only the key being set', () => {
      const { cache, queueOf } = observedS3FifoCache<string, number>({ capacity: 10, weigh: weighValue })
      cache.set('a', 3)
      cache.set('b', 3)
      for (const key of ['a', 'a', 'b', 'b']) {
        cache.get(key)
      }
      cache.set('c', 3)
      cache.set('d', 3)

      expect(queueOf('d')).toBe('small')
      expect(cache.set('d', 6)).toEqual([{ key: 'a', value: 3 }])
      expect(cache.get('d')).toBe(6)
      expect(cache.size).toBe(2)
      expect(cache.totalWeight).toBe(9)
    })

    it('keeps a hot set read twice resident through a long scan of keys read once', () => {
      const cache = s3FifoCache<string, number>({ capacity: 10 })
      const hot = ['h0', 'h1', 'h2', 'h3', 'h4']
      for (const key of hot) {
        cache.set(key, 0)
      }
      for (const key of [...hot, ...hot]) {
        cache.get(key)
      }

      for (let index = 0; index < 1000; index += 1) {
        cache.set(`scan-${index}`, index)
      }

      for (const key of hot) {
        expect(cache.has(key)).toBe(true)
      }
    })
  })

  describe('main queue', () => {
    it('caps the use counter at 3 and reinserts an entry with banked uses, spending one', () => {
      const { cache, hitsOf } = observedS3FifoCache<string, number>({ capacity: 10, weigh: weighValue })
      cache.set('a', 2)
      cache.set('b', 2)
      for (const key of ['a', 'a', 'b', 'b']) {
        cache.get(key)
      }
      cache.set('c', 2)
      cache.set('d', 2)
      cache.set('e', 3)
      for (let read = 0; read < 5; read += 1) {
        cache.get('a')
      }

      expect(hitsOf('a')).toBe(3)

      cache.delete('d')

      expect(cache.set('e', 7)).toEqual([{ key: 'b', value: 2 }])
      expect(hitsOf('a')).toBe(2)
      expect(cache.get('a')).toBe(2)
    })
  })

  describe('ghost budget', () => {
    it.each([
      { label: 'unweighted', capacity: 50, weighed: false },
      { label: 'weighted, large capacity and small entries', capacity: 1000, weighed: true },
    ])(
      'keeps no more ghosts than main holds entries over a seeded trace ($label)',
      ({ capacity, weighed }) => {
        const random = splitmix32(0x5eed)
        const observed = observedS3FifoCache<number, number>({
          capacity,
          ...(weighed ? { weigh: (_key: number, value: number) => value } : {}),
        })
        const keySpace = weighed ? 8000 : 400
        let mostGhosts = 0

        for (let step = 0; step < 20_000; step += 1) {
          // Squaring a uniform draw skews keys toward 0, so some keys recur.
          const key = Math.floor(random() ** 2 * keySpace)

          if (random() < 0.5) {
            observed.cache.get(key)
          } else {
            observed.cache.set(key, weighed ? 0.25 + random() : 1)
          }

          const { ghosts, main } = observed.ghostAndMainCounts()
          expect(ghosts).toBeLessThanOrEqual(main)
          mostGhosts = Math.max(mostGhosts, ghosts)
        }

        expect(mostGhosts).toBeGreaterThan(0)
        expect(observed.cache.totalWeight).toBeLessThanOrEqual(capacity)
      },
      30_000,
    )
  })

  it('removes ghosts on clear, so a former ghost key enters small again', () => {
    const { cache, queueOf, ghostCount } = withTwoInMain()
    cache.clear()

    expect(ghostCount()).toBe(0)
    expect(queueOf('c')).toBeUndefined()

    cache.set('c', 3)
    expect(queueOf('c')).toBe('small')
  })

  describe('weighted capacity', () => {
    it('evicts an entry heavier than the small queue share that was promoted, rather than cycling it', () => {
      const cache = s3FifoCache<string, number>({ capacity: 10, weigh: weighValue })
      cache.set('a', 6)
      cache.get('a')
      cache.get('a')

      expect(cache.set('b', 6)).toEqual([{ key: 'a', value: 6 }])
      expect(cache.get('b')).toBe(6)
      expect(cache.totalWeight).toBe(6)
    })

    it('stays within capacity and keeps the key just set for any sequence of heavy writes and reads', () => {
      fc.assert(
        fc.property(
          fc.array(fc.tuple(fc.integer({ min: 0, max: 7 }), fc.integer({ min: 1, max: 10 }), fc.nat(3)), {
            maxLength: 80,
          }),
          (writes) => {
            const cache = s3FifoCache<number, number>({ capacity: 10, weigh: (_key, value) => value })

            for (const [key, value, reads] of writes) {
              const evicted = cache.set(key, value)
              for (let read = 0; read < reads; read += 1) {
                cache.get(key)
              }

              expect(cache.peek(key)).toBe(value)
              expect(evicted.map((entry) => entry.key)).not.toContain(key)
              expect(cache.totalWeight).toBeLessThanOrEqual(10)
            }
          },
        ),
      )
    })
  })

  describe('expiry', () => {
    it('drops an expired entry leaving small, read twice, before a live one, and keeps no ghost for it', () => {
      const { clock, setTime } = manualClock(0)
      const { cache, queueOf } = observedS3FifoCache<string, number>({ capacity: 3, timeToLive: 100, clock })
      cache.set('a', 1)
      cache.get('a')
      cache.get('a')
      setTime(50)
      cache.set('b', 2)
      cache.set('c', 3)
      setTime(100)

      // A live a would move to main, and b would leave in its place.
      expect(cache.set('d', 4)).toEqual([])
      expect(queueOf('a')).toBeUndefined()
      expect([...cache.keys()].toSorted()).toEqual(['b', 'c', 'd'])
    })

    it('drops an expired entry in main with banked uses before a live one', () => {
      const { clock, setTime } = manualClock(0)
      const { cache, queueOf } = observedS3FifoCache<string, number>({
        capacity: 10,
        weigh: weighValue,
        timeToLive: 100,
        clock,
      })
      cache.set('a', 3)
      cache.set('b', 3)
      cache.set('c', 3)
      for (const key of ['a', 'a', 'b', 'b']) {
        cache.get(key)
      }
      setTime(50)
      cache.set('b', 3)

      expect(cache.set('d', 3)).toEqual([{ key: 'c', value: 3 }])
      expect([queueOf('a'), queueOf('b'), queueOf('d')]).toEqual(['main', 'main', 'small'])
      cache.get('a')
      setTime(100)

      // Small holds only d, so main evicts. A live a would spend its banked
      // use and move to the head, and b would leave in its place.
      expect(cache.set('d', 6)).toEqual([])
      expect(queueOf('a')).toBeUndefined()
      expect(cache.get('b')).toBe(3)
      expect(cache.totalWeight).toBe(9)
    })
  })
})
