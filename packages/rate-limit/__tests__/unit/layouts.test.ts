import { layoutRows } from 'knotkit/testing'
import { describe, expect, it } from 'bun:test'
import { __RATE_LIMITER_LAYOUTS, RATE_LIMITER_KINDS } from '../../src'
import { buildMeter } from './helpers/presets'

const rows = layoutRows(RATE_LIMITER_KINDS, __RATE_LIMITER_LAYOUTS)

describe('__RATE_LIMITER_LAYOUTS', () => {
  it('holds one factory per kind', () => {
    expect(Object.keys(__RATE_LIMITER_LAYOUTS).toSorted()).toEqual([...RATE_LIMITER_KINDS].toSorted())
  })

  it('builds each kind with the options record that kind declares', () => {
    for (const [kind] of rows) {
      const meter = buildMeter(kind, { capacity: 2, windowDuration: 1_000, refillAmount: 1 }, () => 0)

      expect(meter.kind).toBe(kind)
      expect(meter.capacity).toBe(2)
    }
  })

  it('is frozen', () => {
    expect(Object.isFrozen(__RATE_LIMITER_LAYOUTS)).toBe(true)
    expect(Object.isFrozen(RATE_LIMITER_KINDS)).toBe(true)
  })
})
