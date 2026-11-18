import { GRAPH_KINDS } from '@knotkit/graph'
import { splitmix32, uniformInt } from '@knotkit/prng'
import { layoutRows } from '@knotkit/testing'
import fc from 'fast-check'
import { closestInsertion, farthestInsertion, heldKarp, METRIC_TSP_GRAPH_PRESETS, mstWalk, tourLength } from 'src'
import { buildInstance } from '../support/instances'
import {
  bruteForceOptimal,
  minimumSpanningTreeWeight,
  referenceInsertion,
  satisfiesTriangleInequality,
  walkLength,
} from '../support/oracles'

const layouts = layoutRows(GRAPH_KINDS, METRIC_TSP_GRAPH_PRESETS)

/** Integer coordinates in a bounded box, so duplicate points and zero distances occur. */
const pointsArb = (maxLength: number): fc.Arbitrary<{ x: number; y: number }[]> =>
  fc.array(fc.record({ x: fc.integer({ min: 0, max: 1_000 }), y: fc.integer({ min: 0, max: 1_000 }) }), {
    minLength: 1,
    maxLength,
  })

/**
 * Either the integer box above, or points inside a unit-scale box where rounding
 * each edge on its own often breaks the triangle inequality.
 */
const mixedPointsArb = (maxLength: number): fc.Arbitrary<{ x: number; y: number }[]> =>
  fc.oneof(
    pointsArb(maxLength),
    fc.array(
      fc.record({
        x: fc.double({ min: 0, max: 2, noNaN: true }),
        y: fc.double({ min: 0, max: 2, noNaN: true }),
      }),
      { minLength: 1, maxLength },
    ),
  )

/** Every vertex exactly once. */
function isPermutation(vertexCount: number, tour: readonly number[]): boolean {
  const seen = new Uint8Array(vertexCount)

  for (const vertex of tour) {
    if (!Number.isInteger(vertex) || vertex < 0 || vertex >= vertexCount || seen[vertex] === 1) {
      return false
    }

    seen[vertex] = 1
  }

  return tour.length === vertexCount
}

describe('solver answers', () => {
  test('Held-Karp equals a brute-force permutation search', () => {
    fc.assert(
      fc.property(pointsArb(8), (points) => {
        const instance = buildInstance(points)

        expect(heldKarp(instance).length).toBe(bruteForceOptimal(instance).length)
      }),
      { numRuns: 30 },
    )
  })

  test('every solver returns a permutation whose length equals an independent sum', () => {
    fc.assert(
      fc.property(pointsArb(7), (points) => {
        const instance = buildInstance(points)
        const results = [
          heldKarp(instance),
          mstWalk(instance),
          closestInsertion(instance, { random: splitmix32(points.length) }),
          farthestInsertion(instance, { random: splitmix32(points.length) }),
        ]

        for (const result of results) {
          expect(isPermutation(instance.vertexCount, result.tour)).toBe(true)
          expect(result.length).toBe(walkLength(instance, result.tour))
          expect(result.length).toBe(tourLength(instance, result.tour))
        }
      }),
      { numRuns: 40 },
    )
  })

  test('the tree bounds the optimum from below and the walk bounds it from above', () => {
    fc.assert(
      fc.property(mixedPointsArb(7), (points) => {
        const instance = buildInstance(points)
        const tree = mstWalk(instance)
        const optimal = heldKarp(instance)

        expect(tree.mstWeight).toBe(minimumSpanningTreeWeight(instance))
        expect(tree.mstWeight).toBeLessThanOrEqual(optimal.length)
        expect(optimal.length).toBeLessThanOrEqual(tree.length)
      }),
      { numRuns: 60 },
    )
  })

  test('the walk stays within twice the optimum wherever the distances satisfy the triangle inequality', () => {
    let metricRuns = 0

    fc.assert(
      fc.property(mixedPointsArb(7), (points) => {
        const instance = buildInstance(points)

        if (!satisfiesTriangleInequality(instance)) {
          return
        }

        metricRuns += 1
        expect(mstWalk(instance).length).toBeLessThanOrEqual(2 * heldKarp(instance).length)
      }),
      { numRuns: 60 },
    )

    expect(metricRuns).toBeGreaterThan(0)
  })

  test('both insertion heuristics build the tour a from-scratch reference builds', () => {
    // A 6 × 6 box over up to nine points makes tied distances, coincident
    // points, and ties between candidates and between insertion positions common.
    const tiedPointsArb = fc.array(
      fc.record({ x: fc.integer({ min: 0, max: 5 }), y: fc.integer({ min: 0, max: 5 }) }),
      {
        minLength: 1,
        maxLength: 9,
      },
    )

    fc.assert(
      fc.property(tiedPointsArb, fc.integer({ min: 0, max: 2 ** 31 - 1 }), (points, seed) => {
        const instance = buildInstance(points)
        const start = uniformInt(splitmix32(seed), instance.vertexCount)

        expect(closestInsertion(instance, { random: splitmix32(seed) }).tour).toEqual(
          referenceInsertion(instance, start, 'closest'),
        )
        expect(farthestInsertion(instance, { random: splitmix32(seed) }).tour).toEqual(
          referenceInsertion(instance, start, 'farthest'),
        )
      }),
      { numRuns: 200 },
    )
  })

  test('insertion heuristics never beat the optimum', () => {
    fc.assert(
      fc.property(pointsArb(7), (points) => {
        const instance = buildInstance(points)
        const optimal = heldKarp(instance).length
        const seed = points.length

        expect(closestInsertion(instance, { random: splitmix32(seed) }).length).toBeGreaterThanOrEqual(optimal)
        expect(farthestInsertion(instance, { random: splitmix32(seed) }).length).toBeGreaterThanOrEqual(optimal)
      }),
      { numRuns: 40 },
    )
  })
})

describe('layout agreement', () => {
  test('every layout answers the same MST walk', () => {
    fc.assert(
      fc.property(pointsArb(7), (points) => {
        const [reference, ...others] = layouts.map(([layout]) => mstWalk(buildInstance(points, 'euclidean', layout)))

        for (const result of others) {
          expect(Array.from(result.tour)).toEqual(Array.from(reference.tour))
          expect(result.length).toBe(reference.length)
          expect(result.mstWeight).toBe(reference.mstWeight)
        }
      }),
      { numRuns: 25 },
    )
  })

  test('every layout leaves the exact tour and both heuristics unchanged', () => {
    fc.assert(
      fc.property(pointsArb(7), (points) => {
        const [reference, ...others] = layouts.map(([layout]) => {
          const instance = buildInstance(points, 'euclidean', layout)
          const seed = points.length

          return [
            heldKarp(instance),
            closestInsertion(instance, { random: splitmix32(seed) }),
            farthestInsertion(instance, { random: splitmix32(seed) }),
          ]
        })

        for (const result of others) {
          for (let index = 0; index < result.length; index += 1) {
            expect(Array.from(result[index].tour)).toEqual(Array.from(reference[index].tour))
            expect(result[index].length).toBe(reference[index].length)
          }
        }
      }),
      { numRuns: 25 },
    )
  })
})
