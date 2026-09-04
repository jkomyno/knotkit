import fc from 'fast-check'
import { test } from 'vitest'
import { weightedSample } from 'src'
import { splitmix32 } from '@knotkit/prng'
import { sourceFromDraws } from './helpers/scripted-source'

describe('weightedSample', () => {
  it('retains the largest logarithmic keys', () => {
    const result = weightedSample(sourceFromDraws([0xc000_0000, 0x8000_0000, 0x4000_0000]), [1, 1, 1], 2)

    expect(result).toEqual([1, 2])
  })

  it('prefers lower source indices when weighted keys tie', () => {
    expect(weightedSample(sourceFromDraws([0, 0, 0, 0]), [1, 2, 3, 4], 2)).toEqual([0, 1])
  })

  it('keeps subnormal weights separable instead of collapsing to a fixed index prefix', () => {
    // Ranking by log(u)/weight overflows to -Infinity below about 1.2e-307, which
    // ties every key and reduces the sample to the lowest indices for every seed.
    const weights = Array.from({ length: 10 }, () => 1e-320)
    const results = new Set<string>()

    for (let seed = 1; seed <= 64; seed += 1) {
      results.add(weightedSample(splitmix32(seed), weights, 3).join(','))
    }

    expect(results.size).toBeGreaterThan(1)
  })

  test('returns canonical eligible indices without mutation and replays by seed', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 1, maxLength: 64 }).chain((weights) => {
          const positiveCount = weights.filter((weight) => weight > 0).length

          return fc.record({
            weights: fc.constant(weights),
            sampleSize: fc.integer({ min: 0, max: positiveCount }),
          })
        }),
        (seed, { weights, sampleSize }) => {
          const before = weights.slice()
          const left = weightedSample(splitmix32(seed), weights, sampleSize)
          const right = weightedSample(splitmix32(seed), weights, sampleSize)

          return (
            left.length === sampleSize &&
            new Set(left).size === sampleSize &&
            left.every((index) => weights[index] !== undefined && (weights[index] ?? 0) > 0) &&
            left.every((value, index) => index === 0 || (left[index - 1] ?? value) < value) &&
            left.every((value, index) => value === right[index]) &&
            weights.every((value, index) => value === before[index])
          )
        },
      ),
    )
  })

  it('returns an empty sample without consuming randomness', () => {
    let calls = 0

    expect(weightedSample(() => (calls += 1), [0, 1], 0)).toEqual([])
    expect(calls).toBe(0)
  })

  it.each([
    [[1], -1, 'INVALID_SAMPLE_SIZE'],
    [[1], 1.5, 'INVALID_SAMPLE_SIZE'],
    [[1], 2, 'INVALID_SAMPLE_SIZE'],
    [[0, 1, 0], 2, 'INSUFFICIENT_POSITIVE_WEIGHT'],
    [[Number.NaN], 0, 'INVALID_WEIGHT'],
    [[Number.POSITIVE_INFINITY], 0, 'INVALID_WEIGHT'],
    [[-1], 0, 'INVALID_WEIGHT'],
  ])('rejects weights %j and sample size %s with code %s before drawing', (weights, sampleSize, code) => {
    let calls = 0

    expect(() => weightedSample(() => (calls += 1), weights, sampleSize)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/sampling', _tag: 'InvalidInputError', code }),
    )
    expect(calls).toBe(0)
  })

  it('names the weight domain in its size error messages', () => {
    expect(() => weightedSample(() => 0, [1], 2)).toThrowError(
      expect.objectContaining({
        code: 'INVALID_SAMPLE_SIZE',
        message: 'sampleSize must be a non-negative safe integer no larger than weights.length',
      }),
    )
    expect(() => weightedSample(() => 0, [0, 1], 2)).toThrowError(
      expect.objectContaining({
        code: 'INSUFFICIENT_POSITIVE_WEIGHT',
        message: 'sampleSize must not exceed the number of positive weights',
      }),
    )
  })

  it('surfaces invalid random-source values from @knotkit/prng', () => {
    expect(() => weightedSample(() => 1, [1], 1)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
  })
})
