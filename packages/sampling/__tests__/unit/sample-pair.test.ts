import fc from 'fast-check'
import { describe, expect, it, test } from 'bun:test'
import { sampleConstrainedPair, samplePair } from '../../src'
import { splitmix32 } from 'knotkit/prng'
import { sourceFromDraws } from './helpers/scripted-source'

describe('samplePair', () => {
  test('returns distinct ascending values inside the requested range', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: 2, max: 128 }),
        (seed, lowerBound, width) => {
          const [left, right] = samplePair(splitmix32(seed), lowerBound, lowerBound + width)

          return left >= lowerBound && left < right && right < lowerBound + width
        },
      ),
    )
  })

  it.each([
    [0, 0],
    [0, 1],
    [1.5, 4],
    [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER],
  ])('rejects invalid pair range [%s, %s)', (lowerBound, upperExclusive) => {
    expect(() => samplePair(() => 0, lowerBound, upperExclusive)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/sampling', _tag: 'InvalidInputError', code: 'INVALID_RANGE' }),
    )
  })
})

describe('sampleConstrainedPair', () => {
  it('maps every flat rank to one valid pair exactly once', () => {
    const expected = [
      [10, 11],
      [11, 12],
      [12, 13],
      [13, 14],
      [10, 12],
      [11, 13],
      [12, 14],
      [10, 13],
      [11, 14],
    ]
    const options = { lowerBound: 10, upperExclusive: 15, minimumGap: 1, maximumGap: 3 }
    const actual = expected.map((_, rank) => sampleConstrainedPair(sourceFromDraws([rank]), options))

    expect(actual).toEqual<unknown>(expected)
    expect(new Set(actual.map((pair) => pair.join(','))).size).toBe(expected.length)
  })

  it('does not duplicate the maximum gap by clipping excess starts', () => {
    const options = { lowerBound: 0, upperExclusive: 5, minimumGap: 2, maximumGap: 3 }
    const results = Array.from({ length: 5 }, (_, rank) => sampleConstrainedPair(sourceFromDraws([rank]), options))

    expect(results).toEqual([
      [0, 2],
      [1, 3],
      [2, 4],
      [0, 3],
      [1, 4],
    ])
  })

  test('returns a pair inside the requested gap interval', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.integer({ min: -100, max: 100 }),
        fc.integer({ min: 2, max: 64 }).chain((width) =>
          fc.record({
            width: fc.constant(width),
            minimumGap: fc.integer({ min: 1, max: width - 1 }),
          }),
        ),
        (seed, lowerBound, { width, minimumGap }) => {
          const maximumGap = width - 1
          const [left, right] = sampleConstrainedPair(splitmix32(seed), {
            lowerBound,
            upperExclusive: lowerBound + width,
            minimumGap,
            maximumGap,
          })

          return (
            left >= lowerBound && right < lowerBound + width && right - left >= minimumGap && right - left <= maximumGap
          )
        },
      ),
    )
  })

  it.each([
    [{ lowerBound: 0, upperExclusive: 1, minimumGap: 1, maximumGap: 1 }, 'INVALID_RANGE'],
    [{ lowerBound: 0, upperExclusive: 5, minimumGap: 0, maximumGap: 2 }, 'INVALID_GAP'],
    [{ lowerBound: 0, upperExclusive: 5, minimumGap: 3, maximumGap: 2 }, 'INVALID_GAP'],
    [{ lowerBound: 0, upperExclusive: 5, minimumGap: 1, maximumGap: 5 }, 'INVALID_GAP'],
    [{ lowerBound: 0, upperExclusive: 100_000, minimumGap: 1, maximumGap: 99_999 }, 'INVALID_RANGE'],
  ])('rejects unsupported constrained options with %s', (options, code) => {
    expect(() => sampleConstrainedPair(() => 0, options)).toThrowError(
      expect.objectContaining({ moduleName: 'knotkit/sampling', _tag: 'InvalidInputError', code }),
    )
  })
})
