import { describe, expect, it } from 'bun:test'
import { __CACHE_LAYOUTS, CACHE_KINDS, type CacheFactory, type CacheTraceEvent, customCache } from '../../src'
import { manualClock } from './helpers/harness'

function churn(create: CacheFactory, trace?: CacheTraceEvent<number>[]): unknown[] {
  const cache = create<number, number>(trace === undefined ? { capacity: 3 } : { capacity: 3, trace })
  const out: unknown[] = []

  for (let step = 0; step < 60; step += 1) {
    const key = (step * 7) % 5

    out.push(cache.get(key), step % 3 === 0 ? cache.delete(key) : cache.set(key, step), [...cache.keys()])
  }

  return out
}

describe.each(CACHE_KINDS)('%s trace', (kind) => {
  const create = __CACHE_LAYOUTS[kind]

  it('reports hits, misses, inserts, updates, evictions, and deletes in order', () => {
    const trace: CacheTraceEvent<string>[] = []
    const cache = create<string, number>({ capacity: 2, trace })

    cache.set('a', 1)
    cache.set('b', 2)
    cache.get('a')
    cache.get('z')
    cache.set('a', 3)
    cache.set('c', 4)
    cache.delete('c')
    cache.delete('missing')
    cache.peek('a')
    cache.has('a')

    expect(trace).toStrictEqual([
      { kind: 'insert', key: 'a' },
      { kind: 'insert', key: 'b' },
      { kind: 'hit', key: 'a' },
      { kind: 'miss', key: 'z' },
      { kind: 'update', key: 'a' },
      { kind: 'evict', key: 'b' },
      { kind: 'insert', key: 'c' },
      { kind: 'delete', key: 'c' },
    ])
  })

  it('reports expiry from get, peek, set, and deleteExpired, and never as a delete', () => {
    const { clock, setTime } = manualClock()
    const trace: CacheTraceEvent<string>[] = []
    const cache = create<string, number>({ capacity: 4, timeToLive: 10, clock, trace })

    cache.set('a', 1)
    cache.set('b', 2)
    cache.set('c', 3)
    cache.set('d', 4)
    trace.length = 0
    setTime(10)

    cache.get('a')
    cache.peek('b')
    expect(cache.delete('c')).toBe(false)
    expect(cache.deleteExpired()).toBe(1)
    cache.set('d', 5)

    expect(trace).toStrictEqual([
      { kind: 'expire', key: 'a' },
      { kind: 'miss', key: 'a' },
      { kind: 'expire', key: 'b' },
      { kind: 'expire', key: 'c' },
      { kind: 'expire', key: 'd' },
      { kind: 'insert', key: 'd' },
    ])
  })

  it('behaves identically without a trace', () => {
    const trace: CacheTraceEvent<number>[] = []

    expect(churn(create, trace)).toStrictEqual(churn(create))
    expect(trace.length).toBeGreaterThan(0)
  })

  it('reports nothing for clear', () => {
    const trace: CacheTraceEvent<string>[] = []
    const cache = create<string, number>({ capacity: 2, trace })

    cache.set('a', 1)
    trace.length = 0
    cache.clear()

    expect(trace).toStrictEqual([])
  })
})

describe('customCache trace', () => {
  it('shares the options record', () => {
    const trace: CacheTraceEvent<string>[] = []
    const order: string[] = []
    const cache = customCache<string, number>({
      capacity: 1,
      trace,
      policy: () => ({
        added: (key) => void order.push(key),
        used: () => {},
        deleted: (key) => void order.splice(order.indexOf(key), 1),
        chooseVictim: () => order[0],
      }),
    })

    cache.set('a', 1)
    cache.set('b', 2)

    expect(trace).toStrictEqual([
      { kind: 'insert', key: 'a' },
      { kind: 'evict', key: 'a' },
      { kind: 'insert', key: 'b' },
    ])
  })
})
