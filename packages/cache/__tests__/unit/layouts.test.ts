import { describe, expect, it } from 'vitest'
import { CACHE_KINDS, CACHE_LAYOUTS } from 'src'
import { manualClock } from './helpers/harness'

describe('CACHE_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(CACHE_LAYOUTS).toSorted()).toEqual([...CACHE_KINDS].toSorted())
  })

  it('builds a cache that reports the kind it is keyed by', () => {
    for (const [kind, create] of Object.entries(CACHE_LAYOUTS)) {
      expect(create({ capacity: 1 }).kind).toBe(kind)
    }
  })

  it('builds every kind from one options record carrying every option', () => {
    const { clock } = manualClock(0)
    const options = { capacity: 10, weigh: (_key: string, value: number) => value, timeToLive: 100, clock }

    for (const kind of CACHE_KINDS) {
      const cache = CACHE_LAYOUTS[kind](options)
      cache.set('a', 4)

      expect(cache.kind).toBe(kind)
      expect(cache.totalWeight).toBe(4)
    }
  })

  it('rejects mutation, so a caller cannot swap a policy for every other caller', () => {
    expect(Object.isFrozen(CACHE_LAYOUTS)).toBe(true)
  })
})
