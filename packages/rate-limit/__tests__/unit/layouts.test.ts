import { layoutRows } from 'knotkit/testing'
import { describe, expect, it } from 'vitest'
import {
  __RATE_LIMITER_LAYOUTS,
  RATE_LIMITER_KINDS,
  type RateLimiterKind,
  type RateLimiterParametersByKind,
  type RateMeter,
} from '../../src'

const rows = layoutRows(RATE_LIMITER_KINDS, __RATE_LIMITER_LAYOUTS)

/** Build one kind from the options row that kind declares. */
function buildMeter<K extends RateLimiterKind>(kind: K): RateMeter {
  const presets: RateLimiterParametersByKind = {
    'fixed-window': { capacity: 2, windowDuration: 1_000, clock: () => 0 },
    'sliding-window-log': { capacity: 2, windowDuration: 1_000, clock: () => 0 },
    'sliding-window-counter': { capacity: 2, windowDuration: 1_000, clock: () => 0 },
    'token-bucket': { capacity: 2, windowDuration: 1_000, refillAmount: 1, clock: () => 0 },
  }

  return __RATE_LIMITER_LAYOUTS[kind](presets[kind])
}

describe('__RATE_LIMITER_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(__RATE_LIMITER_LAYOUTS).toSorted()).toEqual([...RATE_LIMITER_KINDS].toSorted())
  })

  it('builds each kind with the options record that kind declares', () => {
    for (const [kind] of rows) {
      const meter = buildMeter(kind)

      expect(meter.kind).toBe(kind)
      expect(meter.capacity).toBe(2)
    }
  })

  it('is frozen', () => {
    expect(Object.isFrozen(__RATE_LIMITER_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(RATE_LIMITER_KINDS)).toBe(true)
  })
})
