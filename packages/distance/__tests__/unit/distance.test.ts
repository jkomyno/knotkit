import { describe, expect, it } from 'bun:test'
import {
  cosineDistance,
  cosineSimilarity,
  DISTANCE_KINDS,
  DISTANCE_RULES,
  euclideanDistance,
  jaccardDistance,
  jaccardOverlap,
  jaccardSimilarity,
  kullbackLeiblerDivergence,
  manhattanDistance,
  meanSquaredError,
  squaredEuclideanDistance,
  totalVariationDistance,
  uncheckedEuclideanDistance2D,
  uncheckedSquaredEuclideanDistance,
  uncheckedSquaredEuclideanDistance2D,
} from 'knotkit/distance'

describe('vector distances', () => {
  it('computes Manhattan, Euclidean, squared Euclidean and mean squared error', () => {
    const first = Float64Array.of(1, 5)
    const second = [4, 1]

    expect(manhattanDistance(first, second)).toBe(7)
    expect(euclideanDistance(first, second)).toBe(5)
    expect(squaredEuclideanDistance(first, second)).toBe(25)
    expect(meanSquaredError(first, second)).toBe(12.5)
    expect(first).toEqual(Float64Array.of(1, 5))
  })

  it('scores a validated packed window from its offset', () => {
    const packed = Float64Array.of(100, 200, 4, 1, 300, 400)

    expect(uncheckedSquaredEuclideanDistance([1, 5], packed, 2)).toBe(25)
  })

  it('scores finite planar coordinates and distinguishes length from its square', () => {
    expect(uncheckedEuclideanDistance2D(1, 5, 4, 1)).toBe(5)
    expect(uncheckedSquaredEuclideanDistance2D(1, 5, 4, 1)).toBe(25)
    expect(uncheckedEuclideanDistance2D(0, 0, 1e155, 0)).toBe(1e155)
    expect(uncheckedSquaredEuclideanDistance2D(0, 0, 1e155, 0)).toBe(Infinity)
  })

  it('preserves finite Euclidean distances and means when the sum of squares overflows', () => {
    const first = [1.5e154, 0, 0]
    const second = [0, 0, 0]

    expect(euclideanDistance(first, second)).toBe(1.5e154)
    expect(squaredEuclideanDistance(first, second)).toBe(Infinity)
    expect(meanSquaredError(first, second) / 7.5e307).toBeCloseTo(1, 14)
    expect(euclideanDistance([Number.MAX_VALUE], [-Number.MAX_VALUE])).toBe(Infinity)
  })

  it('retains tiny Euclidean distances and adds squares before they underflow', () => {
    expect(euclideanDistance([1e-200], [0])).toBe(1e-200)
    expect(squaredEuclideanDistance([1.3e-162, 1.3e-162, 1.3e-162], [0, 0, 0])).toBe(Number.MIN_VALUE)
  })

  it('compares vector directions across extreme scales and retains small cosine distances', () => {
    expect(cosineSimilarity([Number.MAX_VALUE, 0], [Number.MIN_VALUE, 0])).toBe(1)
    expect(cosineSimilarity([1, 0], [-4, 0])).toBe(-1)
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0)
    expect(cosineDistance([1, 0], [0, 1])).toBe(1)
    expect(cosineDistance([1, 0], [-4, 0])).toBe(2)
    expect(cosineDistance([1, 0], [1, 1e-12]) / 5e-25).toBeCloseTo(1, 14)
  })

  it('rejects incompatible dimensions, non-finite coordinates and zero cosine vectors', () => {
    expect(() => manhattanDistance([1], [1, 2])).toThrow(expect.objectContaining({ code: 'INVALID_DIMENSION' }))
    expect(() => meanSquaredError([], [])).toThrow(expect.objectContaining({ code: 'INVALID_DIMENSION' }))
    expect(() => euclideanDistance([Number.MAX_VALUE, NaN], [-Number.MAX_VALUE, 1])).toThrow(
      expect.objectContaining({ code: 'NON_FINITE_COORDINATE' }),
    )
    expect(() => cosineDistance([0, 0], [1, 0])).toThrow(expect.objectContaining({ code: 'ZERO_VECTOR' }))
  })
})

