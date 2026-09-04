import fc from 'fast-check'
import { test } from 'vitest'
import { inversionDelta, rotateLeftDelta, rotateRightDelta, swapDelta, uncheckedTourCost } from 'src/internal/tour-math'
import {
  inversionTourMutation,
  leftRotationTourMutation,
  rightRotationTourMutation,
  swapTourMutation,
  tourCost,
  tspInstance,
} from 'src'
import type { TourMutation } from 'src'

const MOVES: readonly (readonly [
  string,
  TourMutation,
  (instance: ReturnType<typeof tspInstance>, tour: readonly number[], first: number, second: number) => number,
])[] = [
  ['swap', swapTourMutation, swapDelta],
  ['leftRotation', leftRotationTourMutation, rotateLeftDelta],
  ['rightRotation', rightRotationTourMutation, rotateRightDelta],
  ['inversion', inversionTourMutation, inversionDelta],
]

// A tour of n cities plus an ascending pair of nonzero positions, exactly the shape
// `samplePair(random, 1, tour.length)` produces inside the local-search descent.
const caseArb = fc
  .integer({ min: 3, max: 24 })
  .chain((size) =>
    fc.record({
      points: fc.array(fc.record({ x: fc.integer({ min: -50, max: 50 }), y: fc.integer({ min: -50, max: 50 }) }), {
        minLength: size,
        maxLength: size,
      }),
      order: fc.array(fc.integer(), { minLength: size, maxLength: size }),
      pair: fc
        .tuple(fc.integer({ min: 1, max: size - 1 }), fc.integer({ min: 1, max: size - 1 }))
        .filter(([left, right]) => left !== right),
    }),
  )
  .map(({ points, order, pair }) => ({
    points,
    // Rank the random keys to get a permutation whose first position is city zero's slot.
    tour: order
      .map((key, city) => ({ key, city }))
      .toSorted((left, right) => left.key - right.key || left.city - right.city)
      .map(({ city }) => city),
    first: Math.min(pair[0], pair[1]),
    second: Math.max(pair[0], pair[1]),
  }))

describe('local-search cost deltas', () => {
  test('each delta equals the full recomputed cost change', () => {
    fc.assert(
      fc.property(caseArb, ({ points, tour, first, second }) => {
        const instance = tspInstance('delta', points)
        const before = uncheckedTourCost(instance, tour)

        return MOVES.every(([, apply, delta]) => {
          const neighbor = apply(tour, first, second)
          const recomputed = tourCost(instance, neighbor) - before

          return delta(instance, tour, first, second) === recomputed
        })
      }),
      { numRuns: 2_000 },
    )
  })

  test('deltas rank the four moves exactly as their full costs do', () => {
    fc.assert(
      fc.property(caseArb, ({ points, tour, first, second }) => {
        const instance = tspInstance('rank', points)
        const before = uncheckedTourCost(instance, tour)

        // Mirror the descent's first-wins-on-ties selection under both scoring schemes.
        let byCost: string | undefined
        let bestCost = before
        let byDelta: string | undefined
        let bestDelta = 0

        for (const [name, apply, delta] of MOVES) {
          const cost = tourCost(instance, apply(tour, first, second))

          if (cost < bestCost) {
            bestCost = cost
            byCost = name
          }

          const candidate = delta(instance, tour, first, second)

          if (candidate < bestDelta) {
            bestDelta = candidate
            byDelta = name
          }
        }

        return byCost === byDelta && bestCost === before + bestDelta
      }),
      { numRuns: 2_000 },
    )
  })
})
