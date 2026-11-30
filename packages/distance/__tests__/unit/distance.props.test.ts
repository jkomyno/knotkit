import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { DISTANCE_RULES } from 'knotkit/distance'

describe('metric guarantees', () => {
  it.each(['manhattan', 'euclidean'] as const)('checks symmetry and triangle inequality for %s', (kind) => {
    const { compare, symmetric, triangleInequality } = DISTANCE_RULES[kind]

    expect(symmetric).toBe(true)
    expect(triangleInequality).toBe(true)
    const vector = fc.tuple(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: -1000, max: 1000 }))

    fc.assert(
      fc.property(vector, vector, vector, (a, b, c) => {
        const distance = compare(a, b)

        expect(distance).toBeGreaterThanOrEqual(0)
        expect(distance).toBe(compare(b, a))
        expect(distance === 0).toBe(a[0] === b[0] && a[1] === b[1])
        expect(compare(a, c)).toBeLessThanOrEqual(distance + compare(b, c) + 1e-12)
      }),
      { seed: 26_112_101 },
    )
  })

  it('checks exact Jaccard over all triples of subsets of a three-element universe', () => {
    const { compare, symmetric, triangleInequality } = DISTANCE_RULES['jaccard-distance']

    expect(symmetric).toBe(true)
    expect(triangleInequality).toBe(true)
    const subsets = Array.from(
      { length: 8 },
      (_, bits) => new Set([0, 1, 2].filter((element) => (bits & (1 << element)) !== 0)),
    )

    for (const a of subsets) {
      for (const b of subsets) {
        const distance = compare(a, b)

        expect(distance).toBe(compare(b, a))
        expect(distance === 0).toBe(a === b)

        for (const c of subsets) {
          expect(compare(a, c)).toBeLessThanOrEqual(distance + compare(b, c) + Number.EPSILON)
        }
      }
    }
  })
})
