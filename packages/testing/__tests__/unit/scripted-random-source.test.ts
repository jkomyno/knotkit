import fc from 'fast-check'
import { describe, expect, it } from 'bun:test'

import { scriptedRandomSource } from '../../src'

const UINT32_RANGE = 0x1_0000_0000

describe('scriptedRandomSource', () => {
  it('hands out the scripted draws as fractions, in order', () => {
    const scripted = scriptedRandomSource([0, 0x8000_0000, 0xffff_ffff])

    expect(scripted.source()).toBe(0)
    expect(scripted.source()).toBe(0.5)
    expect(scripted.source()).toBe(0xffff_ffff / UINT32_RANGE)
    expect(scripted.drawsConsumed()).toBe(3)
  })

  it('yields zero once the script is exhausted rather than failing', () => {
    const scripted = scriptedRandomSource([0x4000_0000])

    expect(scripted.source()).toBe(0.25)
    expect(scripted.source()).toBe(0)
    expect(scripted.drawsConsumed()).toBe(2)
  })

  it('counts exactly one draw per call for every generated script', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 0xffff_ffff }), { maxLength: 32 }), (draws) => {
        const scripted = scriptedRandomSource(draws)
        const values = draws.map(() => scripted.source())

        return (
          scripted.drawsConsumed() === draws.length &&
          values.every((value) => value >= 0 && value < 1) &&
          values.every((value, index) => value === draws[index] / UINT32_RANGE)
        )
      }),
      { numRuns: 50 },
    )
  })
})
