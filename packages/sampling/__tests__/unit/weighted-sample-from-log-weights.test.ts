import { fc, test } from '@fast-check/vitest'
import { weightedSample, weightedSampleFromLogWeights } from 'src'
import { splitmix32 } from '@knotkit/prng'
import { sourceFromDraws } from './helpers/scripted-source'

const equivalenceArb = fc
  .array(fc.integer({ min: 0, max: 100 }), { minLength: 1, maxLength: 64 })
  .filter((weights) => weights.some((weight) => weight > 0))
  .chain((weights) =>
    fc.record({
      weights: fc.constant(weights),
      sampleSize: fc.integer({ min: 0, max: weights.filter((weight) => weight > 0).length }),
    }),
  )

describe('weightedSampleFromLogWeights', () => {
  test.prop([fc.integer(), equivalenceArb])(
    'matches weightedSample over the same weights, source state, and sample size',
    (seed, { weights, sampleSize }) => {
      const logWeights = weights.map((weight) => Math.log(weight))
      const before = logWeights.slice()
      const fromLogWeights = weightedSampleFromLogWeights(splitmix32(seed), logWeights, sampleSize)
      const fromWeights = weightedSample(splitmix32(seed), weights, sampleSize)

      return (
        fromLogWeights.length === fromWeights.length &&
        fromLogWeights.every((index, position) => index === fromWeights[position]) &&
        logWeights.every((logWeight, index) => Object.is(logWeight, before[index]))
      )
    },
  )

  it('retains the largest logarithmic keys', () => {
    const result = weightedSampleFromLogWeights(sourceFromDraws([0xc000_0000, 0x8000_0000, 0x4000_0000]), [0, 0, 0], 2)

    expect(result).toEqual([1, 2])
  })

  it('prefers lower source indices when keys tie, in ascending source order', () => {
    expect(weightedSampleFromLogWeights(sourceFromDraws([0, 0, 0, 0]), [0, 0.5, 1, 2], 2)).toEqual([0, 1])
  })

  it('skips -Infinity entries without consuming randomness', () => {
    const source = splitmix32(7)
    let calls = 0
    const logWeights = [Number.NEGATIVE_INFINITY, 0, Number.NEGATIVE_INFINITY, -1, -2]

    const selected = weightedSampleFromLogWeights(
      () => {
        calls += 1
        return source()
      },
      logWeights,
      3,
    )

    expect(calls).toBe(3)
    expect(selected).toEqual([1, 3, 4])
  })

  it('keeps log-weights whose exponential underflows to zero eligible', () => {
    const logWeights = [-800, -801, -802]

    expect(weightedSampleFromLogWeights(splitmix32(11), logWeights, 2)).toHaveLength(2)
    expect(() => weightedSample(splitmix32(11), logWeights.map(Math.exp), 2)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/sampling', code: 'INSUFFICIENT_POSITIVE_WEIGHT' }),
    )
  })

  it('returns an empty sample without consuming randomness', () => {
    let calls = 0

    expect(weightedSampleFromLogWeights(() => (calls += 1), [0, -1], 0)).toEqual([])
    expect(weightedSampleFromLogWeights(() => (calls += 1), [Number.NEGATIVE_INFINITY], 0)).toEqual([])
    expect(calls).toBe(0)
  })

  it.each([
    [[0], -1, 'INVALID_SAMPLE_SIZE'],
    [[0], 1.5, 'INVALID_SAMPLE_SIZE'],
    [[0], 2, 'INVALID_SAMPLE_SIZE'],
    [[Number.NEGATIVE_INFINITY, 0, Number.NEGATIVE_INFINITY], 2, 'INSUFFICIENT_POSITIVE_WEIGHT'],
    [[Number.NaN], 0, 'INVALID_LOG_WEIGHT'],
    [[Number.POSITIVE_INFINITY], 0, 'INVALID_LOG_WEIGHT'],
  ])('rejects log-weights %j and sample size %s with code %s before drawing', (logWeights, sampleSize, code) => {
    let calls = 0

    expect(() => weightedSampleFromLogWeights(() => (calls += 1), logWeights, sampleSize)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/sampling', _tag: 'InvalidInputError', code }),
    )
    expect(calls).toBe(0)
  })

  it('surfaces invalid random-source values from @knotkit/prng', () => {
    expect(() => weightedSampleFromLogWeights(() => 1, [0], 1)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
  })
})
