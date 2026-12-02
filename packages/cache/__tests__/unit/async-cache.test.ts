import { describe, expect, it } from 'bun:test'
import { CacheInvalidInputError, asyncCache, leastRecentlyUsedCache } from 'knotkit/cache'
import { scriptedClock } from 'knotkit/testing'

describe('asyncCache', () => {
  it('runs one search for a cold burst and reuses its result on a warm lookup', async () => {
    const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 2 }))
    const worker = Promise.withResolvers<string>()
    const started = Promise.withResolvers<void>()
    const queries: string[] = []
    const search = (query: string) => {
      queries.push(query)
      started.resolve()
      return worker.promise
    }
    const first = cache.getOrCompute('is:open', search)

    await started.promise

    const requests = [first, ...Array.from({ length: 15 }, () => cache.getOrCompute('is:open', search))]

    expect(cache.peek('is:open')).toBeUndefined()
    worker.resolve('results')

    expect(await Promise.all(requests)).toEqual(Array.from({ length: 16 }, () => 'results'))
    expect(await cache.getOrCompute('is:open', search)).toBe('results')
    expect(cache.peek('is:open')).toBe('results')
    expect(queries).toEqual(['is:open'])
  })

  it('queues a cold search before a later flush and shares it with a reentrant caller', async () => {
    const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 1 }))
    const order: string[] = []

    let queue: Promise<unknown> = Promise.resolve()
    let joined: Promise<string> | undefined

    const enqueue = (operation: string) => {
      const job = queue.then(() => {
        order.push(operation)
        return operation
      })

      queue = job
      return job
    }
    const query = cache.getOrCompute('search', () => {
      const result = enqueue('query')

      joined = cache.getOrCompute('search', () => enqueue('duplicate'))
      return result
    })
    const flush = enqueue('flush')

    expect(await Promise.all([query, flush])).toEqual(['query', 'flush'])
    expect(await joined).toBe('query')
    expect(order).toEqual(['query', 'flush'])
  })

  it('shares a rejection and allows the next caller to retry', async () => {
    const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 1 }))
    const worker = Promise.withResolvers<string>()
    const failure = new Error('search failed')
    const first = cache.getOrCompute('search', () => worker.promise)
    const joined = cache.getOrCompute('search', () => Promise.resolve('unexpected'))
    const outcomes = Promise.allSettled([first, joined])

    worker.reject(failure)

    expect(await outcomes).toEqual([
      { status: 'rejected', reason: failure },
      { status: 'rejected', reason: failure },
    ])
    expect(cache.peek('search')).toBeUndefined()
    expect(await cache.getOrCompute('search', () => Promise.resolve('retry'))).toBe('retry')
  })

  it.each([
    ['an ordinary error', new Error('search failed before returning a promise')],
    ['a capacity error', new CacheInvalidInputError('ENTRY_TOO_HEAVY', 'loader could not store result')],
  ] as const)('rejects a synchronous loader that throws %s and allows a retry', async (_label, failure) => {
    const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 1 }))
    const result = cache.getOrCompute('search', () => {
      throw failure
    })

    await expect(result).rejects.toBe(failure)
    expect(await cache.getOrCompute('search', () => Promise.resolve('retry'))).toBe('retry')
  })

  it.each(['delete', 'clear'] as const)(
    '%s keeps a replacement pending when the original search resolves first',
    async (operation) => {
      const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 1 }))
      const original = Promise.withResolvers<string>()
      const replacement = Promise.withResolvers<string>()
      const first = cache.getOrCompute('search', () => original.promise)

      cache[operation]('search')
      const second = cache.getOrCompute('search', () => replacement.promise)

      original.resolve('old')
      expect(await first).toBe('old')
      expect(cache.peek('search')).toBeUndefined()

      const joined = cache.getOrCompute('search', () => Promise.resolve('unexpected'))

      replacement.resolve('new')
      expect(await Promise.all([second, joined])).toEqual(['new', 'new'])
      expect(cache.peek('search')).toBe('new')
    },
  )

  it.each(['delete', 'clear'] as const)(
    '%s preserves the new search result when the original resolves last',
    async (operation) => {
      const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 1 }))
      const original = Promise.withResolvers<string>()
      const first = cache.getOrCompute('search', () => original.promise)

      cache[operation]('search')
      expect(await cache.getOrCompute('search', () => Promise.resolve('new'))).toBe('new')

      original.resolve('old')
      expect(await first).toBe('old')
      expect(cache.peek('search')).toBe('new')
    },
  )

  it('reports deletion for a pending key and lets other pending keys complete', async () => {
    const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 2 }))
    const first = cache.getOrCompute('a', () => Promise.resolve('first'))
    const second = cache.getOrCompute('b', () => Promise.resolve('second'))

    expect(cache.delete('a')).toBe(true)
    expect(cache.delete('a')).toBe(false)
    expect(await Promise.all([first, second])).toEqual(['first', 'second'])
    expect(cache.peek('a')).toBeUndefined()
    expect(cache.peek('b')).toBe('second')
    expect(cache.delete('b')).toBe(true)
    expect(cache.peek('b')).toBeUndefined()
  })

  it('starts the expiry clock at admission and applies the backing capacity to settled values', async () => {
    const time = scriptedClock()
    const cache = asyncCache(leastRecentlyUsedCache<string, string>({ capacity: 1, clock: time.clock, timeToLive: 10 }))
    const worker = Promise.withResolvers<string>()

    await cache.getOrCompute('first', () => Promise.resolve('first'))
    time.advance(5)

    const waiting = cache.getOrCompute('next', () => worker.promise)

    expect(cache.peek('first')).toBe('first')
    time.advance(10)
    worker.resolve('next')

    expect(await waiting).toBe('next')
    expect(cache.peek('next')).toBe('next')
    time.advance(5)
    await cache.getOrCompute('last', () => Promise.resolve('last'))
    expect(cache.peek('next')).toBeUndefined()
    expect(cache.peek('last')).toBe('last')
    time.advance(10)
    expect(cache.peek('last')).toBeUndefined()
  })

  it('shares an oversized result without caching it or evicting a resident value', async () => {
    const cache = asyncCache(leastRecentlyUsedCache<string, number>({ capacity: 1, weigh: (_key, value) => value }))

    await cache.getOrCompute('resident', () => Promise.resolve(1))

    const first = cache.getOrCompute('search', () => Promise.resolve(2))
    const joined = cache.getOrCompute('search', () => Promise.resolve(3))

    expect(await Promise.all([first, joined])).toEqual([2, 2])
    expect(cache.peek('search')).toBeUndefined()
    expect(cache.peek('resident')).toBe(1)
    expect(await cache.getOrCompute('search', () => Promise.resolve(1))).toBe(1)
    expect(cache.peek('search')).toBe(1)
  })

  it('rejects an invalid weight and allows a retry', async () => {
    const cache = asyncCache(leastRecentlyUsedCache<string, number>({ capacity: 1, weigh: (_key, value) => value }))

    await expect(cache.getOrCompute('search', () => Promise.resolve(0))).rejects.toMatchObject({
      code: 'INVALID_WEIGHT',
    })
    expect(cache.peek('search')).toBeUndefined()
    expect(await cache.getOrCompute('search', () => Promise.resolve(1))).toBe(1)
  })
})
