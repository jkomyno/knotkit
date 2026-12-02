import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  boundedDamerauLevenshtein,
  damerauLevenshtein,
  indel,
  jaroWinklerSimilarity,
  levenshtein,
  weightedLevenshtein,
} from 'knotkit/distance'
import { captureError } from 'knotkit/testing'

describe('boundedDamerauLevenshtein', () => {
  it('accepts a swap at the edge of a one-edit band', () => {
    expect(boundedDamerauLevenshtein('prefix-ab-suffix', 'prefix-ba-suffix', 1)).toBe(1)
  })

  it('counts a swap with an insertion between its endpoints', () => {
    expect(boundedDamerauLevenshtein('CAabcdef', 'ABCabcdef', 2)).toBe(2)
    expect(boundedDamerauLevenshtein('ABCabcdef', 'CAabcdef', 1)).toBeUndefined()
  })

  it('agrees with unrestricted distance on mutated and unrelated candidates', () => {
    const text = fc.array(fc.constantFrom('a', 'b', 'c', '猫', '😀'), { minLength: 5, maxLength: 32 })

    fc.assert(
      fc.property(text, text, fc.nat(32), fc.integer({ min: 0, max: 4 }), (first, unrelated, index, limit) => {
        const position = index % (first.length - 1)
        const second = first.with(position, first[position + 1]).with(position + 1, first[position])
        const firstText = first.join('')

        for (const target of [second, second.toSpliced(position + 1, 0, '猫'), unrelated]) {
          const secondText = target.join('')
          const exact = damerauLevenshtein(firstText, secondText)

          expect(boundedDamerauLevenshtein(firstText, secondText, limit)).toBe(exact <= limit ? exact : undefined)
        }
      }),
      { seed: 26_120_202, numRuns: 300 },
    )
  })

  it('rejects a noninteger limit before scoring', () => {
    expect(captureError(() => boundedDamerauLevenshtein('', '', 0.5))).toMatchObject({ code: 'INVALID_MAX_DISTANCE' })
  })
})

describe('indel', () => {
  it.each([
    ['cat', 'cut', 2],
    ['draft', 'drafts', 1],
    ['😀a', 'a😀', 2],
    ['', '😀a', 2],
  ] as const)('counts the insertion and deletion distance from %s to %s', (first, second, distance) => {
    expect(indel(first, second)).toBe(distance)
    expect(indel(second, first)).toBe(distance)
  })

  it.each([31, 32, 33, 64, 65, 1024, 1025])(
    'agrees with weighted alignment across the length %s boundary',
    (length) => {
      const first = 'abc😀a'.repeat(Math.ceil(length / 5))
      const second = 'ba😀cb'.repeat(Math.ceil(length / 5))
      const a = Array.from(first).slice(0, length).join('')
      const b = Array.from(second).slice(0, length).join('')

      expect(indel(a, b)).toBe(weightedLevenshtein(a, b, { insertion: 1, deletion: 1, substitution: 2 }))
    },
  )
})

describe('jaroWinklerSimilarity', () => {
  it.each([
    ['MARTHA', 'MARHTA', 0.9611111111111111],
    ['DIXON', 'DICKSONX', 0.8133333333333334],
    ['JELLYFISH', 'SMELLYFISH', 0.8962962962962964],
    ['a', 'abbbbbbbbb', 0.7],
    ['😀', '😀a', 0.85],
    ['', '', 1],
    ['', 'a', 0],
  ] as const)('scores %s and %s symmetrically', (first, second, score) => {
    expect(jaroWinklerSimilarity(first, second)).toBeCloseTo(score, 12)
    expect(jaroWinklerSimilarity(second, first)).toBeCloseTo(score, 12)
  })

  it('matches repeated symbols within the window after a matching prefix', () => {
    const first = 'x'.repeat(15) + 'ab'.repeat(50)
    const second = 'x'.repeat(15) + 'ba'.repeat(50)
    const jaro = (2 + 1 - 100 / (2 * 115)) / 3

    expect(jaroWinklerSimilarity(first, second)).toBeCloseTo(jaro + 0.4 * (1 - jaro), 12)
  })
})

describe('weightedLevenshtein', () => {
  it('scores a directional substitution after trimming matching Unicode code points', () => {
    const costs = {
      insertion: 1,
      deletion: 2,
      substitution: (from: string, to: string) => (from === '0' && to === 'O' ? 0.25 : 1),
    }

    expect(weightedLevenshtein('😀0a', '😀Oa', costs)).toBe(0.25)
    expect(weightedLevenshtein('😀Oa', '😀0a', costs)).toBe(1)
    expect(weightedLevenshtein('😀0a', '😀Oba', costs)).toBe(1.25)
    expect(weightedLevenshtein('😀Oba', '😀0a', costs)).toBe(3)
  })

  it('chooses insertion and deletion when a substitution costs more', () => {
    expect(weightedLevenshtein('cat', 'cut', { insertion: 1, deletion: 1, substitution: 3 })).toBe(2)
  })

  it('agrees with exact Levenshtein at unit costs', () => {
    const text = fc.string({ unit: fc.constantFrom('a', 'b', '😀'), maxLength: 16 })

    fc.assert(
      fc.property(text, text, (first, second) => {
        expect(weightedLevenshtein(first, second, { insertion: 1, deletion: 1, substitution: 1 })).toBe(
          levenshtein(first, second),
        )
      }),
      { seed: 26_120_203 },
    )
  })

  it('rejects invalid supplied and evaluated costs with the module error', () => {
    expect(
      captureError(() => weightedLevenshtein('a', 'a', { insertion: -1, deletion: 1, substitution: 1 })),
    ).toMatchObject({
      code: 'INVALID_EDIT_COST',
    })
    expect(
      captureError(() => weightedLevenshtein('a', 'b', { insertion: 1, deletion: 1, substitution: () => NaN })),
    ).toMatchObject({
      code: 'INVALID_EDIT_COST',
    })
  })
})
