import fc from 'fast-check'
import { test } from 'vitest'
import { splitmix32 } from '@knotkit/prng'
import { weightedChoice } from 'src'
import { sourceFromDraws } from './helpers/scripted-source'

const UINT32_RANGE = 0x1_0000_0000

describe('weightedChoice', () => {
  it('observes the exact one-third threshold for weights [1, 2]', () => {
    const lastFirstIntervalDraw = Math.floor(UINT32_RANGE / 3)
    const firstSecondIntervalDraw = lastFirstIntervalDraw + 1

    expect(weightedChoice(sourceFromDraws([0]), [1, 2])).toBe(0)
    expect(weightedChoice(sourceFromDraws([lastFirstIntervalDraw]), [1, 2])).toBe(0)
    expect(weightedChoice(sourceFromDraws([firstSecondIntervalDraw]), [1, 2])).toBe(1)
    expect(weightedChoice(sourceFromDraws([UINT32_RANGE - 1]), [1, 2])).toBe(1)
  })

  test('always returns a positively weighted index and leaves the weights unchanged', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc
          .array(fc.integer({ min: 0, max: 100 }), { minLength: 1, maxLength: 64 })
          .filter((weights) => weights.some((weight) => weight > 0)),
        (seed, weights) => {
          const before = weights.slice()
          const index = weightedChoice(splitmix32(seed), weights)

          return (
            Number.isSafeInteger(index) &&
            index >= 0 &&
            index < weights.length &&
            (weights[index] ?? 0) > 0 &&
            weights.every((weight, position) => weight === before[position])
          )
        },
      ),
    )
  })

  test('replays a seeded choice', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 32 }),
        (seed, weights) => weightedChoice(splitmix32(seed), weights) === weightedChoice(splitmix32(seed), weights),
      ),
    )
  })

  test('matches an independent cumulative-walk reference model', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 1, max: 100 }), (first, second) => {
        const weights = [first, second, first + second]
        const total = weights.reduce((sum, weight) => sum + weight, 0)

        // Reference: walk the raw cumulative sums, no max-weight scaling.
        for (const draw of [0, 1, Math.floor(UINT32_RANGE / 2), UINT32_RANGE - 1]) {
          const target = (draw / UINT32_RANGE) * total
          let cumulative = 0
          let expected = weights.length - 1

          for (let index = 0; index < weights.length; index += 1) {
            cumulative += weights[index] ?? 0

            if (target < cumulative) {
              expected = index
              break
            }
          }

          if (weightedChoice(sourceFromDraws([draw]), weights) !== expected) {
            return false
          }
        }

        return true
      }),
    )
  })

  it('never returns a zero-weight index', () => {
    expect(weightedChoice(sourceFromDraws([0]), [0, 4, 0])).toBe(1)
    expect(weightedChoice(sourceFromDraws([UINT32_RANGE - 1]), [0, 4, 0])).toBe(1)
  })

  it('supports finite weights whose direct sum would overflow', () => {
    expect(weightedChoice(sourceFromDraws([0]), [Number.MAX_VALUE, Number.MAX_VALUE])).toBe(0)
    expect(weightedChoice(sourceFromDraws([UINT32_RANGE - 1]), [Number.MAX_VALUE, Number.MAX_VALUE])).toBe(1)
  })

  it.each([
    [[-1], 'INVALID_WEIGHT'],
    [[Number.NaN], 'INVALID_WEIGHT'],
    [[Number.NEGATIVE_INFINITY], 'INVALID_WEIGHT'],
    [[Number.POSITIVE_INFINITY], 'INVALID_WEIGHT'],
    [[], 'ZERO_TOTAL_WEIGHT'],
    [[0, 0], 'ZERO_TOTAL_WEIGHT'],
  ])('rejects weights %j with code %s', (weights, code) => {
    expect(() => weightedChoice(() => 0, weights)).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/sampling', _tag: 'InvalidInputError', code }),
    )
  })

  it('surfaces invalid random-source values from @knotkit/prng', () => {
    expect(() => weightedChoice(() => 1, [1])).toThrowError(
      expect.objectContaining({ packageName: '@knotkit/prng', code: 'INVALID_SOURCE_VALUE' }),
    )
  })
})
