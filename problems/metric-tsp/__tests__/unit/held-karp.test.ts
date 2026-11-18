import { HELD_KARP_MAX_VERTEX_COUNT, heldKarp, MetricTspInvalidInputError, tourLength } from 'src'
import { buildInstance, LINE, SQUARE } from '../support/instances'
import { bruteForceOptimal, walkLength } from '../support/oracles'

describe('heldKarp', () => {
  it('solves the one-vertex instance with the trivial tour', () => {
    expect(heldKarp(buildInstance([{ x: 1, y: 2 }]))).toEqual({ tour: [0], length: 0 })
  })

  it('walks the only tour of a two-vertex instance out and back', () => {
    const result = heldKarp(
      buildInstance([
        { x: 0, y: 0 },
        { x: 0, y: 7 },
      ]),
    )

    expect(result.tour).toEqual([0, 1])
    expect(result.length).toBe(14)
  })

  it('takes the two sides of the square, not its diagonals', () => {
    const instance = buildInstance(SQUARE)
    const result = heldKarp(instance)

    // Both directions of the same cycle cost 40; the tie-break picks this one.
    expect(result.tour).toEqual([0, 3, 2, 1])
    expect(result.length).toBe(40)
    expect(tourLength(instance, result.tour)).toBe(40)
  })

  it('matches a brute-force search on a collinear instance', () => {
    const instance = buildInstance(LINE)
    const result = heldKarp(instance)
    const reference = bruteForceOptimal(instance)

    expect(result.length).toBe(reference.length)
    expect(result.length).toBe(200)
    expect(walkLength(instance, result.tour)).toBe(200)
  })

  it('replays the same tour for the same instance', () => {
    const instance = buildInstance(LINE)

    expect(heldKarp(instance)).toEqual(heldKarp(instance))
  })

  it(`accepts ${HELD_KARP_MAX_VERTEX_COUNT} vertices`, () => {
    const points = Array.from({ length: HELD_KARP_MAX_VERTEX_COUNT }, (_unused, index) => ({
      x: index * 13,
      y: (index * 29) % 41,
    }))
    const instance = buildInstance(points)
    const result = heldKarp(instance)

    expect(result.tour).toHaveLength(HELD_KARP_MAX_VERTEX_COUNT)
    expect(result.length).toBe(walkLength(instance, result.tour))
  })

  it('rejects an instance one vertex past its budget with TOO_MANY_CITIES', () => {
    const points = Array.from({ length: HELD_KARP_MAX_VERTEX_COUNT + 1 }, (_unused, index) => ({ x: index, y: 0 }))

    expect(() => heldKarp(buildInstance(points))).toThrowError(
      expect.objectContaining({
        packageName: '@knotkit/problem-metric-tsp',
        _tag: 'InvalidInputError',
        code: 'TOO_MANY_CITIES',
      }),
    )
  })

  it('throws its package-specific invalid-input class', () => {
    const points = Array.from({ length: HELD_KARP_MAX_VERTEX_COUNT + 1 }, (_unused, index) => ({ x: index, y: 0 }))

    expect(() => heldKarp(buildInstance(points))).toThrowError(MetricTspInvalidInputError)
  })
})
