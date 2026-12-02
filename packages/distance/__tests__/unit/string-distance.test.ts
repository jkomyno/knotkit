import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { DISTANCE_RULES, boundedLevenshtein, damerauLevenshtein, hamming, levenshtein } from 'knotkit/distance'
import { captureError } from 'knotkit/testing'

describe('levenshtein', () => {
  it.each([
    ['kitten', 'sitting', 3],
    ['levensthein', 'levenshtein', 2],
    ['', 'a😀', 2],
    ['😀', '😃', 1],
    ['é', 'e\u0301', 2],
  ] as const)('counts code-point edits from %s to %s', (first, second, distance) => {
    expect(levenshtein(first, second)).toBe(distance)
    expect(levenshtein(second, first)).toBe(distance)
  })
})

describe('boundedLevenshtein', () => {
  it('returns the exact distance at the inclusive limit', () => {
    expect(boundedLevenshtein('Cris', 'Chris', 1)).toBe(1)
    expect(boundedLevenshtein('kitten', 'sitting', 2)).toBeUndefined()
    expect(boundedLevenshtein('😀', '😀', 0)).toBe(0)
    expect(boundedLevenshtein('', '😀', Number.MAX_SAFE_INTEGER)).toBe(1)
  })

  it.each([-1, 0.5, Number.NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects a limit of %s', (limit) => {
    expect(captureError(() => boundedLevenshtein('same', 'same', limit))).toMatchObject({
      moduleName: 'knotkit/distance',
      code: 'INVALID_MAX_DISTANCE',
    })
  })

  it('agrees with exact distance for generated strings and limits', () => {
    const word = fc.string({ unit: fc.constantFrom('a', 'b', 'c', '😀'), maxLength: 24 })

    fc.assert(
      fc.property(word, word, fc.integer({ min: 0, max: 26 }), (first, second, limit) => {
        const exact = levenshtein(first, second)

        expect(boundedLevenshtein(first, second, limit)).toBe(exact <= limit ? exact : undefined)
        expect(boundedLevenshtein(second, first, limit)).toBe(exact <= limit ? exact : undefined)
      }),
      { seed: 26_120_201, numRuns: 500 },
    )
  })
})

describe('damerauLevenshtein', () => {
  it.each([
    ['levensthein', 'levenshtein', 1],
    ['CA', 'ABC', 2],
    ['ab', 'bca', 2],
    ['😀a', 'a😀', 1],
    ['aabb', 'bbaa', 3],
    ['', '猫😀', 2],
  ] as const)('counts unrestricted edits from %s to %s', (first, second, distance) => {
    expect(damerauLevenshtein(first, second)).toBe(distance)
    expect(damerauLevenshtein(second, first)).toBe(distance)
  })
})

describe('hamming', () => {
  it('counts unequal code points at corresponding positions', () => {
    expect(hamming('a😀c', '😀ac')).toBe(2)
    expect(hamming('a', '😀')).toBe(1)
    expect(hamming('', '')).toBe(0)
  })

  it('rejects unequal code-point lengths even when UTF-16 lengths match', () => {
    expect(captureError(() => hamming('ab', '😀'))).toMatchObject({
      moduleName: 'knotkit/distance',
      code: 'UNEQUAL_STRING_LENGTHS',
    })
  })
})

describe('DISTANCE_RULES', () => {
  it.each([
    ['levenshtein', levenshtein],
    ['damerau-levenshtein', damerauLevenshtein],
    ['hamming', hamming],
  ] as const)('exposes %s as a string metric', (kind, compare) => {
    const rule = DISTANCE_RULES[kind]

    expect(rule).toMatchObject({
      inputDomain: 'string',
      compare,
      better: 'lower',
      symmetric: true,
      triangleInequality: true,
    })
    expect(rule.compare('ba', 'ca')).toBe(1)
  })
})