describe('kullbackLeiblerDivergence', () => {
  it('measures expected log ratios in nats and handles missing support directionally', () => {
    expect(kullbackLeiblerDivergence([1, 0], [0.25, 0.75])).toBeCloseTo(Math.log(4), 14)
    expect(kullbackLeiblerDivergence([0.25, 0.75], [1, 0])).toBe(Infinity)
    expect(kullbackLeiblerDivergence([0.25, 0.75, 0], [0.25, 0.75, 0])).toBe(0)
    expect(kullbackLeiblerDivergence([1, 0], Float64Array.of(Number.MIN_VALUE, 1))).toBeCloseTo(
      -Math.log(Number.MIN_VALUE),
      12,
    )
  })

  it('retains tiny positive divergences and normalizes totals within the probability tolerance', () => {
    const epsilon = 2 ** -30
    const actual = kullbackLeiblerDivergence([0.5 + epsilon, 0.5 - epsilon], [0.5, 0.5])

    expect(actual / (2 * epsilon ** 2)).toBeCloseTo(1, 14)
    expect(kullbackLeiblerDivergence([1 - 5e-13, 0], [1, 0])).toBe(0)
  })

  it('rejects malformed masses before using the support shortcut', () => {
    expect(() => kullbackLeiblerDivergence([1, 0], [0, 0.9])).toThrow(
      expect.objectContaining({ code: 'INVALID_PROBABILITIES' }),
    )
    expect(() => kullbackLeiblerDivergence([1, 0], [1])).toThrow(expect.objectContaining({ code: 'INVALID_DIMENSION' }))
  })
})

describe('Jaccard', () => {
  it('reports exact counts and similarity together', () => {
    expect(jaccardOverlap(new Set(['a', 'b']), new Set(['b', 'c']))).toEqual({
      intersection: 1,
      union: 3,
      similarity: 1 / 3,
    })
    expect(jaccardOverlap(new Set(), new Set())).toEqual({ intersection: 0, union: 0, similarity: 1 })
  })

  it('computes exact set overlap, including disjoint and empty sets', () => {
    expect(jaccardSimilarity(new Set(['a', 'b']), new Set(['b', 'c']))).toBe(1 / 3)
    expect(jaccardDistance(new Set(['b', 'c']), new Set(['a', 'b']))).toBe(2 / 3)
    expect(jaccardSimilarity(new Set([1]), new Set([2]))).toBe(0)
    expect(jaccardDistance(new Set(), new Set([1]))).toBe(1)
    expect(jaccardSimilarity(new Set(), new Set())).toBe(1)
    expect(jaccardDistance(new Set(), new Set())).toBe(0)
    expect(jaccardDistance(new Set([NaN, -0]), new Set([NaN, 0]))).toBe(0)
  })
})

describe('DISTANCE_RULES', () => {
  it('enumerates frozen named comparisons and their input domains', () => {
    expect(Object.isFrozen(DISTANCE_KINDS)).toBe(true)
    expect(Object.isFrozen(DISTANCE_RULES)).toBe(true)
    expect(Object.keys(DISTANCE_RULES)).toEqual<unknown>(DISTANCE_KINDS)

    for (const kind of DISTANCE_KINDS) {
      expect(Object.isFrozen(DISTANCE_RULES[kind])).toBe(true)
    }

    expect(DISTANCE_RULES.euclidean.compare).toBe(euclideanDistance)
    expect(DISTANCE_RULES['jaccard-distance'].compare(new Set([1]), new Set([2]))).toBe(1)
    expect(DISTANCE_RULES['kullback-leibler-divergence']).toMatchObject({
      inputDomain: 'probability-vector',
      symmetric: false,
      triangleInequality: false,
    })
    expect(DISTANCE_RULES['total-variation-distance']).toMatchObject({
      compare: totalVariationDistance,
      inputDomain: 'probability-vector',
      symmetric: true,
      triangleInequality: true,
    })
    expect(DISTANCE_RULES['jaccard-similarity']).toMatchObject({
      inputDomain: 'set',
      symmetric: true,
      triangleInequality: null,
    })
  })

  it('ranks similarities higher and distances, errors, and divergences lower', () => {
    const higherIsBetter = DISTANCE_KINDS.filter((kind) => DISTANCE_RULES[kind].better === 'higher')
    const lowerIsBetter = DISTANCE_KINDS.filter((kind) => DISTANCE_RULES[kind].better === 'lower')

    expect(higherIsBetter).toEqual(['cosine-similarity', 'jaccard-similarity', 'jaro-winkler-similarity'])
    expect(lowerIsBetter).toEqual([
      'manhattan',
      'euclidean',
      'squared-euclidean',
      'mean-squared-error',
      'cosine-distance',
      'kullback-leibler-divergence',
      'total-variation-distance',
      'jaccard-distance',
      'levenshtein',
      'damerau-levenshtein',
      'hamming',
      'indel',
    ])
  })

  it('marks each tested counterexample and each similarity correctly', () => {
    const failures = [
      ['squared-euclidean', [0], [1], [2]],
      ['mean-squared-error', [0], [1], [2]],
      ['cosine-distance', [1, 0], [1, 1], [0, 1]],
      ['kullback-leibler-divergence', [0.1, 0.9], [0.3, 0.7], [0.6, 0.4]],
    ] as const

    for (const [kind, a, b, c] of failures) {
      const rule = DISTANCE_RULES[kind]

      expect(rule.triangleInequality).toBe(false)
      expect(rule.compare(a, c)).toBeGreaterThan(rule.compare(a, b) + rule.compare(b, c))
    }

    expect(DISTANCE_RULES['cosine-similarity'].triangleInequality).toBeNull()
  })
})
