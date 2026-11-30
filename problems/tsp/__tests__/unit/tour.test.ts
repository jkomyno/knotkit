import fc from 'fast-check'
import { describe, expect, it, test } from 'bun:test'
import { canonicalTour, tourCost, tspInstance } from 'src'

const square = tspInstance('square', [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 10 },
  { x: 0, y: 10 },
])

describe('tourCost', () => {
  it('includes the closing rounded Euclidean edge and leaves its input unchanged', () => {
    const tour = [0, 1, 2, 3]

    expect(tourCost(square, tour)).toBe(40)
    expect(tour).toEqual([0, 1, 2, 3])
  })

  it.each([
    [[], 'empty'],
    [[0, 1, 2], 'short'],
    [[0, 1, 2, 2], 'duplicate'],
    [[0, 1, 2, 4], 'out of range'],
    [[0, 1, 2, 3.5], 'non-integer'],
  ])('rejects an invalid %s tour', (tour) => {
    expect(() => tourCost(square, tour)).toThrowError(
      expect.objectContaining({ _tag: 'InvalidInputError', code: 'INVALID_TOUR' }),
    )
  })

  test('is invariant under reversal', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.tuple(fc.integer({ min: -100, max: 100 }), fc.integer({ min: -100, max: 100 })), {
          minLength: 3,
          maxLength: 9,
          selector: ([x, y]) => `${x},${y}`,
        }),
        (coordinates) => {
          const instance = tspInstance(
            'generated',
            coordinates.map(([x, y]) => ({ x, y })),
          )
          const tour = Array.from({ length: coordinates.length }, (_unused, index) => index)

          return tourCost(instance, tour) === tourCost(instance, tour.toReversed())
        },
      ),
    )
  })
})

describe('canonicalTour', () => {
  it('rotates a permutation to city zero and returns a frozen copy', () => {
    const source = [2, 3, 0, 1]
    const canonical = canonicalTour(square, source)

    expect(canonical).toEqual([0, 1, 2, 3])
    expect(canonical).not.toBe(source)
    expect(Object.isFrozen(canonical)).toBe(true)
    expect(source).toEqual([2, 3, 0, 1])
  })
})
