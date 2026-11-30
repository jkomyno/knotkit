import { describe, expect, it } from 'bun:test'
import { PROBABILITY_TABLE_SUM_TOLERANCE, isProbabilityVector } from '../../src'

describe('isProbabilityVector', () => {
  it.each([[[1]], [[0.5, 0.5]], [[0, 0.25, 0.75, 0]], [[0.5, 0.5 + PROBABILITY_TABLE_SUM_TOLERANCE / 2]]])(
    'accepts %j',
    (values) => {
      expect(isProbabilityVector(values)).toBe(true)
    },
  )

  it.each([
    [[]],
    [[0.4, 0.5]],
    [[0.5, 0.5 + 2 * PROBABILITY_TABLE_SUM_TOLERANCE]],
    [[1.5, -0.5]],
    [[Number.NaN, 1]],
    [[Infinity, 0]],
    [Array<number>(2)],
  ])('rejects %j', (values) => {
    expect(isProbabilityVector(values)).toBe(false)
  })

  it('accepts small masses that a naive running total would drop', () => {
    const values = [1 - 2 * PROBABILITY_TABLE_SUM_TOLERANCE, ...Array<number>(40_000).fill(0.5e-16)]

    expect(isProbabilityVector(values)).toBe(true)
  })

  it('accepts a typed array', () => {
    expect(isProbabilityVector(Float64Array.of(0.25, 0.75))).toBe(true)
  })
})
