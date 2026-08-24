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
