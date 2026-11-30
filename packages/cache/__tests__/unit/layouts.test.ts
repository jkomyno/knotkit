import { describe, expect, it } from 'bun:test'
import { CACHE_KINDS, __CACHE_LAYOUTS, CUSTOM_CACHE_KINDS, __CUSTOM_CACHE_LAYOUTS } from '../../src'
import { manualClock } from './helpers/harness'
import { leastRecentlyUsedPolicy } from './helpers/policies'

describe('__CACHE_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(__CACHE_LAYOUTS).toSorted()).toEqual([...CACHE_KINDS].toSorted())
  })

  it('builds every kind from one options record carrying every option', () => {
    const { clock } = manualClock(0)
    const options = { capacity: 10, weigh: (_key: string, value: number) => value, timeToLive: 100, clock }

    for (const kind of CACHE_KINDS) {
      const cache = __CACHE_LAYOUTS[kind](options)

      cache.set('a', 4)

      expect(cache.kind).toBe(kind)
      expect(cache.totalWeight).toBe(4)
    }
  })

  it('rejects mutation, so a caller cannot swap a policy for every other caller', () => {
    expect(Object.isFrozen(__CACHE_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(CACHE_KINDS)).toBe(true)
  })
})

describe('__CUSTOM_CACHE_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(__CUSTOM_CACHE_LAYOUTS).toSorted()).toEqual([...CUSTOM_CACHE_KINDS].toSorted())
  })

  it('builds every kind from the shared options plus a policy', () => {
    const { clock } = manualClock(0)
    const options = { capacity: 10, weigh: (_key: string, value: number) => value, timeToLive: 100, clock }

    for (const kind of CUSTOM_CACHE_KINDS) {
      const cache = __CUSTOM_CACHE_LAYOUTS[kind]<string, number>({ ...options, policy: leastRecentlyUsedPolicy })

      cache.set('a', 4)

      expect(cache.kind).toBe(kind)
      expect(cache.totalWeight).toBe(4)
    }
  })

  it('shares no kind with CACHE_KINDS, so a sweep of either table never builds the other', () => {
    expect(CUSTOM_CACHE_KINDS.filter((kind) => (CACHE_KINDS as readonly string[]).includes(kind))).toEqual([])
  })

  it('rejects mutation, so a caller cannot swap a policy for every other caller', () => {
    expect(Object.isFrozen(__CUSTOM_CACHE_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(CUSTOM_CACHE_KINDS)).toBe(true)
  })
})
