import fc from 'fast-check'
import { describe, expect, it, test } from 'bun:test'
import { tourCost, tspInstance } from 'src'
import { bruteForceOptimalCost, heldKarpOptimalCost, oracleTourCost } from '../support/oracles'

describe('independent TSP oracles', () => {
  it('agrees on a hand-computed square', () => {
    const instance = tspInstance('square', [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ])

    expect(oracleTourCost(instance, [0, 1, 2, 3])).toBe(40)
    expect(bruteForceOptimalCost(instance)).toBe(40)
    expect(heldKarpOptimalCost(instance)).toBe(40)
  })

  test('independently confirms generated tour costs and small optima', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ x: fc.integer({ min: -25, max: 25 }), y: fc.integer({ min: -25, max: 25 }) }), {
          minLength: 3,
          maxLength: 7,
        }),
        fc.integer(),
        (points, rotation) => {
          const instance = tspInstance('generated-oracle', points)
          const ordered = Array.from({ length: points.length }, (_unused, index) => index)
          const offset = Math.abs(rotation) % ordered.length
          const tour = [...ordered.slice(offset), ...ordered.slice(0, offset)]

          return (
            oracleTourCost(instance, tour) === tourCost(instance, tour) &&
            bruteForceOptimalCost(instance) === heldKarpOptimalCost(instance)
          )
        },
      ),
    )
  })
})
