import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { totalVariationDistance } from 'knotkit/distance'
import { captureError } from 'knotkit/testing'

describe('totalVariationDistance', () => {
  it('returns the largest event-probability gap for aligned masses', () => {
    const first = Float64Array.of(0.375, 0.375, 0.125, 0.125)
    const second = Object.freeze([0.125, 0.125, 0.375, 0.375])

    expect(totalVariationDistance(first, second)).toBe(0.5)
    expect(totalVariationDistance(second, first)).toBe(0.5)
    expect(first).toEqual(Float64Array.of(0.375, 0.375, 0.125, 0.125))
  })

  it('normalizes each accepted vector and handles disjoint support', () => {
    const offset = 2 ** -41

    expect(totalVariationDistance([0.5 + offset, 0.5 + offset], [0.5, 0.5])).toBe(0)
    expect(totalVariationDistance([1, 0], [0, 1 - offset])).toBe(1)
  })

  it.each([
    { first: [], second: [] },
    { first: [NaN], second: [1, 0] },
  ])('rejects incompatible dimensions before checking the masses', ({ first, second }) => {
    expect(captureError(() => totalVariationDistance(first, second))).toMatchObject({
      moduleName: 'knotkit/distance',
      code: 'INVALID_DIMENSION',
    })
  })

  it.each([
    [NaN, 1],
    [-0.125, 1],
    [0.4, 0.4],
  ])('rejects invalid probability vector [%s, %s]', (first, second) => {
    expect(captureError(() => totalVariationDistance([1, 0], [first, second]))).toMatchObject({
      moduleName: 'knotkit/distance',
      code: 'INVALID_PROBABILITIES',
    })
  })

  it('matches enumeration of all events and obeys the triangle inequality on exact binary masses', () => {
    const cut = fc.integer({ min: 0, max: 256 })
    const vector = fc
      .tuple(cut, cut)
      .map(([first, second]) => [
        Math.min(first, second) / 256,
        Math.abs(first - second) / 256,
        (256 - Math.max(first, second)) / 256,
      ])
    const events = Array.from({ length: 8 }, (_, mask) => [0, 1, 2].filter((index) => (mask & (1 << index)) !== 0))

    fc.assert(
      fc.property(vector, vector, vector, (first, second, third) => {
        const eventGap = Math.max(
          ...events.map((event) => {
            const firstMass = event.reduce((mass, index) => mass + first[index], 0)
            const secondMass = event.reduce((mass, index) => mass + second[index], 0)

            return Math.abs(firstMass - secondMass)
          }),
        )
        const distance = totalVariationDistance(first, second)

        expect(distance).toBe(eventGap)
        expect(totalVariationDistance(first, third)).toBeLessThanOrEqual(
          distance + totalVariationDistance(second, third),
        )
      }),
      { seed: 26_112_201 },
    )
  })
})
